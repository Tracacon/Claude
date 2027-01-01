-- Personal arbeitet mit klaren, serverseitig bestimmten Modi. Eine Freigabe zur
-- Wartelistenausgabe ist KEIN Verkauf, KEIN Platz in der Halle und KEINE Einlassfreigabe.
begin;
set local lock_timeout='5s';

-- Die projizierte Warteliste (Admin-Schalter am Kassenmonitor) gilt gleichzeitig als
-- Freigabe für ausdrücklich freigeschaltete Kassengeräte. Keine neue globale Teamrolle.
create or replace function public.entry_staff_status(p_event uuid,p_rehearsal boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.events%rowtype; d public.entry_queues%rowtype; q public.entry_queues%rowtype; h jsonb;
  desk_access boolean; window_ok boolean; issue_ok boolean; desk_mode text; entry_mode text; occupancy text;
  cap int; persons int; scans_at timestamptz;
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if p_rehearsal is null then return jsonb_build_object('error','invalid');end if;
 select * into e from public.events where id=p_event and published;
 if not found then return jsonb_build_object('error','inactive');end if;
 window_ok:=p_rehearsal or clock_timestamp() between e.starts_at-interval '4 hours' and e.ends_at;
 desk_access:=p_rehearsal or public.is_admin() or public.kasse_access_ok(auth.uid(),p_event);
 select * into d from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk;
 select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk;
 issue_ok:=desk_access and window_ok and public.desk_wait_enabled(p_event,p_rehearsal)
  and (d.event_id is null or (d.cash_managed and d.closed))
  and exists(select 1 from public.entry_monitor_remote m where m.event_id=p_event and m.rehearsal=p_rehearsal and m.lane='desk' and m.notice and m.notice_until>clock_timestamp());
 desk_mode:=case when not desk_access then 'locked' when not window_ok then 'closed' when issue_ok then 'waitlist'
   when d.event_id is not null and d.cash_managed and not d.closed and (p_rehearsal or exists(select 1 from public.pos_settings where event_id=p_event and control_enabled and prices_confirmed_at is not null)) then 'cash' else 'closed' end;
 entry_mode:=case when not window_ok then 'closed' when q.event_id is null then 'unknown' when q.closed then 'closed'
   when coalesce(q.stop_until>clock_timestamp(),false) then 'paused' else 'open' end;
 h:=public.entry_hall_state(p_event,p_rehearsal);
 cap:=(h->>'capacity')::int;persons:=(h->>'inside')::int;scans_at:=(h->>'scannedAt')::timestamptz;
 -- Nie aus einem alten oder fehlenden Scannerstand eine automatische Zutrittsfreigabe ableiten.
 occupancy:=case when cap is null or cap<=0 or scans_at is null or scans_at<=clock_timestamp()-interval '10 minutes' then 'unknown'
   when persons>=cap then 'full' when persons::numeric/cap>=0.9 then 'warn' else 'ok' end;
 return jsonb_build_object('deskMode',desk_mode,'entryMode',entry_mode,'occupancy',occupancy,'canIssueDesk',issue_ok,
  'entryDigital',public.entry_wait_enabled(p_event,p_rehearsal),'inside',case when occupancy<>'unknown' then persons end,
  'capacity',case when occupancy<>'unknown' then cap end);
end;$$;

-- Eng begrenzte Operation für das Kassensystem. Die Admin-Regie bleibt unverändert.
-- Reihenfolge: dieselbe Advisory-Sperre wie monitor_remote_issue, Kassen-Queue, Display.
-- Erst nach erneuter Prüfung unter Sperre wird eine Nummer angelegt.
create or replace function public.desk_staff_issue(p_event uuid,p_rehearsal boolean,p_request uuid,p_handoff text,p_count int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.entry_queues%rowtype; m public.entry_monitor_remote%rowtype; c public.desk_wait_claims%rowtype;
 n int; h bytea; expires timestamptz; staff_id uuid:=auth.uid();
begin
 if not public.is_team() then raise exception 'forbidden' using errcode='42501';end if;
 if p_rehearsal is null or p_request is null or p_handoff is null or p_handoff !~ '^[A-F0-9]{24}$' or p_count is null or p_count not between 1 and 50
 then return jsonb_build_object('error','invalid');end if;
 if not p_rehearsal and not public.is_admin() then
  perform 1 from public.kasse_access where user_id=staff_id and event_id=p_event and status='unlocked' for share;
  if not found or not public.kasse_access_ok(staff_id,p_event) then return jsonb_build_object('error','locked');end if;
 end if;
 if not public.desk_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','disabled');end if;
 -- Vor dem Initialisieren einer leeren Queue muss eine gültige Admin-Freigabe vorliegen.
 if not exists(select 1 from public.entry_monitor_remote where event_id=p_event and rehearsal=p_rehearsal and lane='desk' and notice and notice_until>clock_timestamp())
 then return jsonb_build_object('error','not_released');end if;
 perform pg_advisory_xact_lock(hashtextextended(p_event::text||':'||p_rehearsal::text||':desk',0));
 insert into public.entry_queues(event_id,rehearsal,desk,closed,cash_managed) values(p_event,p_rehearsal,true,true,true) on conflict do nothing;
 select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
 select * into m from public.entry_monitor_remote where event_id=p_event and rehearsal=p_rehearsal and lane='desk' for update;
 if not found or not m.notice or not coalesce(m.notice_until>clock_timestamp(),false) or not q.closed or not q.cash_managed
   or not public.desk_wait_enabled(p_event,p_rehearsal) then return jsonb_build_object('error','not_released');end if;
 h:=sha256(convert_to(p_handoff,'UTF8'));
 select number into n from public.entry_numbers where event_id=p_event and rehearsal=p_rehearsal and desk and request_id=p_request;
 if found then
  select * into c from public.desk_wait_claims where event_id=p_event and rehearsal=p_rehearsal and desk and number=n;
  if not found or c.handoff_hash is distinct from h or c.persons<>p_count then return jsonb_build_object('error','stale');end if;
  return jsonb_build_object('ok',true,'number',n);
 end if;
 n:=q.issued+1;
 insert into public.entry_numbers(event_id,rehearsal,desk,number,request_id) values(p_event,p_rehearsal,true,n,p_request);
 update public.entry_queues set issued=n,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
 update public.desk_wait_claims set handoff_hash=null where event_id=p_event and rehearsal=p_rehearsal and handoff_redeemed_at is null and handoff_hash is not null;
 insert into public.desk_wait_claims(event_id,rehearsal,number,code_hash,persons,handoff_hash)
 values(p_event,p_rehearsal,n,sha256(convert_to(gen_random_uuid()::text,'UTF8')),p_count,h);
 select case when p_rehearsal then clock_timestamp()+interval '12 hours' else least(ends_at,clock_timestamp()+interval '12 hours') end into expires from public.events where id=p_event;
 update public.entry_monitor_remote set handoff=p_handoff,first_number=n,last_number=n,expires_at=expires
  where event_id=p_event and rehearsal=p_rehearsal and lane='desk';
 return jsonb_build_object('ok',true,'number',n);
end;$$;
revoke all on function public.entry_staff_status(uuid,boolean),public.desk_staff_issue(uuid,boolean,uuid,text,int) from public,anon,authenticated;
grant execute on function public.entry_staff_status(uuid,boolean),public.desk_staff_issue(uuid,boolean,uuid,text,int) to authenticated;
-- Live-Regie bleibt beim Admin. Team-Proben und der oben eng begrenzte
-- Ausgabe-RPC bleiben möglich. Der bisherige Kern bleibt unverändert.
do $$begin
 if to_regprocedure('public.pos_desk_action_before_team_waitlist(uuid,boolean,text,integer,uuid)') is null then
  alter function public.pos_desk_action(uuid,boolean,text,integer,uuid) rename to pos_desk_action_before_team_waitlist;
 end if;
end;$$;
revoke all on function public.pos_desk_action_before_team_waitlist(uuid,boolean,text,integer,uuid) from public,anon,authenticated;
create or replace function public.pos_desk_action(p_event uuid,p_rehearsal boolean,p_action text,p_number integer,p_request uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not (public.is_admin() or (p_rehearsal and public.is_team())) then raise exception 'forbidden' using errcode='42501';end if;
 return public.pos_desk_action_before_team_waitlist(p_event,p_rehearsal,p_action,p_number,p_request);
end;$$;
revoke all on function public.pos_desk_action(uuid,boolean,text,integer,uuid) from public,anon,authenticated;
grant execute on function public.pos_desk_action(uuid,boolean,text,integer,uuid) to authenticated;
commit;
