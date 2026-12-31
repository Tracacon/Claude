-- Einlass neu geordnet (Entscheidung Daniel, 25.12.2026). Nach 20261224150000_kasse_direkt_und_probe_neustart.sql.
-- 1. Jede verkaufte Karte bekommt eine eigene Ticketnummer (sechs Zeichen). Auch bestehende Verkäufe bekommen sie nachträglich.
-- 2. Am Einlass wird pro Ticket eingelassen, auf Wunsch der ganze Kauf auf einmal.
-- 3. Während einer Einlasspause bekommen Käufer an der Tageskasse automatisch Einlass-Nummern, eine pro Person.
-- 4. Hallenzähler: Personen drinnen und erlaubte Höchstzahl.
-- 5. Grund der Einlasspause für den Monitor.
-- Bestehende Verkäufe, Nummern, Preise und Einlassdaten bleiben unverändert. Mehrfach ausführbar.
begin;
set local lock_timeout = '5s';
do $$
begin
  if to_regprocedure('public.pos_reset_rehearsal(uuid)') is null
    or to_regprocedure('public.entry_command_v3(uuid,boolean,text,integer,integer,uuid,integer,boolean)') is null then
    raise exception 'Zuerst 20261224150000_kasse_direkt_und_probe_neustart.sql anwenden.';
  end if;
end;
$$;

-- 1. Tickets ---------------------------------------------------------------
create table if not exists public.pos_tickets (
  event_id uuid not null,
  rehearsal boolean not null,
  sale_number integer not null,
  seq integer not null check (seq >= 1),
  code text not null check (code ~ '^[A-Z0-9]{6}$'),
  label text not null,
  admitted_at timestamptz,
  admitted_by uuid references public.profiles(id) on delete set null,
  primary key (event_id, rehearsal, sale_number, seq),
  unique (event_id, rehearsal, code),
  foreign key (event_id, rehearsal, sale_number) references public.pos_sales(event_id, rehearsal, number) on delete cascade
);
alter table public.pos_tickets enable row level security;
revoke all on public.pos_tickets from public, anon, authenticated;

-- Ohne leicht verwechselbare Zeichen (0/O, 1/I/L, 2/Z, 5/S, 8/B)
create or replace function public.pos_ticket_code() returns text language plpgsql volatile set search_path = '' as $$
declare
  v_chars constant text := 'ACDEFGHJKMNPQRTUVWXY34679';
  v_bytes bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  v_code text := '';
begin
  for i in 0..5 loop
    v_code := v_code || substr(v_chars, get_byte(v_bytes, i) % 25 + 1, 1);
  end loop;
  return v_code;
end;
$$;
revoke all on function public.pos_ticket_code() from public, anon, authenticated;

create or replace function public.pos_tickets_add(p_event uuid, p_rehearsal boolean, p_number integer, p_label text, p_qty integer)
returns void language plpgsql set search_path = '' as $$
declare v_seq integer; v_try integer;
begin
  select coalesce(max(seq), 0) into v_seq from public.pos_tickets where event_id = p_event and rehearsal = p_rehearsal and sale_number = p_number;
  for i in 1..p_qty loop
    v_try := 0;
    loop
      begin
        insert into public.pos_tickets (event_id, rehearsal, sale_number, seq, code, label)
          values (p_event, p_rehearsal, p_number, v_seq + i, public.pos_ticket_code(), p_label);
        exit;
      exception when unique_violation then
        v_try := v_try + 1;
        if v_try > 20 then raise; end if;
      end;
    end loop;
  end loop;
end;
$$;
revoke all on function public.pos_tickets_add(uuid, boolean, integer, text, integer) from public, anon, authenticated;

create or replace function public.pos_tickets_from_line() returns trigger language plpgsql set search_path = '' as $$
begin
  perform public.pos_tickets_add(new.event_id, new.rehearsal, new.number, new.label, new.qty);
  return new;
end;
$$;
drop trigger if exists pos_tickets_from_line on public.pos_sale_lines;
create trigger pos_tickets_from_line after insert on public.pos_sale_lines
  for each row execute function public.pos_tickets_from_line();

-- Bestehende Verkäufe nachträglich mit Tickets versehen. Ein schon eingelassener Kauf gilt als ganz eingelassen.
do $$
declare l record;
begin
  for l in select sl.* from public.pos_sale_lines sl
    where not exists (select 1 from public.pos_tickets t where t.event_id = sl.event_id and t.rehearsal = sl.rehearsal and t.sale_number = sl.number)
    order by sl.event_id, sl.rehearsal, sl.number, sl.item_key
  loop
    perform public.pos_tickets_add(l.event_id, l.rehearsal, l.number, l.label, l.qty);
  end loop;
end;
$$;

-- Einzeln eingelassene Tickets, deren Kauf nicht schon über den alten Ticketcode ganz drin ist.
-- Eigene Funktion: Die Sammeldatei tageskasse-komplett.sql darf erneut laufen, ohne etwas davon zurückzusetzen.
create or replace function public.pos_tickets_admitted(p_event uuid, p_rehearsal boolean)
returns integer language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  return (select count(*) from public.pos_tickets t where t.event_id = p_event and t.rehearsal = p_rehearsal and t.admitted_at is not null
    and not exists (select 1 from public.pos_direct_admissions a where a.event_id = t.event_id and a.rehearsal = t.rehearsal and a.number = t.sale_number))::int;
end;
$$;
revoke all on function public.pos_tickets_admitted(uuid, boolean) from public, anon, authenticated;
grant execute on function public.pos_tickets_admitted(uuid, boolean) to authenticated;

-- Tickets mehrerer Verkäufe, zum Anzeigen an der Kasse
create or replace function public.pos_sale_tickets(p_event uuid, p_rehearsal boolean, p_numbers integer[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_numbers is null or cardinality(p_numbers) > 50 then return '{}'::jsonb; end if;
  return coalesce((select jsonb_object_agg(x.sale_number::text, x.tickets) from (
    select t.sale_number, jsonb_agg(jsonb_build_object('code', t.code, 'label', t.label,
      'admitted', t.admitted_at is not null or exists (select 1 from public.pos_direct_admissions a
        where a.event_id = t.event_id and a.rehearsal = t.rehearsal and a.number = t.sale_number)) order by t.seq) as tickets
    from public.pos_tickets t
    where t.event_id = p_event and t.rehearsal = p_rehearsal and t.sale_number = any(p_numbers)
    group by t.sale_number) x), '{}'::jsonb);
end;
$$;
revoke all on function public.pos_sale_tickets(uuid, boolean, integer[]) from public, anon, authenticated;
grant execute on function public.pos_sale_tickets(uuid, boolean, integer[]) to authenticated;

-- Ticket am Einlass prüfen. p_admit: null = nur ansehen, 'one' = dieses Ticket, 'all' = alle offenen Tickets dieses Kaufs.
-- Nimmt auch die alten Ticketcodes (TK-…) an; dann gilt der ganze Kauf.
create or replace function public.pos_ticket_check(p_event uuid, p_rehearsal boolean, p_code text, p_admit text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9-]', '', 'g'));
  d public.entry_queues%rowtype;
  s public.pos_sales%rowtype;
  v_ticket public.pos_tickets%rowtype;
  v_whole boolean := false;
  v_count integer := 0;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or (p_admit is not null and p_admit not in ('one', 'all')) then return jsonb_build_object('error', 'invalid'); end if;
  if not exists (select 1 from public.events where id = p_event and published and
    (p_rehearsal or statement_timestamp() between starts_at - interval '4 hours' and ends_at + interval '4 hours')) then
    return jsonb_build_object('error', 'inactive');
  end if;
  if p_admit is not null then
    -- Gleiche Sperren und Reihenfolge wie beim alten Ticketcode: erst Einlass, dann Kasse.
    select * into d from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal and not desk for update;
    if not found or d.closed or d.stop_until > clock_timestamp() then return jsonb_build_object('error', 'entry_closed'); end if;
    perform 1 from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal and desk for update;
  end if;
  if v_code ~ '^TK-' then
    select * into s from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal and ticket_code = v_code;
    v_whole := found;
  else
    v_code := replace(v_code, '-', '');
    select * into v_ticket from public.pos_tickets where event_id = p_event and rehearsal = p_rehearsal and code = v_code;
    if found then select * into s from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal and number = v_ticket.sale_number; end if;
  end if;
  if s.number is null then return jsonb_build_object('error', 'ticket_invalid'); end if;
  if s.voided_at is not null then return jsonb_build_object('error', 'ticket_void'); end if;
  if exists (select 1 from public.pos_direct_admissions where event_id = p_event and rehearsal = p_rehearsal and number = s.number) then
    -- Über den alten Code ist schon der ganze Kauf drin.
    if p_admit is not null then return jsonb_build_object('error', 'ticket_used'); end if;
  elsif p_admit = 'one' and not v_whole then
    update public.pos_tickets set admitted_at = clock_timestamp(), admitted_by = auth.uid()
      where event_id = p_event and rehearsal = p_rehearsal and sale_number = s.number and seq = v_ticket.seq and admitted_at is null;
    get diagnostics v_count = row_count;
    if v_count = 0 then return jsonb_build_object('error', 'ticket_used'); end if;
  elsif p_admit is not null then
    update public.pos_tickets set admitted_at = clock_timestamp(), admitted_by = auth.uid()
      where event_id = p_event and rehearsal = p_rehearsal and sale_number = s.number and admitted_at is null;
    get diagnostics v_count = row_count;
    if v_count = 0 then return jsonb_build_object('error', 'ticket_used'); end if;
  end if;
  return jsonb_build_object('code', case when v_whole then null else v_code end, 'sale', s.number, 'tier', s.tier_label,
    'persons', s.persons, 'admittedNow', v_count,
    'tickets', public.pos_sale_tickets(p_event, p_rehearsal, array[s.number])->(s.number::text));
end;
$$;
revoke all on function public.pos_ticket_check(uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function public.pos_ticket_check(uuid, boolean, text, text) to authenticated;

-- Protokoll: wer welches Ticket eingelassen hat (nur wenn das Protokoll installiert ist)
create or replace function public.pos_tickets_log() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.admitted_at is null and new.admitted_at is not null
    and to_regprocedure('public.staff_log_add(uuid,boolean,text,text,integer,jsonb)') is not null then
    execute 'select public.staff_log_add($1,$2,''einlass'',''ticket_admit'',$3,$4)'
      using new.event_id, new.rehearsal, new.sale_number, jsonb_build_object('ticket', new.code);
  end if;
  return new;
end;
$$;
revoke all on function public.pos_tickets_log() from public, anon, authenticated;
drop trigger if exists pos_tickets_log on public.pos_tickets;
create trigger pos_tickets_log after update on public.pos_tickets for each row execute function public.pos_tickets_log();

-- 2. Einlass-Nummern für Käufer an der Tageskasse ---------------------------------
-- Nur während einer Einlasspause, eine Nummer pro Person, hinten in derselben Schlange wie alle anderen.
-- Wiederholt mit derselben Anfrage dieselben Nummern.
create or replace function public.entry_issue_many(p_event uuid, p_rehearsal boolean, p_count integer, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare q public.entry_queues%rowtype; v_from integer; v_to integer;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_request is null or not coalesce(p_count between 1 and 50, false) then return jsonb_build_object('error', 'invalid'); end if;
  if not exists (select 1 from public.events where id = p_event and published and
    (p_rehearsal or clock_timestamp() between starts_at - interval '4 hours' and ends_at + interval '4 hours')) then
    return jsonb_build_object('error', 'inactive');
  end if;
  select * into q from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal and not desk for update;
  if not found then return jsonb_build_object('error', 'not_stopped'); end if;
  select min(number), max(number) into v_from, v_to from public.entry_numbers
    where event_id = p_event and rehearsal = p_rehearsal and not desk
      and request_id in (select md5(p_request::text || ':' || i)::uuid from generate_series(1, p_count) i);
  if v_from is not null then return jsonb_build_object('from', v_from, 'to', v_to); end if;
  if q.closed then return jsonb_build_object('error', 'closed'); end if;
  if not coalesce(q.stop_until > clock_timestamp(), false) then return jsonb_build_object('error', 'not_stopped'); end if;
  insert into public.entry_numbers (event_id, rehearsal, desk, number, request_id)
    select p_event, p_rehearsal, false, q.issued + i, md5(p_request::text || ':' || i)::uuid from generate_series(1, p_count) i;
  update public.entry_queues set issued = q.issued + p_count where event_id = p_event and rehearsal = p_rehearsal and not desk;
  return jsonb_build_object('from', q.issued + 1, 'to', q.issued + p_count);
end;
$$;
revoke all on function public.entry_issue_many(uuid, boolean, integer, uuid) from public, anon, authenticated;
grant execute on function public.entry_issue_many(uuid, boolean, integer, uuid) to authenticated;

-- 3. Hallenzähler ---------------------------------------------------------------
create table if not exists public.entry_hall (
  event_id uuid not null references public.events(id) on delete cascade,
  rehearsal boolean not null,
  inside integer not null default 0 check (inside between 0 and 100000),
  capacity integer check (capacity between 1 and 100000),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (event_id, rehearsal)
);
alter table public.entry_hall enable row level security;
revoke all on public.entry_hall from public, anon, authenticated;

create or replace function public.entry_hall_active(p_event uuid, p_rehearsal boolean) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.events where id = p_event and published and
    (p_rehearsal or clock_timestamp() between starts_at - interval '4 hours' and ends_at + interval '4 hours'))
$$;
revoke all on function public.entry_hall_active(uuid, boolean) from public, anon, authenticated;

create or replace function public.entry_hall_get(p_event uuid, p_rehearsal boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare h public.entry_hall%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into h from public.entry_hall where event_id = p_event and rehearsal = p_rehearsal;
  return jsonb_build_object('inside', coalesce(h.inside, 0), 'capacity', h.capacity, 'at', h.updated_at);
end;
$$;

-- p_delta: Personen rein (+) oder raus (−). Nie unter 0.
create or replace function public.entry_hall_change(p_event uuid, p_rehearsal boolean, p_delta integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_delta is null or p_delta = 0 or p_delta not between -100 and 100 then return jsonb_build_object('error', 'invalid'); end if;
  if not public.entry_hall_active(p_event, p_rehearsal) then return jsonb_build_object('error', 'inactive'); end if;
  insert into public.entry_hall (event_id, rehearsal, inside) values (p_event, p_rehearsal, greatest(0, p_delta))
    on conflict (event_id, rehearsal) do update set inside = least(100000, greatest(0, public.entry_hall.inside + p_delta)), updated_at = clock_timestamp();
  return public.entry_hall_get(p_event, p_rehearsal);
end;
$$;

-- Korrektur und Höchstzahl. p_capacity null = keine Höchstzahl.
create or replace function public.entry_hall_set(p_event uuid, p_rehearsal boolean, p_inside integer, p_capacity integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_inside is null or p_inside not between 0 and 100000 or (p_capacity is not null and p_capacity not between 1 and 100000) then
    return jsonb_build_object('error', 'invalid');
  end if;
  if not public.entry_hall_active(p_event, p_rehearsal) then return jsonb_build_object('error', 'inactive'); end if;
  insert into public.entry_hall (event_id, rehearsal, inside, capacity) values (p_event, p_rehearsal, p_inside, p_capacity)
    on conflict (event_id, rehearsal) do update set inside = p_inside, capacity = p_capacity, updated_at = clock_timestamp();
  return public.entry_hall_get(p_event, p_rehearsal);
end;
$$;
revoke all on function public.entry_hall_get(uuid, boolean), public.entry_hall_change(uuid, boolean, integer), public.entry_hall_set(uuid, boolean, integer, integer)
  from public, anon, authenticated;
grant execute on function public.entry_hall_get(uuid, boolean), public.entry_hall_change(uuid, boolean, integer), public.entry_hall_set(uuid, boolean, integer, integer)
  to authenticated;

-- 4. Grund der Einlasspause -----------------------------------------------------
create table if not exists public.entry_pause_reasons (
  event_id uuid not null references public.events(id) on delete cascade,
  rehearsal boolean not null,
  reason text check (reason in ('spread', 'wardrobe', 'full', 'short')),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (event_id, rehearsal)
);
alter table public.entry_pause_reasons enable row level security;
revoke all on public.entry_pause_reasons from public, anon, authenticated;

create or replace function public.entry_reason_set(p_event uuid, p_rehearsal boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or (p_reason is not null and p_reason not in ('spread', 'wardrobe', 'full', 'short')) then return jsonb_build_object('error', 'invalid'); end if;
  if not public.entry_hall_active(p_event, p_rehearsal) then return jsonb_build_object('error', 'inactive'); end if;
  insert into public.entry_pause_reasons (event_id, rehearsal, reason) values (p_event, p_rehearsal, p_reason)
    on conflict (event_id, rehearsal) do update set reason = p_reason, updated_at = clock_timestamp();
  return jsonb_build_object('reason', p_reason);
end;
$$;
revoke all on function public.entry_reason_set(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.entry_reason_set(uuid, boolean, text) to authenticated;

-- Stand wie entry_status_v3, dazu der Grund der Pause. Öffentlich lesbar wie v3.
create or replace function public.entry_status_v4(p_event uuid, p_rehearsal boolean, p_team boolean, p_desk boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare base jsonb;
begin
  base := public.entry_status_v3(p_event, p_rehearsal, p_team, p_desk);
  if base is null or p_desk then return base; end if;
  return base || jsonb_build_object('pauseReason',
    (select reason from public.entry_pause_reasons where event_id = p_event and rehearsal = p_rehearsal));
end;
$$;
revoke all on function public.entry_status_v4(uuid, boolean, boolean, boolean) from public;
grant execute on function public.entry_status_v4(uuid, boolean, boolean, boolean) to anon, authenticated;

-- 5. Probe neu starten (pos_reset_rehearsal löscht die Warteschlangen der Probe): Hallenzähler und Grund gehen mit.
-- Tickets verschwinden mit den Probeverkäufen. pos_reset_rehearsal selbst bleibt unverändert.
create or replace function public.entry_rehearsal_cleanup() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.rehearsal and not old.desk then
    delete from public.entry_hall where event_id = old.event_id and rehearsal;
    delete from public.entry_pause_reasons where event_id = old.event_id and rehearsal;
  end if;
  return old;
end;
$$;
revoke all on function public.entry_rehearsal_cleanup() from public, anon, authenticated;
drop trigger if exists entry_rehearsal_cleanup on public.entry_queues;
create trigger entry_rehearsal_cleanup after delete on public.entry_queues for each row execute function public.entry_rehearsal_cleanup();
commit;
