-- Gemeinsame E-Warteliste: pro Person kanonische Einlassnummer, pro Gruppe ein QR.
-- Kein Verkauf, keine Zahlung, keine Hallenzählung und keine Zutrittsfreigabe durch den QR.
begin;
set local lock_timeout='5s';
create table if not exists public.entry_wait_config(event_id uuid primary key references public.events(id) on delete cascade,enabled boolean not null default false);
create table if not exists public.entry_wait_groups(
 event_id uuid not null references public.events(id) on delete cascade,rehearsal boolean not null,
 request_id uuid not null, source text not null check(source in ('door','cash','sale','direct_cash')),
 desk_number integer,sale_number integer,persons int not null check(persons between 1 and 50),
 first_number integer,last_number integer, handoff_hash bytea,code_hash bytea,redeemed_at timestamptz,
 owner_id uuid references public.profiles(id) on delete set null, notify boolean not null default false,
 scan_code text not null default upper(replace(gen_random_uuid()::text,'-','')),
 warned_at timestamptz,warned_sent_at timestamptz,called_sent_at timestamptz, checked_at timestamptz,
 created_at timestamptz not null default clock_timestamp(),
 primary key(event_id,rehearsal,request_id),unique(event_id,rehearsal,scan_code),
 check((first_number is null and last_number is null) or (first_number is not null and last_number=first_number+persons-1))
);
create unique index if not exists entry_wait_handoff_unique on public.entry_wait_groups(event_id,rehearsal,handoff_hash) where handoff_hash is not null;
create unique index if not exists entry_wait_private_unique on public.entry_wait_groups(event_id,rehearsal,code_hash) where code_hash is not null;
create unique index if not exists entry_wait_desk_once on public.entry_wait_groups(event_id,rehearsal,desk_number) where desk_number is not null;
create unique index if not exists entry_wait_sale_once on public.entry_wait_groups(event_id,rehearsal,sale_number) where sale_number is not null;
alter table public.entry_wait_config enable row level security;alter table public.entry_wait_groups enable row level security;
revoke all on public.entry_wait_config,public.entry_wait_groups from public,anon,authenticated;

create or replace function public.entry_wait_enabled(p_event uuid,p_rehearsal boolean) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select published and case when p_rehearsal then public.is_team() else coalesce((select enabled from public.entry_wait_config where event_id=p_event),false) end and (p_rehearsal or statement_timestamp() between starts_at-interval '4 hours' and ends_at) from public.events where id=p_event),false)
$$;
create or replace function public.entry_wait_configure(p_event uuid,p_enabled boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 if p_enabled is null or not exists(select 1 from public.events where id=p_event and published) then return false;end if;
 insert into public.entry_wait_config(event_id,enabled) values(p_event,p_enabled) on conflict(event_id) do update set enabled=excluded.enabled;return true;
end;$$;
-- Interner Helfer: respektiert geschlossenen Einlass, verwendet identische Request-IDs wie entry_issue_many.
-- Bei offener, leerer Schlange entsteht keine unnötige E-Nummer. Bei laufender Schlange wird hinten angehängt.
create or replace function public.entry_wait_allocate(p_event uuid,p_rehearsal boolean,p_request uuid,p_count integer) returns jsonb language plpgsql set search_path='' as $$
declare q public.entry_queues%rowtype;a int;b int;n int;
begin
 select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 if not found then return null;end if;
 select min(number),max(number),count(*) into a,b,n from public.entry_numbers where event_id=p_event and rehearsal=p_rehearsal and not desk and request_id in(select md5(p_request::text||':'||i)::uuid from generate_series(1,p_count)i);
 if n>0 then if n<>p_count or b-a+1<>p_count then raise exception 'entry_request_mismatch';end if;return jsonb_build_object('from',a,'to',b);end if;
 if q.closed or not coalesce(q.stop_until>clock_timestamp(),false) and q.issued<=q.admitted+q.missed then return null;end if;
 insert into public.entry_numbers(event_id,rehearsal,desk,number,request_id) select p_event,p_rehearsal,false,q.issued+i,md5(p_request::text||':'||i)::uuid from generate_series(1,p_count)i;
 update public.entry_queues set issued=q.issued+p_count where event_id=p_event and rehearsal=p_rehearsal and not desk;
 return jsonb_build_object('from',q.issued+1,'to',q.issued+p_count);
end;$$;

-- Ausgabe am Einlass: nur Admin, im bestehendem E-Nummernkreis; bei neuer Ausgabe alter ungenutzter Einmal-QR ungültig.
create or replace function public.entry_wait_issue(p_event uuid,p_rehearsal boolean,p_request uuid,p_handoff text,p_count integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;v jsonb;h bytea;
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 if p_request is null or p_handoff is null or p_handoff !~ '^[A-F0-9]{24}$' or p_count is null or p_count not between 1 and 50 then return jsonb_build_object('error','invalid');end if;
 h:=sha256(convert_to(p_handoff,'UTF8'));perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and request_id=p_request;
 if found then if g.source<>'door' or g.handoff_hash is distinct from h or g.persons<>p_count then return jsonb_build_object('error','stale');end if;return jsonb_build_object('ok',true,'from',g.first_number,'to',g.last_number);end if;
 v:=public.entry_wait_allocate(p_event,p_rehearsal,p_request,p_count);if v is null then return jsonb_build_object('error','not_stopped');end if;
 update public.entry_wait_groups set handoff_hash=null where event_id=p_event and rehearsal=p_rehearsal and source='door' and redeemed_at is null and handoff_hash is not null;
 insert into public.entry_wait_groups(event_id,rehearsal,request_id,source,persons,first_number,last_number,handoff_hash,code_hash) values(p_event,p_rehearsal,p_request,'door',p_count,(v->>'from')::int,(v->>'to')::int,h,sha256(convert_to(gen_random_uuid()::text,'UTF8')));
 return jsonb_build_object('ok',true,'from',(v->>'from')::int,'to',(v->>'to')::int);
end;$$;

-- Barzahlung ist nur vom Team bestätigter Abschluss an der offenen Kasse. Beträge werden nicht gespeichert.
-- Sperrreihenfolge immer Eingang -> Kasse. Derselbe K-Abschluss bleibt idempotent.
create or replace function public.entry_wait_cash_paid(p_event uuid,p_rehearsal boolean,p_number integer,p_persons integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;r jsonb;v jsonb;req uuid;
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) or p_number is null or p_number<1 or p_persons is null or p_persons not between 1 and 50 then return jsonb_build_object('error','invalid');end if;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and desk_number=p_number;
 if found then if g.source<>'cash' or g.persons<>p_persons then return jsonb_build_object('error','stale');end if;return jsonb_build_object('ok',true,'next',(select cash_number from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk),'entryFrom',g.first_number,'entryTo',g.last_number);end if;
 r:=public.pos_cash_open(p_event,p_rehearsal,p_number);if not coalesce((r->>'ok')::boolean,false) then return r;end if;
 req:=md5('cash:'||p_event::text||':'||p_rehearsal::text||':'||p_number::text)::uuid;
 v:=public.entry_wait_allocate(p_event,p_rehearsal,req,p_persons);
 insert into public.entry_wait_groups(event_id,rehearsal,request_id,source,desk_number,persons,first_number,last_number) values(p_event,p_rehearsal,req,'cash',p_number,p_persons,(v->>'from')::int,(v->>'to')::int);
 return r||jsonb_build_object('entryFrom',(v->>'from')::int,'entryTo',(v->>'to')::int);
end;$$;

-- Karte/Rehearsal: tatsächlichen bestehenden Verkauf verknüpfen; niemals Betrag oder Personenzahl vom Client glauben.
-- Identischer Request wie die bereits vorhandenen Einlassnummern des Verkaufs.
create or replace function public.entry_wait_sale_link(p_event uuid,p_rehearsal boolean,p_sale integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare s public.pos_sales%rowtype;g public.entry_wait_groups%rowtype;v jsonb;
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
 select * into s from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and number=p_sale and voided_at is null;
 if not found or s.persons not between 1 and 50 then return jsonb_build_object('error','invalid');end if;
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and sale_number=p_sale;
 if found then return jsonb_build_object('ok',true,'entryFrom',g.first_number,'entryTo',g.last_number);end if;
 v:=public.entry_wait_allocate(p_event,p_rehearsal,s.request_id,s.persons);
 insert into public.entry_wait_groups(event_id,rehearsal,request_id,source,desk_number,sale_number,persons,first_number,last_number) values(p_event,p_rehearsal,s.request_id,'sale',s.queue_number,s.number,s.persons,(v->>'from')::int,(v->>'to')::int);
 return jsonb_build_object('ok',true,'entryFrom',(v->>'from')::int,'entryTo',(v->>'to')::int);
end;$$;

-- Nummernlose Bar-Käufer: keine Buchung; nur wenn Eingang tatsächlich wartet, am Ende der Schlange einreihen.
create or replace function public.entry_wait_direct_cash(p_event uuid,p_rehearsal boolean,p_request uuid,p_handoff text,p_count integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;v jsonb;h bytea;ok boolean;door public.entry_queues%rowtype;
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 if p_request is null or p_handoff is null or p_handoff !~ '^[A-F0-9]{24}$' or p_count is null or p_count not between 1 and 50 then return jsonb_build_object('error','invalid');end if;
 if not p_rehearsal and to_regprocedure('public.kasse_access_ok(uuid,uuid)') is not null then execute 'select public.kasse_access_ok($1,$2)' into ok using auth.uid(),p_event;if not ok then raise exception 'kasse_locked' using errcode='42501';end if;end if;
 select * into door from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 h:=sha256(convert_to(p_handoff,'UTF8'));
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and request_id=p_request;
 if found then if g.source<>'direct_cash' or g.persons<>p_count or g.handoff_hash<>h then return jsonb_build_object('error','stale');end if;return jsonb_build_object('ok',true,'from',g.first_number,'to',g.last_number,'hasPlace',true);end if;
 v:=public.entry_wait_allocate(p_event,p_rehearsal,p_request,p_count);if v is null and door.event_id is not null and not door.closed then return jsonb_build_object('ok',true,'from',null,'to',null,'hasPlace',false);end if;
 insert into public.entry_wait_groups(event_id,rehearsal,request_id,source,persons,first_number,last_number,handoff_hash,code_hash)values(p_event,p_rehearsal,p_request,'direct_cash',p_count,(v->>'from')::int,(v->>'to')::int,h,sha256(convert_to(gen_random_uuid()::text,'UTF8')));
 return jsonb_build_object('ok',true,'from',(v->>'from')::int,'to',(v->>'to')::int,'hasPlace',true);
end;$$;
-- Bezahlte Gruppen, die während einer vollständig geschlossenen Tür ankamen, erst bei passender Regie einreihen.
create or replace function public.entry_wait_reconcile(p_event uuid,p_rehearsal boolean) returns int language plpgsql security definer set search_path='' as $$
declare g record;v jsonb;n int:=0;
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return 0;end if;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 for g in select * from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and source in ('cash','sale','direct_cash') and first_number is null and checked_at is null and not exists(select 1 from public.pos_sales s where s.event_id=p_event and s.rehearsal=p_rehearsal and s.number=entry_wait_groups.sale_number and s.voided_at is not null) order by created_at for update loop
  v:=public.entry_wait_allocate(p_event,p_rehearsal,g.request_id,g.persons);
  if v is not null then update public.entry_wait_groups set first_number=(v->>'from')::int,last_number=(v->>'to')::int where event_id=p_event and rehearsal=p_rehearsal and request_id=g.request_id;n:=n+1;end if;
 end loop;return n;
end;$$;
-- Einmalige Übergabe an Gerät, private Code-Rotation (idempotenter Retry).
create or replace function public.entry_wait_redeem(p_event uuid,p_rehearsal boolean,p_handoff text,p_private text) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;h bytea;secret bytea;
begin
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 if p_handoff is null or p_private is null or p_handoff !~ '^[A-F0-9]{24}$' or p_private !~ '^[A-F0-9]{24}$' or p_handoff=p_private then return jsonb_build_object('error','invalid');end if;
 h:=sha256(convert_to(p_handoff,'UTF8'));secret:=sha256(convert_to(p_private,'UTF8'));
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and handoff_hash=h;
 if not found then return jsonb_build_object('error','invalid');end if;
 if g.redeemed_at is not null and g.code_hash<>secret then return jsonb_build_object('error','claimed');end if;
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and handoff_hash=h for update;
 if not found or g.owner_id is not null and g.owner_id is distinct from auth.uid() then return jsonb_build_object('error','invalid');end if;
 if g.redeemed_at is not null then if g.code_hash<>secret then return jsonb_build_object('error','claimed');end if;
 else update public.entry_wait_groups set code_hash=secret,redeemed_at=clock_timestamp() where event_id=p_event and rehearsal=p_rehearsal and request_id=g.request_id;end if;
 return jsonb_build_object('ok',true);
end;$$;

-- Sicht auf kanonische E-Nummern ohne Änderung der Einlasszählung.
create or replace function public.entry_wait_view(g public.entry_wait_groups) returns jsonb language plpgsql stable set search_path='' as $$
declare q public.entry_queues%rowtype;ready int:=0;resolved int:=0;admitted int:=0;st text;paid boolean;
begin
 select * into q from public.entry_queues where event_id=g.event_id and rehearsal=g.rehearsal and not desk;
 paid:=g.source<>'door';
 if g.sale_number is not null and exists(select 1 from public.pos_sales where event_id=g.event_id and rehearsal=g.rehearsal and number=g.sale_number and voided_at is not null) then return jsonb_build_object('status','void','persons',g.persons,'paid',false,'from',g.first_number,'to',g.last_number,'ready',0,'admitted',0,'deskNumber',g.desk_number);end if;
 if g.first_number is not null then
  select count(*) filter(where n.admitted or n.missed_at_call is not null),count(*) filter(where n.admitted),count(*) filter(where not n.admitted and n.missed_at_call is null and n.number<=q.called_through) into resolved,admitted,ready from public.entry_numbers n where n.event_id=g.event_id and n.rehearsal=g.rehearsal and not n.desk and n.number between g.first_number and g.last_number;
 end if;
 st:=case when g.first_number is not null and resolved=g.persons then case when admitted=g.persons then 'finished' else 'resolved' end when q.event_id is null or q.closed or coalesce(q.stop_until>clock_timestamp(),false) then 'paused' when g.first_number is null and paid then 'paid_direct' when ready>0 then 'called' else 'waiting' end;
 return jsonb_build_object('status',st,'persons',g.persons,'paid',paid,'from',g.first_number,'to',g.last_number,'ready',case when st='called' then ready else 0 end,'admitted',admitted,'deskNumber',g.desk_number,'source',g.source,'checked',g.checked_at is not null);
end;$$;
-- Besucher: eigener E-Code oder der bereits verknüpfte K-Code. Kein Status eines fremden Kontos.
create or replace function public.entry_wait_status(p_event uuid,p_rehearsal boolean,p_source text,p_code text,p_action text) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;c public.desk_wait_claims%rowtype;who uuid:=auth.uid();result jsonb;opt boolean;
begin
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 if p_source not in ('entry','desk') or p_action not in ('read','bind','mute') or (p_code is not null and p_code !~ '^[A-F0-9]{24}$') then return jsonb_build_object('error','invalid');end if;
 if p_source='desk' then
  select * into c from public.desk_wait_claims where event_id=p_event and rehearsal=p_rehearsal and desk and cancelled_at is null and ((p_code is not null and code_hash=sha256(convert_to(p_code,'UTF8'))) or (p_code is null and owner_id=who)) order by number desc limit 1;
  if not found or c.owner_id is not null and c.owner_id is distinct from who then return jsonb_build_object('error','invalid');end if;
  select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and desk_number=c.number;
 else
  select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and ((p_code is not null and code_hash=sha256(convert_to(p_code,'UTF8'))) or (p_code is null and owner_id=who)) order by created_at desc limit 1;
 end if;
 if not found or g.request_id is null or g.owner_id is not null and g.owner_id is distinct from who then return jsonb_build_object('error','invalid');end if;
 if p_action<>'read' then
  select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and request_id=g.request_id for update;
  if g.owner_id is not null and g.owner_id is distinct from who then return jsonb_build_object('error','invalid');end if;
  if p_rehearsal or who is null or not exists(select 1 from public.profiles where id=who and nickname is not null and age_confirmed_at is not null and terms_accepted_at is not null) then return jsonb_build_object('error','login');end if;
  if p_action='bind' then update public.entry_wait_groups set owner_id=who,notify=true where event_id=p_event and rehearsal=p_rehearsal and request_id=g.request_id;g.owner_id:=who;g.notify:=true;
  else update public.entry_wait_groups set owner_id=who,notify=false where event_id=p_event and rehearsal=p_rehearsal and request_id=g.request_id;g.owner_id:=who;g.notify:=false;end if;
 end if;
 opt:=case when g.owner_id is not null then g.notify else coalesce(c.notify,false) end;
 result:=public.entry_wait_view(g);
 return result||jsonb_build_object('scanCode',g.scan_code,'notify',opt,'at',clock_timestamp());
end;$$;
-- Nur Team-Prüfung, QR ist ausdrücklich KEIN Eintrittsticket, keine Mutation.
create or replace function public.entry_wait_scan(p_event uuid,p_rehearsal boolean,p_scan text) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) or p_scan is null or p_scan !~ '^[A-F0-9]{32}$' then return jsonb_build_object('error','invalid');end if;
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and scan_code=p_scan;
 if not found then return jsonb_build_object('error','invalid');end if;
 return public.entry_wait_view(g);
end;$$;
-- Angetroffen markieren nach separater Ticketprüfung. Kein Einlass, keine Hallen- oder E-Personenzählung.
create or replace function public.entry_wait_mark_checked(p_event uuid,p_rehearsal boolean,p_scan text) returns jsonb language plpgsql security definer set search_path='' as $$
declare g public.entry_wait_groups%rowtype;v jsonb;
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) or p_scan is null or p_scan !~ '^[A-F0-9]{32}$' then return jsonb_build_object('error','invalid');end if;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
 select * into g from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and scan_code=p_scan for update;
 if not found then return jsonb_build_object('error','invalid');end if;
 v:=public.entry_wait_view(g);if v->>'status' not in ('called','paid_direct') then return jsonb_build_object('error','not_called');end if;
 update public.entry_wait_groups set checked_at=coalesce(checked_at,clock_timestamp()) where event_id=p_event and rehearsal=p_rehearsal and request_id=g.request_id;g.checked_at:=coalesce(g.checked_at,clock_timestamp());return public.entry_wait_view(g);
end;$$;
create or replace function public.entry_wait_summary(p_event uuid,p_rehearsal boolean) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return '[]'::jsonb;end if;
 return coalesce((select jsonb_agg(x.v order by x.at) from (select public.entry_wait_view(g) v,created_at at from public.entry_wait_groups g where event_id=p_event and rehearsal=p_rehearsal and not (first_number is null and checked_at is not null) and public.entry_wait_view(g)->>'status' not in ('finished','resolved','void') order by created_at limit 100)x),'[]'::jsonb);
end;$$;
-- Manuelle Vorwarnung für nächste noch nicht aufgerufene Gruppe; niemals Freigabe.
create or replace function public.entry_wait_warn(p_event uuid,p_rehearsal boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare req uuid;
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501';end if;
 if not public.entry_wait_enabled(p_event,p_rehearsal) then return false;end if;
 select g.request_id into req from public.entry_wait_groups g join public.entry_queues q on q.event_id=g.event_id and q.rehearsal=g.rehearsal and not q.desk where g.event_id=p_event and g.rehearsal=p_rehearsal and g.first_number>q.called_through and g.warned_at is null order by g.first_number limit 1 for update of g;
 if req is null then return false;end if;update public.entry_wait_groups set warned_at=clock_timestamp() where event_id=p_event and rehearsal=p_rehearsal and request_id=req;return true;
end;$$;
-- Service-only Push-Claim. Quellen der Einwilligung bleiben getrennt, nie Probe.
create or replace function public.entry_wait_push_claim(p_event uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare r record;result jsonb:='[]'::jsonb;
begin
 if not public.entry_wait_enabled(p_event,false) then return result;end if;
 for r in select g.*,coalesce(g.owner_id,c.owner_id) recipient,public.entry_wait_view(g)->>'status' st from public.entry_wait_groups g left join public.desk_wait_claims c on c.event_id=g.event_id and c.rehearsal=g.rehearsal and c.desk and c.number=g.desk_number where g.event_id=p_event and not g.rehearsal and coalesce(case when g.owner_id is not null then g.notify else c.notify end,false) and coalesce(g.owner_id,c.owner_id) is not null and ((g.called_sent_at is null and public.entry_wait_view(g)->>'status'='called') or (g.warned_at>clock_timestamp()-interval '2 minutes' and g.warned_sent_at is null and public.entry_wait_view(g)->>'status' in ('paused','waiting'))) order by g.first_number limit 50 for update of g skip locked loop
  if r.st='called' then update public.entry_wait_groups set called_sent_at=clock_timestamp(),warned_sent_at=coalesce(warned_sent_at,clock_timestamp()) where event_id=p_event and not rehearsal and request_id=r.request_id;
  else update public.entry_wait_groups set warned_sent_at=clock_timestamp() where event_id=p_event and not rehearsal and request_id=r.request_id;end if;
  result:=result||jsonb_build_array(jsonb_build_object('owner',r.recipient,'from',r.first_number,'to',r.last_number,'desk',r.desk_number is not null,'kind',case when r.st='called' then 'called' else 'soon' end));
 end loop;return result;
end;$$;
create or replace function public.entry_wait_cleanup() returns trigger language plpgsql security definer set search_path='' as $$
begin if old.rehearsal then delete from public.entry_wait_groups where event_id=old.event_id and rehearsal;end if;return old;end;$$;
drop trigger if exists entry_wait_cleanup on public.entry_queues;create trigger entry_wait_cleanup after delete on public.entry_queues for each row execute function public.entry_wait_cleanup();
create or replace function public.entry_wait_purge() returns int language plpgsql security definer set search_path='' as $$
declare n int;begin delete from public.entry_wait_groups g using public.events e where g.event_id=e.id and e.ends_at<clock_timestamp()-interval '1 hour';get diagnostics n=row_count;return n;end;$$;
do $$begin if to_regprocedure('cron.schedule(text,text,text)') is not null then execute 'select cron.schedule($1,$2,$3)' using 'tracacon-entry-wait-purge','*/15 * * * *','select public.entry_wait_purge()';end if;end;$$;
revoke all on function public.entry_wait_configure(uuid,boolean),public.entry_wait_reconcile(uuid,boolean),public.entry_wait_allocate(uuid,boolean,uuid,integer),public.entry_wait_issue(uuid,boolean,uuid,text,integer),public.entry_wait_cash_paid(uuid,boolean,integer,integer),public.entry_wait_sale_link(uuid,boolean,integer),public.entry_wait_direct_cash(uuid,boolean,uuid,text,integer),public.entry_wait_redeem(uuid,boolean,text,text),public.entry_wait_view(public.entry_wait_groups),public.entry_wait_status(uuid,boolean,text,text,text),public.entry_wait_scan(uuid,boolean,text),public.entry_wait_mark_checked(uuid,boolean,text),public.entry_wait_summary(uuid,boolean),public.entry_wait_warn(uuid,boolean),public.entry_wait_push_claim(uuid),public.entry_wait_enabled(uuid,boolean),public.entry_wait_cleanup(),public.entry_wait_purge() from public,anon,authenticated;
grant execute on function public.entry_wait_enabled(uuid,boolean),public.entry_wait_redeem(uuid,boolean,text,text),public.entry_wait_status(uuid,boolean,text,text,text) to anon,authenticated;
grant execute on function public.entry_wait_configure(uuid,boolean),public.entry_wait_reconcile(uuid,boolean),public.entry_wait_issue(uuid,boolean,uuid,text,integer),public.entry_wait_cash_paid(uuid,boolean,integer,integer),public.entry_wait_sale_link(uuid,boolean,integer),public.entry_wait_direct_cash(uuid,boolean,uuid,text,integer),public.entry_wait_scan(uuid,boolean,text),public.entry_wait_mark_checked(uuid,boolean,text),public.entry_wait_summary(uuid,boolean),public.entry_wait_warn(uuid,boolean) to authenticated;
grant execute on function public.entry_wait_push_claim(uuid),public.entry_wait_purge() to service_role;
commit;
