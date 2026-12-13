-- Veranstaltungsdaten bleiben unverändert; bestehende Warteschlangen beginnen ohne geplanten Aufruf.
alter table public.entry_queues
  add column closed boolean not null default false,
  add column first_batch integer not null default 0 check (first_batch between 0 and 500);

create or replace function public.entry_status(p_event uuid, p_rehearsal boolean default false, p_team boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q public.entry_queues%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if (p_rehearsal or p_team) and not public.is_team() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.events
    where id = p_event and published
      and (p_rehearsal or v_now between starts_at - interval '4 hours' and ends_at + interval '4 hours')
  ) then return null; end if;
  select * into q from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal;
  if not found then return null; end if;
  -- Die erste Abfrage nach 0:00 schreibt den Aufruf fest. Die Bedingung wird auch nach
  -- einer konkurrierenden Sperre erneut geprüft: Die Gruppe kann nur einmal aufgerufen werden.
  if not q.closed and q.first_batch > 0 and q.stop_until <= v_now then
    update public.entry_queues
      set last_call_from = case when issued > called_through then called_through + 1 else last_call_from end,
          called_through = called_through + least(first_batch, issued - called_through),
          first_batch = 0, adjustment_minutes = 0, revision = revision + 1
      where event_id = p_event and rehearsal = p_rehearsal
        and not closed and first_batch > 0 and stop_until <= v_now
      returning * into q;
    if not found then
      select * into q from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal;
      if not found then return null; end if;
    end if;
    v_now := clock_timestamp();
  end if;
  return jsonb_build_object(
    'serverNow', v_now,
    'stopUntil', q.stop_until,
    'closed', q.closed,
    'initialSeconds', q.initial_seconds,
    'adjustmentMinutes', q.adjustment_minutes,
    'revision', q.revision,
    'hasQueue', not q.closed and q.issued > q.admitted,
    'calledThrough', q.called_through,
    'lastCallFrom', q.last_call_from
  ) || case when p_team then jsonb_build_object('issued', q.issued, 'admitted', q.admitted, 'firstBatch', q.first_batch) else '{}'::jsonb end;
end;
$$;

create function public.entry_command_v2(p_event uuid, p_rehearsal boolean, p_action text, p_value integer, p_revision integer, p_request uuid, p_first_batch integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q public.entry_queues%rowtype;
  v_now timestamptz;
  v_deadline timestamptz;
  v_number integer;
  v_actual_delta integer;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_action is null or p_action not in ('stop', 'open', 'adjust', 'issue', 'call', 'admit', 'plan', 'close')
    then return jsonb_build_object('error','invalid'); end if;
  if not exists (
    select 1 from public.events
    where id = p_event and published
      and (p_rehearsal or clock_timestamp() between starts_at - interval '4 hours' and ends_at + interval '4 hours')
  ) then return jsonb_build_object('error','inactive'); end if;

  if p_action = 'stop' and not coalesce(p_first_batch between 0 and 500, false) then
    return jsonb_build_object('error','invalid');
  end if;
  if p_action in ('stop','open','close') then
    if p_action = 'stop' and not coalesce(p_value between 1 and 360, false) then return jsonb_build_object('error','invalid'); end if;
    insert into public.entry_queues (event_id, rehearsal, revision)
    values (p_event, p_rehearsal, 0) on conflict do nothing;
  end if;
  select * into q from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal for update;
  if not found then return jsonb_build_object('error','inactive'); end if;

  -- Geschlossen hat Vorrang: Keine alten Ansagen reaktivieren oder neue Nummern ausgeben.
  if q.closed and p_action not in ('open','close') then return jsonb_build_object('error','closed'); end if;
  if p_action not in ('open','close') and q.first_batch > 0 and q.stop_until <= clock_timestamp() then
    perform public.entry_status(p_event,p_rehearsal,true);
    select * into q from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal;
  end if;

  -- Beim Wiederholen nach einer verlorenen Antwort dieselbe ausgegebene Nummer zeigen.
  if p_action = 'issue' and p_request is not null then
    select number into v_number from public.entry_numbers
    where event_id = p_event and rehearsal = p_rehearsal and request_id = p_request;
    if found then return jsonb_build_object('state',public.entry_status(p_event,p_rehearsal,true),'number',v_number); end if;
  end if;
  if p_action in ('stop','open','adjust','call','plan') and p_revision is distinct from q.revision then
    return jsonb_build_object('error','updated');
  end if;
  v_now := clock_timestamp();

  case p_action
  when 'stop' then
    update public.entry_queues set stop_until = v_now + make_interval(mins => p_value),
      initial_seconds = p_value * 60, first_batch = p_first_batch, adjustment_minutes = 0, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal;
  when 'open' then
    update public.entry_queues set stop_until = case when first_batch > 0 then v_now else null end,
      initial_seconds = 0, closed = false, adjustment_minutes = 0, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal;
  when 'close' then
    update public.entry_queues set stop_until = null, initial_seconds = 0, first_batch = 0,
      closed = true, adjustment_minutes = 0, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal and not closed;
  when 'plan' then
    if not coalesce(q.stop_until > v_now,false) then return jsonb_build_object('error','not_stopped'); end if;
    if not coalesce(p_value between 0 and 500,false) then return jsonb_build_object('error','invalid'); end if;
    update public.entry_queues set first_batch = p_value, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal;
  when 'adjust' then
    if not coalesce(q.stop_until > v_now,false) then return jsonb_build_object('error','not_stopped'); end if;
    if p_value is null or p_value = 0 or p_value not between -360 and 360 then return jsonb_build_object('error','invalid'); end if;
    v_deadline := greatest(v_now, least(v_now + interval '6 hours', q.stop_until + make_interval(mins => p_value)));
    v_actual_delta := round(extract(epoch from (v_deadline - q.stop_until)) / 60)::integer;
    update public.entry_queues set stop_until = v_deadline, adjustment_minutes = v_actual_delta, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal;
  when 'issue' then
    if not coalesce(q.stop_until > v_now,false) then return jsonb_build_object('error','not_stopped'); end if;
    if p_request is null then return jsonb_build_object('error','invalid'); end if;
    v_number := q.issued + 1;
    insert into public.entry_numbers values (p_event, p_rehearsal, v_number, p_request, false);
    update public.entry_queues set issued = v_number
    where event_id = p_event and rehearsal = p_rehearsal;
  when 'call' then
    if coalesce(q.stop_until > v_now,false) then return jsonb_build_object('error','stopped'); end if;
    if not coalesce(p_value between 1 and least(500, q.issued - q.called_through),false) then return jsonb_build_object('error','invalid'); end if;
    update public.entry_queues set last_call_from = q.called_through + 1, called_through = q.called_through + p_value,
      revision = q.revision + 1, adjustment_minutes = 0
    where event_id = p_event and rehearsal = p_rehearsal;
  when 'admit' then
    if coalesce(q.stop_until > v_now,false) then return jsonb_build_object('error','stopped'); end if;
    if not coalesce(p_value between 1 and q.called_through,false) then return jsonb_build_object('error','not_called'); end if;
    update public.entry_numbers set admitted = true
    where event_id = p_event and rehearsal = p_rehearsal and number = p_value and not admitted;
    if not found then return jsonb_build_object('error','already_admitted'); end if;
    update public.entry_queues set admitted = q.admitted + 1
    where event_id = p_event and rehearsal = p_rehearsal;
  end case;

  return jsonb_build_object('state',public.entry_status(p_event,p_rehearsal,true),'number',v_number);
end;
$$;

-- Alte App-Versionen bleiben bis zum Deployment bedienbar, aber respektieren »geschlossen«.
create or replace function public.entry_command(p_event uuid, p_rehearsal boolean, p_action text, p_value integer, p_revision integer, p_request uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select public.entry_command_v2(p_event,p_rehearsal,p_action,p_value,p_revision,p_request,0);
$$;

revoke all on function public.entry_command_v2(uuid,boolean,text,integer,integer,uuid,integer) from public, anon, authenticated;
grant execute on function public.entry_command_v2(uuid,boolean,text,integer,integer,uuid,integer) to authenticated;
