-- Einmaliger QR für die Übergabe am Kassenmonitor; private Handynummer bleibt getrennt.
begin;
set local lock_timeout='5s';
alter table public.desk_wait_claims add column if not exists handoff_hash bytea;
alter table public.desk_wait_claims add column if not exists handoff_redeemed_at timestamptz;
create unique index if not exists desk_wait_handoff_unique on public.desk_wait_claims(event_id,rehearsal,handoff_hash) where handoff_hash is not null;
create table if not exists public.desk_wait_estimates (
 event_id uuid not null references public.events(id) on delete cascade, rehearsal boolean not null,
 minutes int check(minutes between 1 and 240), primary key(event_id,rehearsal)
);
alter table public.desk_wait_estimates enable row level security;
revoke all on public.desk_wait_estimates from public,anon,authenticated;

create or replace function public.desk_wait_issue_handoff(p_event uuid,p_rehearsal boolean,p_request uuid,p_handoff text,p_persons integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r jsonb;n int;c public.desk_wait_claims%rowtype;h bytea;
begin
 if not (public.is_admin() or (p_rehearsal and public.is_team())) then raise exception 'forbidden' using errcode='42501';end if;
 if not public.desk_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 if p_request is null or p_persons is null or p_persons not between 1 and 50 or p_handoff is null or p_handoff !~ '^[A-F0-9]{24}$' then return jsonb_build_object('error','invalid');end if;
 h:=sha256(convert_to(p_handoff,'UTF8'));
 r:=public.pos_desk_action(p_event,p_rehearsal,'issue',null,p_request);
 if not coalesce((r->>'ok')::boolean,false) then return r;end if;
 n:=(r->>'number')::int;
 select * into c from public.desk_wait_claims where event_id=p_event and rehearsal=p_rehearsal and desk and number=n;
 if found then
  if c.handoff_hash is distinct from h or c.persons<>p_persons then return jsonb_build_object('error','stale');end if;
 else
  -- Neue Nummer macht die vorherige, noch nicht eingelöste Monitoranzeige ungültig. Bereits gebundene Handys bleiben erhalten.
  update public.desk_wait_claims set handoff_hash=null where event_id=p_event and rehearsal=p_rehearsal and handoff_redeemed_at is null and handoff_hash is not null;
  insert into public.desk_wait_claims(event_id,rehearsal,number,code_hash,persons,handoff_hash)
    values(p_event,p_rehearsal,n,sha256(convert_to(gen_random_uuid()::text,'UTF8')),p_persons,h);
 end if;
 return jsonb_build_object('ok',true,'number',n);
end;$$;

-- Browser erzeugt seinen eigenen geheimen Code. Der Monitor-Code ist danach nicht mehr nutzbar,
-- außer für einen idempotenten Retry desselben Browsers nach Netzfehler.
create or replace function public.desk_wait_redeem(p_event uuid,p_rehearsal boolean,p_handoff text,p_private text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.desk_wait_claims%rowtype;h bytea;secret bytea;
begin
 if not public.desk_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 if p_handoff is null or p_private is null or p_handoff !~ '^[A-F0-9]{24}$' or p_private !~ '^[A-F0-9]{24}$' or p_private=p_handoff then return jsonb_build_object('error','invalid');end if;
 h:=sha256(convert_to(p_handoff,'UTF8'));secret:=sha256(convert_to(p_private,'UTF8'));
 -- Unbekannte Codes (oder bereits fremd eingelöste Codes) blockieren die Kasse nicht.
 select * into c from public.desk_wait_claims where event_id=p_event and rehearsal=p_rehearsal and desk and handoff_hash=h;
 if not found or c.cancelled_at is not null then return jsonb_build_object('error','invalid');end if;
 if c.handoff_redeemed_at is not null and c.code_hash<>secret then return jsonb_build_object('error','claimed');end if;
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
 if not found then return jsonb_build_object('error','invalid');end if;
 select * into c from public.desk_wait_claims where event_id=p_event and rehearsal=p_rehearsal and desk and handoff_hash=h;
 if not found or c.cancelled_at is not null or (c.owner_id is not null and c.owner_id is distinct from auth.uid()) then return jsonb_build_object('error','invalid');end if;
 if c.handoff_redeemed_at is not null then
  if c.code_hash<>secret then return jsonb_build_object('error','claimed');end if;
 else
  if not exists(select 1 from public.entry_numbers n where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.number=c.number and not n.admitted and n.missed_at_call is null and n.cash_open_at is null) or exists(select 1 from public.pos_sales s where s.event_id=p_event and s.rehearsal=p_rehearsal and s.queue_number=c.number) then return jsonb_build_object('error','invalid');end if;
  update public.desk_wait_claims set code_hash=secret,handoff_redeemed_at=clock_timestamp() where event_id=p_event and rehearsal=p_rehearsal and desk and number=c.number;
 end if;
 return jsonb_build_object('ok',true,'number',c.number);
end;$$;

create or replace function public.desk_wait_estimate_set(p_event uuid,p_rehearsal boolean,p_minutes int) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not (public.is_admin() or (p_rehearsal and public.is_team())) then raise exception 'forbidden' using errcode='42501';end if;
 if not public.desk_wait_enabled(p_event,p_rehearsal) or (p_minutes is not null and p_minutes not between 1 and 240) then return false;end if;
 insert into public.desk_wait_estimates(event_id,rehearsal,minutes) values(p_event,p_rehearsal,p_minutes) on conflict(event_id,rehearsal) do update set minutes=excluded.minutes;
 return true;
end;$$;
create or replace function public.desk_wait_estimate_get(p_event uuid,p_rehearsal boolean) returns int
language sql stable security definer set search_path='' as $$
 select minutes from public.desk_wait_estimates where event_id=p_event and rehearsal=p_rehearsal and public.desk_wait_enabled(p_event,p_rehearsal)
$$;
create or replace function public.desk_wait_entry_status(p_event uuid,p_rehearsal boolean,p_team boolean,p_desk boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare base jsonb;
begin
 base:=public.entry_status_v4(p_event,p_rehearsal,p_team,p_desk);
 if base is not null and p_desk and coalesce((base->>'cashManaged')::boolean,false) and
 (public.desk_wait_enabled(p_event,p_rehearsal) or exists(select 1 from public.desk_wait_claims where event_id=p_event and rehearsal=p_rehearsal and desk and cancelled_at is not null)) then
  return base||jsonb_build_object('hasQueue',not coalesce((base->>'closed')::boolean,true) and public.pos_cash_waiting(p_event,p_rehearsal)>0,'estimatedWaitMinutes',public.desk_wait_estimate_get(p_event,p_rehearsal));
 end if;
 return base;
end;$$;
-- Probe-Reset darf die echte Schätzung nicht löschen.
create or replace function public.desk_wait_estimate_cleanup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.desk and old.rehearsal then delete from public.desk_wait_estimates where event_id=old.event_id and rehearsal;end if;return old;
end;$$;
drop trigger if exists desk_wait_estimate_cleanup on public.entry_queues;
create trigger desk_wait_estimate_cleanup after delete on public.entry_queues for each row execute function public.desk_wait_estimate_cleanup();
revoke all on function public.desk_wait_issue_handoff(uuid,boolean,uuid,text,integer),public.desk_wait_redeem(uuid,boolean,text,text),public.desk_wait_estimate_set(uuid,boolean,integer),public.desk_wait_estimate_get(uuid,boolean),public.desk_wait_estimate_cleanup() from public,anon,authenticated;
grant execute on function public.desk_wait_issue_handoff(uuid,boolean,uuid,text,integer),public.desk_wait_estimate_set(uuid,boolean,integer) to authenticated;
grant execute on function public.desk_wait_redeem(uuid,boolean,text,text),public.desk_wait_estimate_get(uuid,boolean) to anon,authenticated;
commit;
