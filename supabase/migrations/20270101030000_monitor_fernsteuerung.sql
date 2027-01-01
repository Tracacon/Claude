-- Geräteübergreifende Anzeige, getrennt nach Event, Probe und Monitor. Kein Zutritt/Verkauf durch diese Daten.
begin;
set local lock_timeout='5s';
create table if not exists public.entry_monitor_remote (
 event_id uuid not null references public.events(id) on delete cascade,
 rehearsal boolean not null, lane text not null check(lane in ('desk','entry')),
 handoff text check(handoff is null or handoff ~ '^[A-F0-9]{24}$'),
 first_number int, last_number int, expires_at timestamptz,
 notice boolean not null default false, notice_until timestamptz, sound boolean, volume int check(volume between 0 and 100),
 seen_at timestamptz, is_full boolean not null default false, offline boolean not null default true,
 primary key(event_id,rehearsal,lane)
);
alter table public.entry_monitor_remote enable row level security;
revoke all on public.entry_monitor_remote from public,anon,authenticated;

-- QR und Nummer entstehen in derselben Transaktion; ein Retry nach einem späteren Aufruf setzt den alten QR nicht erneut.
create or replace function public.monitor_remote_issue(p_event uuid,p_rehearsal boolean,p_lane text,p_request uuid,p_handoff text,p_count int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r jsonb; was_issued boolean; a int;b int;expired timestamptz;
begin
 if not (public.is_admin() or (p_rehearsal and p_lane='desk' and public.is_team())) then raise exception 'forbidden' using errcode='42501';end if;
 if p_lane not in ('entry','desk') or p_rehearsal is null then return jsonb_build_object('error','invalid');end if;
 perform pg_advisory_xact_lock(hashtextextended(p_event::text||':'||p_rehearsal::text||':'||p_lane,0));
 perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk=(p_lane='desk') for update;
 if p_lane='desk' then
  was_issued:=exists(select 1 from public.entry_numbers where event_id=p_event and rehearsal=p_rehearsal and desk and request_id=p_request);
  r:=public.desk_wait_issue_handoff(p_event,p_rehearsal,p_request,p_handoff,p_count);
  a:=(r->>'number')::int;b:=a;
 else
  was_issued:=exists(select 1 from public.entry_wait_groups where event_id=p_event and rehearsal=p_rehearsal and request_id=p_request);
  r:=public.entry_wait_issue(p_event,p_rehearsal,p_request,p_handoff,p_count);
  a:=(r->>'from')::int;b:=(r->>'to')::int;
 end if;
 if not coalesce((r->>'ok')::boolean,false) or a is null or was_issued then return r;end if;
 select case when p_rehearsal then clock_timestamp()+interval '12 hours' else least(ends_at,clock_timestamp()+interval '12 hours') end into expired from public.events where id=p_event;
 insert into public.entry_monitor_remote(event_id,rehearsal,lane,handoff,first_number,last_number,expires_at)
 values(p_event,p_rehearsal,p_lane,p_handoff,a,b,expired)
 on conflict(event_id,rehearsal,lane) do update set handoff=excluded.handoff,first_number=excluded.first_number,last_number=excluded.last_number,expires_at=excluded.expires_at;
 return r;
end;$$;

-- Die Anzeige darf nur vom Team gelesen werden; Besucher-Status-APIs enthalten niemals den Übergabecode.
-- Der Heartbeat wird ausschließlich von einem echten angemeldeten Monitor geschickt, nicht von der Vorschau.
create or replace function public.monitor_remote_get(p_event uuid,p_rehearsal boolean,p_lane text,p_full boolean default null,p_offline boolean default null,p_default_sound boolean default null,p_default_volume int default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.entry_monitor_remote%rowtype; code text;
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if p_lane not in ('entry','desk') or p_rehearsal is null or not exists(select 1 from public.events where id=p_event and published) then return null;end if;
 if p_full is not null and p_offline is not null then
  insert into public.entry_monitor_remote(event_id,rehearsal,lane,seen_at,is_full,offline,sound,volume) values(p_event,p_rehearsal,p_lane,clock_timestamp(),p_full,p_offline,case when p_lane='entry' then p_default_sound end,case when p_lane='entry' and p_default_volume between 0 and 100 then p_default_volume end)
  on conflict(event_id,rehearsal,lane) do update set seen_at=excluded.seen_at,is_full=excluded.is_full,offline=excluded.offline,sound=coalesce(entry_monitor_remote.sound,excluded.sound),volume=coalesce(entry_monitor_remote.volume,excluded.volume);
 end if;
 select * into m from public.entry_monitor_remote where event_id=p_event and rehearsal=p_rehearsal and lane=p_lane;
 if not found then return jsonb_build_object('handoff',null,'notice',false,'sound',null,'volume',null,'connected',false,'full',false,'offline',false);end if;
 if m.expires_at>clock_timestamp() and
  ((p_lane='desk' and public.desk_wait_enabled(p_event,p_rehearsal) and exists(select 1 from public.desk_wait_claims c where c.event_id=p_event and c.rehearsal=p_rehearsal and c.number=m.first_number and c.cancelled_at is null and c.handoff_hash=sha256(convert_to(m.handoff,'UTF8'))))
  or (p_lane='entry' and public.entry_wait_enabled(p_event,p_rehearsal) and exists(select 1 from public.entry_wait_groups g join public.entry_queues q on q.event_id=g.event_id and q.rehearsal=g.rehearsal and not q.desk where g.event_id=p_event and g.rehearsal=p_rehearsal and g.source='door' and g.first_number=m.first_number and g.handoff_hash=sha256(convert_to(m.handoff,'UTF8')) and not q.closed and q.called_through<g.first_number)))
 then code:=m.handoff;end if;
 return jsonb_build_object('handoff',case when code is null then null else jsonb_build_object('number',m.first_number,'to',m.last_number,'code',code) end,
 'notice',m.notice and coalesce(m.notice_until>clock_timestamp(),false),'sound',m.sound,'volume',m.volume,'connected',coalesce(m.seen_at>clock_timestamp()-interval '12 seconds',false),'full',m.is_full,'offline',m.offline);
end;$$;

create or replace function public.monitor_remote_set(p_event uuid,p_rehearsal boolean,p_lane text,p_action text,p_value int default null,p_number int default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not (public.is_admin() or (p_rehearsal and p_lane='desk' and public.is_team())) then raise exception 'forbidden' using errcode='42501';end if;
 if p_lane not in ('entry','desk') or p_rehearsal is null or not exists(select 1 from public.events where id=p_event and published) then return false;end if;
 if p_action='notice' and p_lane='desk' and p_value in (0,1) then
  insert into public.entry_monitor_remote(event_id,rehearsal,lane,notice,notice_until) values(p_event,p_rehearsal,p_lane,p_value=1,clock_timestamp()+interval '12 hours')
  on conflict(event_id,rehearsal,lane) do update set notice=excluded.notice,notice_until=excluded.notice_until,handoff=case when excluded.notice then entry_monitor_remote.handoff else null end;
 elsif p_action='sound' and p_lane='entry' and p_value in (0,1) then
  insert into public.entry_monitor_remote(event_id,rehearsal,lane,sound) values(p_event,p_rehearsal,p_lane,p_value=1)
  on conflict(event_id,rehearsal,lane) do update set sound=excluded.sound;
 elsif p_action='volume' and p_lane='entry' and p_value between 0 and 100 then
  insert into public.entry_monitor_remote(event_id,rehearsal,lane,volume) values(p_event,p_rehearsal,p_lane,p_value)
  on conflict(event_id,rehearsal,lane) do update set volume=excluded.volume;
 elsif p_action='clear' and p_number is not null then
  update public.entry_monitor_remote set handoff=null where event_id=p_event and rehearsal=p_rehearsal and lane=p_lane and first_number=p_number;
 else return false;end if;
 return true;
end;$$;

-- Aufruf, Öffnen/Schließen oder Probe-Reset entfernen die Anzeige geräteübergreifend, ohne Wartelistenplätze zu ändern.
create or replace function public.monitor_remote_queue_cleanup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then
  delete from public.entry_monitor_remote where event_id=old.event_id and rehearsal=old.rehearsal and lane=(case when old.desk then 'desk' else 'entry' end);return old;
 end if;
 if old.closed is distinct from new.closed or old.called_through is distinct from new.called_through or old.cash_number is distinct from new.cash_number
    or (old.stop_until is not null and new.stop_until is null) then
  update public.entry_monitor_remote set handoff=null,notice=false where event_id=new.event_id and rehearsal=new.rehearsal and lane=(case when new.desk then 'desk' else 'entry' end);
 end if;
 return new;
end;$$;
drop trigger if exists monitor_remote_queue_cleanup on public.entry_queues;
create trigger monitor_remote_queue_cleanup after update or delete on public.entry_queues for each row execute function public.monitor_remote_queue_cleanup();

create or replace function public.monitor_remote_config_cleanup() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not new.enabled then
  update public.entry_monitor_remote set handoff=null,notice=false where event_id=new.event_id and not rehearsal and lane=(case when tg_table_name='desk_wait_config' then 'desk' else 'entry' end);
 end if;
 return new;
end;$$;
drop trigger if exists monitor_remote_desk_config_cleanup on public.desk_wait_config;
create trigger monitor_remote_desk_config_cleanup after insert or update on public.desk_wait_config for each row execute function public.monitor_remote_config_cleanup();
drop trigger if exists monitor_remote_entry_config_cleanup on public.entry_wait_config;
create trigger monitor_remote_entry_config_cleanup after insert or update on public.entry_wait_config for each row execute function public.monitor_remote_config_cleanup();

create or replace function public.monitor_remote_purge() returns int language plpgsql security definer set search_path='' as $$
declare n int;begin
 update public.entry_monitor_remote set handoff=null where handoff is not null and expires_at<=clock_timestamp();
 get diagnostics n=row_count;return n;
end;$$;
do $$begin if to_regprocedure('cron.schedule(text,text,text)') is not null then execute 'select cron.schedule($1,$2,$3)' using 'tracacon-monitor-remote-purge','*/15 * * * *','select public.monitor_remote_purge()';end if;end;$$;
revoke all on function public.monitor_remote_issue(uuid,boolean,text,uuid,text,int),public.monitor_remote_get(uuid,boolean,text,boolean,boolean,boolean,int),public.monitor_remote_set(uuid,boolean,text,text,int,int),public.monitor_remote_queue_cleanup(),public.monitor_remote_config_cleanup(),public.monitor_remote_purge() from public,anon,authenticated;
grant execute on function public.monitor_remote_issue(uuid,boolean,text,uuid,text,int),public.monitor_remote_get(uuid,boolean,text,boolean,boolean,boolean,int),public.monitor_remote_set(uuid,boolean,text,text,int,int) to authenticated;
grant execute on function public.monitor_remote_purge() to service_role;
commit;
