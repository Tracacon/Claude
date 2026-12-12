-- Einmal im Supabase SQL Editor ausführen, wenn die Tageskassen-Datei an q.closed scheiterte.
-- Voraussetzung: Einlass-Grundmigration 20261217100000. Keine der beiden Folge-Dateien muss vorher laufen.
-- Die vorhandenen Warteschlangen und Nummern bleiben erhalten. Diese Reparatur ist wiederholbar.
begin;
set local lock_timeout = '5s';

alter table public.entry_queues
  add column if not exists closed boolean not null default false,
  add column if not exists first_batch integer not null default 0,
  add column if not exists desk boolean not null default false,
  add column if not exists missed integer not null default 0,
  add column if not exists replaced integer not null default 0;

alter table public.entry_numbers
  add column if not exists desk boolean not null default false,
  add column if not exists missed_at_call integer;

-- Wenn eine frühere Ausführung die Nummernkreise nicht vollständig umgestellt hat,
-- baut die Transaktion nur die Schlüssel dieser beiden Tabellen neu auf.
do $repair$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.entry_queues'::regclass
      and contype='p' and pg_get_constraintdef(oid)='PRIMARY KEY (event_id, rehearsal, desk)')
    or not exists (select 1 from pg_constraint where conrelid='public.entry_numbers'::regclass
      and contype='p' and pg_get_constraintdef(oid)='PRIMARY KEY (event_id, rehearsal, desk, number)')
    or not exists (select 1 from pg_constraint where conrelid='public.entry_numbers'::regclass
      and contype='u' and pg_get_constraintdef(oid)='UNIQUE (event_id, rehearsal, desk, request_id)')
    or not exists (select 1 from pg_constraint where conrelid='public.entry_numbers'::regclass
      and contype='f' and confrelid='public.entry_queues'::regclass
      and conname='entry_numbers_event_id_rehearsal_desk_fkey' and confdeltype='c' and convalidated)
  then
    alter table public.entry_numbers
      drop constraint if exists entry_numbers_event_id_rehearsal_fkey,
      drop constraint if exists entry_numbers_event_id_rehearsal_desk_fkey,
      drop constraint if exists entry_numbers_pkey,
      drop constraint if exists entry_numbers_event_id_rehearsal_request_id_key,
      drop constraint if exists entry_numbers_event_id_rehearsal_desk_request_id_key;
    alter table public.entry_queues drop constraint if exists entry_queues_pkey;
    alter table public.entry_queues add primary key (event_id,rehearsal,desk);
    alter table public.entry_numbers
      add primary key (event_id,rehearsal,desk,number),
      add unique (event_id,rehearsal,desk,request_id),
      add foreign key (event_id,rehearsal,desk) references public.entry_queues(event_id,rehearsal,desk) on delete cascade;
  end if;

  if not exists (select 1 from pg_constraint where conrelid='public.entry_queues'::regclass
      and conname='entry_queues_first_batch_check') then
    alter table public.entry_queues add constraint entry_queues_first_batch_check check (first_batch between 0 and 500);
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.entry_queues'::regclass
      and conname='entry_queues_desk_counts_check') then
    alter table public.entry_queues add constraint entry_queues_desk_counts_check
      check (replaced >= 0 and replaced <= missed and admitted + missed <= called_through);
  end if;
  if not exists (select 1 from pg_constraint where conrelid='public.entry_numbers'::regclass
      and conname='entry_numbers_desk_attendance_check') then
    alter table public.entry_numbers add constraint entry_numbers_desk_attendance_check
      check (not admitted or missed_at_call is null);
  end if;
end;
$repair$;

create or replace function public.entry_status_v3(p_event uuid, p_rehearsal boolean, p_team boolean, p_desk boolean)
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
  select * into q from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk;
  if not found then return null; end if;
  -- Die erste Abfrage nach 0:00 schreibt den Aufruf fest. Die Bedingung wird auch nach
  -- einer konkurrierenden Sperre erneut geprüft: Die Gruppe kann nur einmal aufgerufen werden.
  if not q.closed and q.first_batch > 0 and q.stop_until <= v_now then
    update public.entry_queues
      set last_call_from = case when issued > called_through then called_through + 1 else last_call_from end,
          replaced = replaced + least(missed - replaced, first_batch, issued - called_through),
          called_through = called_through + least(first_batch, issued - called_through),
          first_batch = 0, adjustment_minutes = 0, revision = revision + 1
      where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk
        and not closed and first_batch > 0 and stop_until <= v_now
      returning * into q;
    if not found then
      select * into q from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk;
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
    'hasQueue', not q.closed and q.issued > q.admitted + q.missed,
    'calledThrough', q.called_through,
    'lastCallFrom', q.last_call_from
  ) || case when p_team then jsonb_build_object(
    'issued', q.issued, 'admitted', q.admitted, 'firstBatch', q.first_batch, 'missed', q.missed, 'replacementSlots', q.missed - q.replaced,
    'waitingAtDoor', coalesce((
      select jsonb_agg(n.number order by n.number) from (
        select number from public.entry_numbers
        where event_id=p_event and rehearsal=p_rehearsal and desk=p_desk and number<=q.called_through
          and not admitted and missed_at_call is null
        order by number limit 50
      ) n
    ),'[]'::jsonb)
  ) else '{}'::jsonb end;
end;
$$;

create or replace function public.entry_command_v3(p_event uuid, p_rehearsal boolean, p_action text, p_value integer, p_revision integer, p_request uuid, p_first_batch integer, p_desk boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q public.entry_queues%rowtype;
  v_now timestamptz;
  v_deadline timestamptz;
  v_number integer;
  v_actual_delta integer;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_desk is null or p_action is null or p_action not in ('stop', 'open', 'adjust', 'issue', 'call', 'admit', 'plan', 'close', 'miss', 'unmiss')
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
    insert into public.entry_queues (event_id, rehearsal, desk, revision)
    values (p_event, p_rehearsal, p_desk, 0) on conflict do nothing;
  end if;
  select * into q from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk for update;
  if not found then return jsonb_build_object('error','inactive'); end if;

  -- Geschlossen hat Vorrang: Keine alten Ansagen reaktivieren oder neue Nummern ausgeben.
  if q.closed and p_action not in ('open','close') then return jsonb_build_object('error','closed'); end if;
  if p_action not in ('open','close') and q.first_batch > 0 and q.stop_until <= clock_timestamp() then
    perform public.entry_status_v3(p_event,p_rehearsal,true,p_desk);
    select * into q from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk;
  end if;

  -- Beim Wiederholen nach einer verlorenen Antwort dieselbe ausgegebene Nummer zeigen.
  if p_action = 'issue' and p_request is not null then
    select number into v_number from public.entry_numbers
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk and request_id = p_request;
    if found then return jsonb_build_object('state',public.entry_status_v3(p_event,p_rehearsal,true,p_desk),'number',v_number); end if;
  end if;
  if p_action in ('stop','open','adjust','call','plan') and p_revision is distinct from q.revision then
    return jsonb_build_object('error','updated');
  end if;
  v_now := clock_timestamp();

  case p_action
  when 'stop' then
    update public.entry_queues set stop_until = v_now + make_interval(mins => p_value),
      initial_seconds = p_value * 60, first_batch = p_first_batch, adjustment_minutes = 0, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk;
  when 'open' then
    update public.entry_queues set stop_until = case when first_batch > 0 then v_now else null end,
      initial_seconds = 0, closed = false, adjustment_minutes = 0, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk;
  when 'close' then
    update public.entry_queues set stop_until = null, initial_seconds = 0, first_batch = 0,
      closed = true, adjustment_minutes = 0, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk and not closed;
  when 'plan' then
    if not coalesce(q.stop_until > v_now,false) then return jsonb_build_object('error','not_stopped'); end if;
    if not coalesce(p_value between 0 and 500,false) then return jsonb_build_object('error','invalid'); end if;
    update public.entry_queues set first_batch = p_value, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk;
  when 'adjust' then
    if not coalesce(q.stop_until > v_now,false) then return jsonb_build_object('error','not_stopped'); end if;
    if p_value is null or p_value = 0 or p_value not between -360 and 360 then return jsonb_build_object('error','invalid'); end if;
    v_deadline := greatest(v_now, least(v_now + interval '6 hours', q.stop_until + make_interval(mins => p_value)));
    v_actual_delta := round(extract(epoch from (v_deadline - q.stop_until)) / 60)::integer;
    update public.entry_queues set stop_until = v_deadline, adjustment_minutes = v_actual_delta, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk;
  when 'issue' then
    if not coalesce(q.stop_until > v_now,false) then return jsonb_build_object('error','not_stopped'); end if;
    if p_request is null then return jsonb_build_object('error','invalid'); end if;
    v_number := q.issued + 1;
    insert into public.entry_numbers(event_id, rehearsal, desk, number, request_id) values (p_event, p_rehearsal, p_desk, v_number, p_request);
    update public.entry_queues set issued = v_number
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk;
  when 'call' then
    if coalesce(q.stop_until > v_now,false) then return jsonb_build_object('error','stopped'); end if;
    if not coalesce(p_value between 1 and least(500, q.issued - q.called_through),false) then return jsonb_build_object('error','invalid'); end if;
    update public.entry_queues set last_call_from = q.called_through + 1, called_through = q.called_through + p_value,
      replaced = q.replaced + least(q.missed - q.replaced,p_value), revision = q.revision + 1, adjustment_minutes = 0
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk;
  when 'admit' then
    if coalesce(q.stop_until > v_now,false) then return jsonb_build_object('error','stopped'); end if;
    if not coalesce(p_value between 1 and q.called_through,false) then return jsonb_build_object('error','not_called'); end if;
    update public.entry_numbers set admitted = true
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk and number = p_value and not admitted and missed_at_call is null;
    if not found then
      if exists (select 1 from public.entry_numbers where event_id=p_event and rehearsal=p_rehearsal and desk=p_desk
        and number=p_value and missed_at_call is not null) then return jsonb_build_object('error','already_missed'); end if;
      return jsonb_build_object('error','already_admitted');
    end if;
    update public.entry_queues set admitted = q.admitted + 1
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk;
  when 'miss' then
    if coalesce(q.stop_until > v_now,false) then return jsonb_build_object('error','stopped'); end if;
    if not coalesce(p_value between 1 and q.called_through,false) then return jsonb_build_object('error','not_called'); end if;
    update public.entry_numbers set missed_at_call = q.called_through
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk
      and number = p_value and not admitted and missed_at_call is null;
    if not found then return jsonb_build_object('error','already_resolved'); end if;
    update public.entry_queues set missed = q.missed + 1, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk;
  when 'unmiss' then
    if coalesce(q.stop_until > v_now,false) then return jsonb_build_object('error','stopped'); end if;
    update public.entry_numbers set missed_at_call = null
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk
      and number = p_value and missed_at_call = q.called_through;
    if not found then return jsonb_build_object('error','cannot_unmiss'); end if;
    update public.entry_queues set missed = q.missed - 1, revision = q.revision + 1
    where event_id = p_event and rehearsal = p_rehearsal and desk = p_desk;
  end case;

  return jsonb_build_object('state',public.entry_status_v3(p_event,p_rehearsal,true,p_desk),'number',v_number);
end;
$$;

-- Alte Clients und bestehende Event-Links bleiben beim regulären Einlass.
create or replace function public.entry_status(p_event uuid,p_rehearsal boolean default false,p_team boolean default false)
returns jsonb language sql security definer set search_path = '' as $$
  select public.entry_status_v3(p_event,p_rehearsal,p_team,false)
$$;
create or replace function public.entry_command_v2(p_event uuid,p_rehearsal boolean,p_action text,p_value integer,p_revision integer,p_request uuid,p_first_batch integer)
returns jsonb language sql security definer set search_path = '' as $$
  select public.entry_command_v3(p_event,p_rehearsal,p_action,p_value,p_revision,p_request,p_first_batch,false)
$$;

-- Ein Gastgerät fragt vor einem Aufruf nur nach der Gültigkeit seiner eingegebenen Nummer.
-- Keine Namen, Kennungen, Testlisten, Ausgabezahlen oder individuellen Einlasszeitpunkte.
create or replace function public.entry_ticket_ready(p_event uuid,p_desk boolean,p_number integer)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.entry_numbers n
    join public.entry_queues q using (event_id,rehearsal,desk)
    join public.events e on e.id = q.event_id
    where q.event_id=p_event and not q.rehearsal and q.desk=p_desk and n.number=p_number
      and e.published and now() between e.starts_at - interval '4 hours' and e.ends_at + interval '4 hours'
      and not q.closed and (q.stop_until is null or q.stop_until<=now())
      and n.number<=q.called_through and not n.admitted and n.missed_at_call is null
  )
$$;

revoke all on function public.entry_status_v3(uuid,boolean,boolean,boolean), public.entry_command_v3(uuid,boolean,text,integer,integer,uuid,integer,boolean), public.entry_ticket_ready(uuid,boolean,integer) from public, anon, authenticated;
grant execute on function public.entry_status_v3(uuid,boolean,boolean,boolean), public.entry_ticket_ready(uuid,boolean,integer) to anon, authenticated;
grant execute on function public.entry_command_v3(uuid,boolean,text,integer,integer,uuid,integer,boolean) to authenticated;

-- Auch die Schnittstelle der ersten App-Version bleibt mit demselben Einlass kompatibel.
create or replace function public.entry_command(p_event uuid,p_rehearsal boolean,p_action text,p_value integer,p_revision integer,p_request uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select public.entry_command_v3(p_event,p_rehearsal,p_action,p_value,p_revision,p_request,0,false)
$$;
revoke all on function public.entry_status(uuid,boolean,boolean), public.entry_command(uuid,boolean,text,integer,integer,uuid), public.entry_command_v2(uuid,boolean,text,integer,integer,uuid,integer) from public, anon, authenticated;
grant execute on function public.entry_status(uuid,boolean,boolean) to anon, authenticated;
grant execute on function public.entry_command(uuid,boolean,text,integer,integer,uuid), public.entry_command_v2(uuid,boolean,text,integer,integer,uuid,integer) to authenticated;
notify pgrst, 'reload schema';
commit;
select 'Einlass und Tageskasse bereit' as ergebnis;
