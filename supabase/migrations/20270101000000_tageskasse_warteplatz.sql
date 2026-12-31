-- Additiver, standardmäßig deaktivierter digitaler Warteplatz für K-Nummern.
-- Kein Verkauf, keine Zahlung, keine Einlassfreigabe. Probe und Echtbetrieb getrennt.
begin;
set local lock_timeout='5s';
create table if not exists public.desk_wait_config (
  event_id uuid primary key references public.events(id) on delete cascade,
  enabled boolean not null default false
);
create table if not exists public.desk_wait_claims (
  event_id uuid not null, rehearsal boolean not null, desk boolean not null default true check(desk), number integer not null,
  code_hash bytea not null, persons integer not null check(persons between 1 and 50),
  owner_id uuid references public.profiles(id) on delete set null, notify boolean not null default false,
  cancelled_at timestamptz, warned_at timestamptz, called_at timestamptz,
  warned_sent_at timestamptz, called_sent_at timestamptz,
  primary key(event_id,rehearsal,desk,number), unique(event_id,rehearsal,code_hash),
  foreign key(event_id,rehearsal,desk,number) references public.entry_numbers(event_id,rehearsal,desk,number) on delete cascade
);
alter table public.desk_wait_config enable row level security;
alter table public.desk_wait_claims enable row level security;
revoke all on public.desk_wait_config,public.desk_wait_claims from public,anon,authenticated;

create or replace function public.desk_wait_enabled(p_event uuid,p_rehearsal boolean) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select published and (case when p_rehearsal then public.is_team() else coalesce((select enabled from public.desk_wait_config where event_id=p_event),false) end)
   and (p_rehearsal or statement_timestamp() between starts_at-interval '4 hours' and ends_at)
   from public.events where id=p_event),false)
$$;
create or replace function public.desk_wait_set_enabled(p_event uuid,p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501'; end if;
 if p_enabled is null or not exists(select 1 from public.events where id=p_event and published) then return false; end if;
 insert into public.desk_wait_config(event_id,enabled) values(p_event,p_enabled) on conflict(event_id) do update set enabled=excluded.enabled;
 return true;
end; $$;

-- Eigene Projektion der Kassen-Warteschlange: bestehende Core-RPCs bleiben unverändert.
-- Absage nutzt den bestehenden Skip-Marker am K-Ticket; die No-Show-Zähler bleiben getrennt.
create or replace function public.desk_wait_entry_status(p_event uuid,p_rehearsal boolean,p_team boolean,p_desk boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare base jsonb;
begin
 base:=public.entry_status_v4(p_event,p_rehearsal,p_team,p_desk);
 if base is not null and p_desk and coalesce((base->>'cashManaged')::boolean,false) and
   (public.desk_wait_enabled(p_event,p_rehearsal) or exists(select 1 from public.desk_wait_claims where event_id=p_event and rehearsal=p_rehearsal and desk and cancelled_at is not null)) then
  return base||jsonb_build_object('hasQueue',not coalesce((base->>'closed')::boolean,true) and public.pos_cash_waiting(p_event,p_rehearsal)>0);
 end if;
 return base;
end; $$;
revoke all on function public.desk_wait_entry_status(uuid,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.desk_wait_entry_status(uuid,boolean,boolean,boolean) to anon,authenticated;

-- Dieselbe Sperre wie pos_call_next/pos_sell. Bei Retry derselbe Request und Code.
create or replace function public.desk_wait_issue(p_event uuid,p_rehearsal boolean,p_request uuid,p_code text,p_persons integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb; n integer; old public.desk_wait_claims%rowtype; code_hash bytea;
begin
 if not (public.is_admin() or (p_rehearsal and public.is_team())) then raise exception 'forbidden' using errcode='42501'; end if;
 if not public.desk_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled'); end if;
 if p_request is null or p_persons is null or p_persons not between 1 and 50 or p_code is null or p_code !~ '^[A-F0-9]{24}$' then return jsonb_build_object('error','invalid'); end if;
 code_hash:=sha256(convert_to(p_code,'UTF8'));
 r:=public.pos_desk_action(p_event,p_rehearsal,'issue',null,p_request);
 if not coalesce((r->>'ok')::boolean,false) then return r; end if;
 n:=(r->>'number')::int;
 select * into old from public.desk_wait_claims where event_id=p_event and rehearsal=p_rehearsal and desk and number=n;
 if found then
  if old.code_hash<>code_hash or old.persons<>p_persons then return jsonb_build_object('error','stale'); end if;
 else
  insert into public.desk_wait_claims(event_id,rehearsal,number,code_hash,persons) values(p_event,p_rehearsal,n,code_hash,p_persons);
 end if;
 return jsonb_build_object('ok',true,'number',n);
end; $$;

-- Nur eigener Code oder verknüpftes Konto. Ausgabe enthält ausschließlich eigenen Status; niemals den Code/Hash/Personen-ID.
create or replace function public.desk_wait_status(p_event uuid,p_rehearsal boolean,p_code text,p_action text default 'read') returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.desk_wait_claims%rowtype; n public.entry_numbers%rowtype; q public.entry_queues%rowtype; s text; v_owner uuid:=auth.uid();
begin
 if not public.desk_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled'); end if;
 if p_action is null or p_action not in ('read','cancel','bind','mute') or (p_code is not null and p_code !~ '^[A-F0-9]{24}$') then return jsonb_build_object('error','invalid'); end if;
 -- Mutationen sperren die Kassen-Zeile zuerst, wie Aufrufen/Kassieren; Lesen bleibt schnell.
 if p_action='read' then select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk;
 else select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update; end if;
 if not found or not q.cash_managed then return jsonb_build_object('error','invalid'); end if;
 if p_code is not null then
  select * into c from public.desk_wait_claims where event_id=p_event and rehearsal=p_rehearsal and desk and code_hash=sha256(convert_to(p_code,'UTF8'));
 elsif v_owner is not null then
  select * into c from public.desk_wait_claims where event_id=p_event and rehearsal=p_rehearsal and desk and owner_id=v_owner order by number desc limit 1;
 end if;
 if c.number is null or (c.owner_id is not null and c.owner_id is distinct from v_owner) then return jsonb_build_object('error','invalid'); end if;
 select * into n from public.entry_numbers where event_id=c.event_id and rehearsal=c.rehearsal and desk and number=c.number;
 if n.number is null then return jsonb_build_object('error','invalid'); end if;
 s:=case when c.cancelled_at is not null then 'cancelled' when n.admitted or n.cash_open_at is not null or exists(select 1 from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and queue_number=c.number) then 'finished' when n.missed_at_call is not null then 'missed' when q.cash_number=c.number and not q.closed then 'called' when q.closed then 'paused' when c.warned_at > clock_timestamp()-interval '10 minutes' then 'soon' else 'waiting' end;
 if p_action='cancel' then
  -- Nach dem Kassenaufruf könnte Bargeld bereits angenommen worden sein. Ausschließlich noch nicht aufgerufene Gruppen können selbst absagen.
  if s<>'cancelled' and (s not in ('waiting','soon','paused') or q.cash_number=c.number or c.called_at is not null) then return jsonb_build_object('error','already_called'); end if;
  if s<>'cancelled' then
   update public.entry_numbers set missed_at_call=q.called_through where event_id=p_event and rehearsal=p_rehearsal and desk and number=c.number and not admitted and missed_at_call is null;
   if not found then return jsonb_build_object('error','already_called'); end if;
   update public.entry_queues set revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
  end if;
  update public.desk_wait_claims set cancelled_at=coalesce(cancelled_at,clock_timestamp()),notify=false where event_id=p_event and rehearsal=p_rehearsal and desk and number=c.number;
  s:='cancelled'; c.notify:=false;
 elsif p_action='bind' then
  if p_rehearsal or v_owner is null or not exists(select 1 from public.profiles where id=v_owner and nickname is not null and age_confirmed_at is not null and terms_accepted_at is not null) then return jsonb_build_object('error','login'); end if;
  if s not in ('waiting','soon','paused','called') then return jsonb_build_object('error','invalid'); end if;
  if exists(select 1 from public.desk_wait_claims cc join public.entry_numbers nn using(event_id,rehearsal,desk,number) where cc.event_id=p_event and cc.rehearsal=p_rehearsal and cc.owner_id=v_owner and cc.number<>c.number and cc.cancelled_at is null and not nn.admitted and nn.missed_at_call is null and not exists(select 1 from public.pos_sales ss where ss.event_id=p_event and ss.rehearsal=p_rehearsal and ss.queue_number=cc.number)) then return jsonb_build_object('error','already_linked'); end if;
  update public.desk_wait_claims set owner_id=v_owner,notify=true where event_id=p_event and rehearsal=p_rehearsal and desk and number=c.number;
  c.notify:=true;
 elsif p_action='mute' then
  update public.desk_wait_claims set notify=false where event_id=p_event and rehearsal=p_rehearsal and desk and number=c.number;
  c.notify:=false;
 end if;
 return jsonb_build_object('number',c.number,'persons',c.persons,'status',s,'notify',c.notify,'canCancel',s in ('waiting','soon','paused') and c.called_at is null and q.cash_number is distinct from c.number,'at',clock_timestamp(),'ahead',case when s in ('waiting','paused','soon') then (select count(*) from public.entry_numbers a where a.event_id=p_event and a.rehearsal=p_rehearsal and a.desk and a.number<c.number and not a.admitted and a.missed_at_call is null and not exists(select 1 from public.desk_wait_claims cc where cc.event_id=a.event_id and cc.rehearsal=a.rehearsal and cc.number=a.number and cc.cancelled_at is not null) and not exists(select 1 from public.pos_sales ss where ss.event_id=a.event_id and ss.rehearsal=a.rehearsal and ss.queue_number=a.number)) else null end);
end; $$;

-- Vorwarnung nur manuell für die nächste nicht abgesagte Gruppe, ohne Zutrittsentscheidung.
create or replace function public.desk_wait_warn(p_event uuid,p_rehearsal boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare q public.entry_queues%rowtype; n integer;
begin
 if not (public.is_admin() or (p_rehearsal and public.is_team())) then raise exception 'forbidden' using errcode='42501'; end if;
 if not public.desk_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled'); end if;
 select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
 if not found or q.closed or not q.cash_managed then return jsonb_build_object('error','closed'); end if;
 if not p_rehearsal and not exists(select 1 from public.entry_queues where event_id=p_event and not rehearsal and not desk and not closed and (stop_until is null or stop_until<=clock_timestamp())) then return jsonb_build_object('error','closed'); end if;
 select a.number into n from public.entry_numbers a where a.event_id=p_event and a.rehearsal=p_rehearsal and a.desk and a.number<>coalesce(q.cash_number,0) and not a.admitted and a.missed_at_call is null and not exists(select 1 from public.pos_sales ss where ss.event_id=p_event and ss.rehearsal=p_rehearsal and ss.queue_number=a.number) and not exists(select 1 from public.desk_wait_claims cc where cc.event_id=p_event and cc.rehearsal=p_rehearsal and cc.number=a.number and cc.cancelled_at is not null) order by a.number limit 1;
 update public.desk_wait_claims set warned_sent_at=case when warned_at < clock_timestamp()-interval '10 minutes' then null else warned_sent_at end, warned_at=case when warned_at is null or warned_at < clock_timestamp()-interval '10 minutes' then clock_timestamp() else warned_at end where event_id=p_event and rehearsal=p_rehearsal and desk and number=n and cancelled_at is null;
 if not found then return jsonb_build_object('error','no_digital_next'); end if;
 return jsonb_build_object('ok',true,'number',n);
end; $$;

-- Jede bestehende Aufruf-Quelle (nächste Nummer, bezahlt, nicht erschienen) nutzt dieselbe Queue.
create or replace function public.desk_wait_on_call() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.desk and new.cash_number is not null and new.cash_number is distinct from old.cash_number then
  update public.desk_wait_claims set called_at=coalesce(called_at,clock_timestamp()) where event_id=new.event_id and rehearsal=new.rehearsal and desk and number=new.cash_number and cancelled_at is null;
 end if;
 return new;
end; $$;
drop trigger if exists desk_wait_on_call on public.entry_queues;
create trigger desk_wait_on_call after update of cash_number on public.entry_queues for each row execute function public.desk_wait_on_call();

-- Einmaliger, kurzlebiger Rückruf an berechtigte Opt-in-Konten. Ausschließlich Service-Rolle.
create or replace function public.desk_wait_push_claim(p_event uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r record; result jsonb:='[]'::jsonb;
begin
 if not public.desk_wait_enabled(p_event,false) or not exists(select 1 from public.entry_queues where event_id=p_event and not rehearsal and not desk and not closed and (stop_until is null or stop_until<=clock_timestamp())) then return result; end if;
 for r in select c.* from public.desk_wait_claims c join public.entry_numbers n using(event_id,rehearsal,desk,number) join public.entry_queues q using(event_id,rehearsal,desk)
 where c.event_id=p_event and not c.rehearsal and c.notify and c.owner_id is not null and c.cancelled_at is null and not n.admitted and n.missed_at_call is null and not q.closed
 and not exists(select 1 from public.pos_sales ss where ss.event_id=c.event_id and ss.rehearsal=c.rehearsal and ss.queue_number=c.number)
 and ((c.called_at>clock_timestamp()-interval '2 minutes' and c.called_sent_at is null and q.cash_number=c.number) or (c.warned_at>clock_timestamp()-interval '2 minutes' and c.warned_sent_at is null and c.called_at is null))
 order by c.number limit 50 for update of c skip locked loop
  if r.called_at is not null then update public.desk_wait_claims set called_sent_at=clock_timestamp(),warned_sent_at=coalesce(warned_sent_at,clock_timestamp()) where event_id=r.event_id and rehearsal=false and number=r.number;
  else update public.desk_wait_claims set warned_sent_at=clock_timestamp() where event_id=r.event_id and rehearsal=false and number=r.number; end if;
  result:=result||jsonb_build_array(jsonb_build_object('owner',r.owner_id,'number',r.number,'kind',case when r.called_at is null then 'soon' else 'called' end));
 end loop;
 return result;
end; $$;
revoke all on function public.desk_wait_enabled(uuid,boolean),public.desk_wait_set_enabled(uuid,boolean),public.desk_wait_issue(uuid,boolean,uuid,text,integer),public.desk_wait_status(uuid,boolean,text,text),public.desk_wait_warn(uuid,boolean),public.desk_wait_on_call(),public.desk_wait_push_claim(uuid) from public,anon,authenticated;
grant execute on function public.desk_wait_enabled(uuid,boolean),public.desk_wait_status(uuid,boolean,text,text) to anon,authenticated;
grant execute on function public.desk_wait_set_enabled(uuid,boolean),public.desk_wait_issue(uuid,boolean,uuid,text,integer),public.desk_wait_warn(uuid,boolean) to authenticated;
grant execute on function public.desk_wait_push_claim(uuid) to service_role;
-- Team-Sicht: nur Personenanzahl und K-Nummern, keine Konto-IDs, Codes oder Tokens.
create or replace function public.desk_wait_summary(p_event uuid,p_rehearsal boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not (public.is_admin() or (p_rehearsal and public.is_team())) then raise exception 'forbidden' using errcode='42501'; end if;
 return (with active as (
  select c.number,c.persons,q.cash_number=c.number and not q.closed as called,c.warned_at>clock_timestamp()-interval '10 minutes' as warned
  from public.desk_wait_claims c join public.entry_queues q using(event_id,rehearsal,desk) join public.entry_numbers n using(event_id,rehearsal,desk,number)
  where c.event_id=p_event and c.rehearsal=p_rehearsal and c.cancelled_at is null and not n.admitted and n.missed_at_call is null and not exists(select 1 from public.pos_sales s where s.event_id=c.event_id and s.rehearsal=c.rehearsal and s.queue_number=c.number)
 ) select jsonb_build_object('groups',count(*),'persons',coalesce(sum(persons),0),'next',coalesce((select jsonb_agg(x order by number) from (select * from active order by number limit 8) x),'[]'::jsonb)) from active);
end; $$;
revoke all on function public.desk_wait_summary(uuid,boolean) from public,anon,authenticated;
grant execute on function public.desk_wait_summary(uuid,boolean) to authenticated;

-- Warteplatzdaten nach Eventende entfernen; der kanonische Skip-Marker bleibt am Kassenticket.
create or replace function public.desk_wait_purge_expired() returns integer
language plpgsql security definer set search_path='' as $$
declare affected integer;
begin
 delete from public.desk_wait_claims c using public.events e where c.event_id=e.id and e.ends_at<clock_timestamp()-interval '1 hour';
 get diagnostics affected=row_count;
 return affected;
end; $$;
revoke all on function public.desk_wait_purge_expired() from public,anon,authenticated;
grant execute on function public.desk_wait_purge_expired() to service_role;
do $$ begin
 if to_regprocedure('cron.schedule(text,text,text)') is not null then
  execute 'select cron.schedule($1,$2,$3)' using 'tracacon-desk-wait-purge','*/15 * * * *','select public.desk_wait_purge_expired()';
 else raise notice 'Warteplätze: pg_cron fehlt; Löschjob vor Aktivierung einrichten.'; end if;
end; $$;
commit;
