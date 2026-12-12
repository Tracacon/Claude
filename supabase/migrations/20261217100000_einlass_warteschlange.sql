-- Einlass ist unabhängig von Ticketprüfung und Gewinnspiel. Testbetrieb und Echtbetrieb teilen keine Nummern.
create table public.entry_queues (
  event_id uuid not null references public.events(id) on delete cascade,
  rehearsal boolean not null,
  stop_until timestamptz,
  initial_seconds integer not null default 0,
  adjustment_minutes integer not null default 0,
  revision integer not null default 1,
  issued integer not null default 0,
  called_through integer not null default 0,
  last_call_from integer not null default 0,
  admitted integer not null default 0,
  primary key (event_id, rehearsal),
  check (0 <= admitted and admitted <= called_through and called_through <= issued)
);

create table public.entry_numbers (
  event_id uuid not null,
  rehearsal boolean not null,
  number integer not null,
  request_id uuid not null,
  admitted boolean not null default false,
  primary key (event_id, rehearsal, number),
  unique (event_id, rehearsal, request_id),
  foreign key (event_id, rehearsal) references public.entry_queues(event_id, rehearsal) on delete cascade
);

alter table public.entry_queues enable row level security;
alter table public.entry_numbers enable row level security;
revoke all on public.entry_queues, public.entry_numbers from public, anon, authenticated;

-- Kein öffentlicher Zugriff auf einzelne Nummern, Zählstände oder interne Kennungen.
create function public.entry_status(p_event uuid, p_rehearsal boolean default false, p_team boolean default false)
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
  return jsonb_build_object(
    'serverNow', v_now,
    'stopUntil', q.stop_until,
    'initialSeconds', q.initial_seconds,
    'adjustmentMinutes', q.adjustment_minutes,
    'revision', q.revision,
    'hasQueue', q.issued > q.admitted,
    'calledThrough', q.called_through,
    'lastCallFrom', q.last_call_from
  ) || case when p_team then jsonb_build_object('issued', q.issued, 'admitted', q.admitted) else '{}'::jsonb end;
end;
$$;

create function public.entry_command(p_event uuid, p_rehearsal boolean, p_action text, p_value integer, p_revision integer, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q public.entry_queues%rowtype;
  v_now timestamptz;
  v_deadline timestamptz;
  v_number integer;
  v_actual_delta integer;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_action is null or p_action not in ('stop', 'open', 'adjust', 'issue', 'call', 'admit')
    then return jsonb_build_object('error','invalid'); end if;
  if not exists (
    select 1 from public.events
    where id = p_event and published
      and (p_rehearsal or clock_timestamp() between starts_at - interval '4 hours' and ends_at + interval '4 hours')
  ) then return jsonb_build_object('error','inactive'); end if;

  if p_action in ('stop','open') then
    if p_action = 'stop' and not coalesce(p_value between 1 and 360, false) then return jsonb_build_object('error','invalid'); end if;
    insert into public.entry_queues (event_id, rehearsal, revision)
    values (p_event, p_rehearsal, 0) on conflict do nothing;
  end if;
  select * into q from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal for update;
  if not found then return jsonb_build_object('error','inactive'); end if;

  -- Beim Wiederholen nach einer verlorenen Antwort dieselbe ausgegebene Nummer zeigen.
  if p_action = 'issue' and p_request is not null then
    select number into v_number from public.entry_numbers
    where event_id = p_event and rehearsal = p_rehearsal and request_id = p_request;
    if found then return jsonb_build_object('state',public.entry_status(p_event,p_rehearsal,true),'number',v_number); end if;
  end if;
  if p_action in ('stop','open','adjust','call') and p_revision is distinct from q.revision then
    return jsonb_build_object('error','updated');
  end if;
  v_now := clock_timestamp();

  case p_action
  when 'stop' then
    update public.entry_queues set stop_until = v_now + make_interval(mins => p_value),
      initial_seconds = p_value * 60, adjustment_minutes = 0, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal;
  when 'open' then
    update public.entry_queues set stop_until = null, initial_seconds = 0,
      adjustment_minutes = 0, revision = q.revision + 1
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

revoke all on function public.entry_status(uuid, boolean, boolean) from public, anon, authenticated;
revoke all on function public.entry_command(uuid, boolean, text, integer, integer, uuid) from public, anon, authenticated;
grant execute on function public.entry_status(uuid, boolean, boolean) to anon, authenticated;
grant execute on function public.entry_command(uuid, boolean, text, integer, integer, uuid) to authenticated;
