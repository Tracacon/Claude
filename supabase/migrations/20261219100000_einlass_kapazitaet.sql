-- Nach Blockaufruf und Direktverkauf. Bestehende Warteschlangen, Tickets und Kassen bleiben erhalten.
begin;
set local lock_timeout = '5s';

do $$
begin
  if to_regprocedure('public.pos_entry_block_action(uuid,boolean,text,integer,integer)') is null
    or to_regprocedure('public.pos_direct_ticket(uuid,boolean,text,boolean)') is null then
    raise exception 'Zuerst Blockaufruf und Direktverkauf installieren.';
  end if;
end;
$$;

-- Ein unbefristeter Stopp ist in PostgreSQL ein offenes Ende. Dadurch greifen sämtliche
-- bestehenden Sperren auf stop_until, auch für Direktkarten, Blockaufruf und alte Aufrufwege.
create or replace function public.entry_capacity_stop(p_event uuid,p_rehearsal boolean,p_revision integer,p_release boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q public.entry_queues%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_rehearsal is null or p_release is null or not exists (
    select 1 from public.events where id=p_event and published and
    (p_rehearsal or clock_timestamp() between starts_at-interval '4 hours' and ends_at+interval '4 hours')
  ) then return jsonb_build_object('error','inactive'); end if;

  if not p_release and p_revision = 0 then
    insert into public.entry_queues(event_id,rehearsal,desk,revision)
      values(p_event,p_rehearsal,false,0) on conflict do nothing;
  end if;
  select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
  if not found or p_revision is distinct from q.revision then return jsonb_build_object('error','updated'); end if;
  if q.closed then return jsonb_build_object('error','closed'); end if;
  if p_release and q.stop_until is distinct from 'infinity'::timestamptz then
    return jsonb_build_object('error','not_stopped');
  end if;
  update public.entry_queues set stop_until=case when p_release then null else 'infinity'::timestamptz end,
    first_batch=0, initial_seconds=0, adjustment_minutes=0, revision=q.revision+1
    where event_id=p_event and rehearsal=p_rehearsal and not desk;
  return jsonb_build_object('state',public.entry_status_v3(p_event,p_rehearsal,true,false));
end;
$$;
revoke all on function public.entry_capacity_stop(uuid,boolean,integer,boolean) from public,anon,authenticated;

create or replace function public.entry_status_v3(p_event uuid,p_rehearsal boolean,p_team boolean,p_desk boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare base jsonb; q public.entry_queues%rowtype;
begin
  base:=public.entry_status_uncoupled(p_event,p_rehearsal,p_team,p_desk);
  if base is null then return null; end if;
  -- Ältere Anzeigen brauchen auch während der Umstellung einen lesbaren Zeitpunkt in der Zukunft.
  if not p_desk and base->>'stopUntil' = 'infinity' then
    return base || jsonb_build_object('capacityHold',true,'stopUntil','9999-12-31T00:00:00Z','paidCalling','[]'::jsonb);
  end if;
  if p_desk then
    select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk;
    if q.cash_managed then return base||jsonb_build_object('cashManaged',true,'cashCurrent',case when not q.closed then q.cash_number end); end if;
  else
    return base||jsonb_build_object('paidCalling',coalesce((
      -- Auch offene Altbestände bleiben sichtbar. Neue Aufrufe sind in pos_desk_action begrenzt.
      select jsonb_agg(g.number order by g.number) from public.pos_paid_groups(p_event,p_rehearsal) g where g.called
    ),'[]'::jsonb));
  end if;
  return base;
end;
$$;

create or replace function public.entry_command_v3(p_event uuid,p_rehearsal boolean,p_action text,p_value integer,p_revision integer,p_request uuid,p_first_batch integer,p_desk boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare managed boolean; q public.entry_queues%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_action in ('hold','release') then
    if p_desk is distinct from false then return jsonb_build_object('error','invalid'); end if;
    return public.entry_capacity_stop(p_event,p_rehearsal,p_revision,p_action='release');
  end if;
  if p_desk then
    if p_action in ('stop','open','close') and exists(select 1 from public.events where id=p_event and published and
      (p_rehearsal or statement_timestamp() between starts_at-interval '4 hours' and ends_at+interval '4 hours')) then
      insert into public.entry_queues(event_id,rehearsal,desk,revision) values(p_event,p_rehearsal,true,0) on conflict do nothing;
    end if;
    select cash_managed into managed from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
    if not found then return jsonb_build_object('error','inactive'); end if;
    if managed then return jsonb_build_object('error','use_cash_control'); end if;
  else
    -- Die Prüfung und der Befehl müssen unter derselben Zeilensperre laufen, auch
    -- beim ersten Öffnen. Eine alte Timeransicht darf die Sperre nicht aufheben.
    if p_action = 'stop' and not coalesce(p_value between 1 and 360 and p_first_batch between 0 and 500,false)
      then return jsonb_build_object('error','invalid'); end if;
    if p_action in ('open','close','stop') and p_rehearsal is not null and exists (
      select 1 from public.events where id=p_event and published and
      (p_rehearsal or clock_timestamp() between starts_at-interval '4 hours' and ends_at+interval '4 hours')
    ) then
      insert into public.entry_queues(event_id,rehearsal,desk,revision) values(p_event,p_rehearsal,false,0) on conflict do nothing;
    end if;
    select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
    if q.stop_until='infinity'::timestamptz and p_action not in ('issue','close') then
      return jsonb_build_object('error','stopped');
    end if;
  end if;
  return public.entry_command_uncoupled(p_event,p_rehearsal,p_action,p_value,p_revision,p_request,p_first_batch,p_desk);
end;
$$;
revoke all on function public.entry_command_v3(uuid,boolean,text,integer,integer,uuid,integer,boolean) from public,anon;
grant execute on function public.entry_command_v3(uuid,boolean,text,integer,integer,uuid,integer,boolean) to authenticated;
revoke all on function public.entry_status_v3(uuid,boolean,boolean,boolean) from public;
grant execute on function public.entry_status_v3(uuid,boolean,boolean,boolean) to anon,authenticated;
commit;
