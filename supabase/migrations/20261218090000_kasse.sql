-- Kasse für die Tageskasse (Eintritt): Preise je Event, lückenlose Nummern, Bestätigen, Korrektur nur durch Admins.
-- Ersetzt KEINE zugelassene Kasse. Die App zählt, ordnet zu und kontrolliert; Fragen zu Kassensicherungsverordnung
-- und TSE sind vor dem Echtbetrieb mit dem Steuerberater zu klären (docs/KASSE.md).
-- Alle Tabellen sind für Clients gesperrt; Zugriff nur über die Funktionen unten.

create table public.pos_settings (
  event_id uuid primary key references public.events(id) on delete cascade,
  prices_confirmed_at timestamptz,
  prices_confirmed_by uuid references public.profiles(id) on delete set null
);

create table public.pos_tiers (
  event_id uuid not null references public.events(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{1,20}$'),
  label text not null check (char_length(label) between 1 and 40),
  from_time time not null,
  primary key (event_id, key)
);

create table public.pos_items (
  event_id uuid not null,
  tier_key text not null,
  key text not null check (key ~ '^[a-z0-9_]{1,20}$'),
  label text not null check (char_length(label) between 1 and 40),
  age_label text not null default '' check (char_length(age_label) <= 40),
  cents integer not null check (cents between 0 and 100000),
  sort integer not null default 0,
  primary key (event_id, tier_key, key),
  foreign key (event_id, tier_key) references public.pos_tiers(event_id, key) on delete cascade
);

create table public.pos_counters (
  event_id uuid not null references public.events(id) on delete cascade,
  rehearsal boolean not null,
  last_number integer not null default 0,
  primary key (event_id, rehearsal)
);

create table public.pos_sales (
  event_id uuid not null references public.events(id) on delete cascade,
  rehearsal boolean not null,
  number integer not null check (number >= 1),
  request_id uuid not null,
  cashier uuid references public.profiles(id) on delete set null,
  tier_key text not null,
  tier_label text not null,
  method text not null check (method in ('bar', 'karte')),
  total_cents integer not null check (total_cents >= 0),
  persons integer not null check (persons >= 1),
  created_at timestamptz not null default clock_timestamp(),
  voided_at timestamptz,
  voided_by uuid references public.profiles(id) on delete set null,
  void_reason text,
  primary key (event_id, rehearsal, number),
  unique (event_id, rehearsal, request_id),
  check ((voided_at is null) = (void_reason is null) and (voided_at is null) = (voided_by is null) ),
  check (void_reason is null or char_length(void_reason) between 3 and 200)
);

create table public.pos_sale_lines (
  event_id uuid not null,
  rehearsal boolean not null,
  number integer not null,
  item_key text not null,
  label text not null,
  age_label text not null,
  unit_cents integer not null,
  qty integer not null check (qty between 1 and 50),
  primary key (event_id, rehearsal, number, item_key),
  foreign key (event_id, rehearsal, number) references public.pos_sales(event_id, rehearsal, number) on delete cascade
);

alter table public.pos_settings enable row level security;
alter table public.pos_tiers enable row level security;
alter table public.pos_items enable row level security;
alter table public.pos_counters enable row level security;
alter table public.pos_sales enable row level security;
alter table public.pos_sale_lines enable row level security;
revoke all on public.pos_settings, public.pos_tiers, public.pos_items, public.pos_counters, public.pos_sales, public.pos_sale_lines
  from public, anon, authenticated;

-- Gebuchte Sätze sind unveränderlich: kein Löschen, nur das Storno-Feld darf einmal gesetzt werden.
create function public.pos_sales_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() = 1 then raise exception 'pos_sales_immutable'; end if;
  if tg_op = 'UPDATE' then
    if old.voided_at is not null
       or (to_jsonb(new) - 'voided_at' - 'voided_by' - 'void_reason') is distinct from (to_jsonb(old) - 'voided_at' - 'voided_by' - 'void_reason') then
      raise exception 'pos_sales_immutable';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;
create trigger pos_sales_guard before update or delete on public.pos_sales for each row execute function public.pos_sales_guard();

-- Ausgewählte Preisstufe zur Berliner Uhrzeit (im Probebetrieb darf die Uhrzeit zum Üben vorgegeben werden).
create function public.pos_active_tier(p_event uuid, p_rehearsal boolean, p_at time)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select key from public.pos_tiers where event_id = p_event
       and from_time <= (case when p_rehearsal and p_at is not null then p_at else (clock_timestamp() at time zone 'Europe/Berlin')::time end)
     order by from_time desc limit 1),
    (select key from public.pos_tiers where event_id = p_event order by from_time limit 1));
$$;

create function public.pos_state(p_event uuid, p_rehearsal boolean, p_at time default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tier text;
  v_label text;
  v_from time;
  v_next jsonb;
  v_now time;
  v_last integer;
  v_confirmed timestamptz;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.events where id = p_event and published) then return null; end if;
  v_now := case when p_rehearsal and p_at is not null then p_at else (clock_timestamp() at time zone 'Europe/Berlin')::time end;
  v_tier := public.pos_active_tier(p_event, p_rehearsal, p_at);
  select label, from_time into v_label, v_from from public.pos_tiers where event_id = p_event and key = v_tier;
  select jsonb_build_object('label', label, 'from', to_char(from_time, 'HH24:MI')) into v_next
    from public.pos_tiers where event_id = p_event and from_time > v_now order by from_time limit 1;
  select coalesce((select last_number from public.pos_counters where event_id = p_event and rehearsal = p_rehearsal), 0) into v_last;
  select prices_confirmed_at into v_confirmed from public.pos_settings where event_id = p_event;
  return jsonb_build_object(
    'serverNow', clock_timestamp(),
    'berlinTime', to_char(v_now, 'HH24:MI'),
    'rehearsal', p_rehearsal,
    'isAdmin', public.is_admin(),
    'pricesConfirmed', v_confirmed is not null,
    'open', p_rehearsal or (v_confirmed is not null and exists (
      select 1 from public.events where id = p_event and clock_timestamp() between starts_at - interval '4 hours' and ends_at + interval '4 hours')),
    'tier', case when v_tier is null then null else jsonb_build_object('key', v_tier, 'label', v_label, 'from', to_char(v_from, 'HH24:MI')) end,
    'nextTier', v_next,
    'items', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'label', label, 'age', age_label, 'cents', cents) order by sort, key)
      from public.pos_items where event_id = p_event and tier_key = v_tier), '[]'::jsonb),
    'next', v_last + 1,
    'recent', coalesce((select jsonb_agg(r order by (r->>'number')::int desc) from (
      select jsonb_build_object('number', s.number, 'totalCents', s.total_cents, 'persons', s.persons, 'method', s.method,
        'tier', s.tier_label, 'voided', s.voided_at is not null, 'at', s.created_at,
        'cashier', (select nickname from public.profiles where id = s.cashier),
        'lines', (select jsonb_agg(jsonb_build_object('label', l.label, 'age', l.age_label, 'qty', l.qty, 'unitCents', l.unit_cents) order by l.item_key)
                  from public.pos_sale_lines l where l.event_id = s.event_id and l.rehearsal = s.rehearsal and l.number = s.number)) as r
      from public.pos_sales s where s.event_id = p_event and s.rehearsal = p_rehearsal order by s.number desc limit 8) x), '[]'::jsonb)
  );
end;
$$;

-- Buchen: Die Nummer kommt vom Bildschirm und muss genau die nächste freie sein (veraltete Bildschirme und Doppeltipp
-- werden abgewiesen). Der Preis wird hier aus der Preisliste berechnet, nie vom Gerät übernommen.
create function public.pos_sell(p_event uuid, p_rehearsal boolean, p_request uuid, p_number integer, p_lines jsonb, p_method text, p_at time default null, p_tier text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tier text;
  v_label text;
  v_last integer;
  v_total integer;
  v_persons integer;
  v_count integer;
  v_ok boolean;
  v_sum integer;
  v_existing public.pos_sales%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_request is null or p_number is null or p_method not in ('bar', 'karte')
     or p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 10 then
    return jsonb_build_object('error', 'invalid');
  end if;
  if not exists (select 1 from public.events where id = p_event and published
      and (p_rehearsal or clock_timestamp() between starts_at - interval '4 hours' and ends_at + interval '4 hours')) then
    return jsonb_build_object('error', 'inactive');
  end if;
  if not p_rehearsal and not exists (select 1 from public.pos_settings where event_id = p_event and prices_confirmed_at is not null) then
    return jsonb_build_object('error', 'prices_unconfirmed');
  end if;

  insert into public.pos_counters (event_id, rehearsal) values (p_event, p_rehearsal) on conflict do nothing;
  select last_number into v_last from public.pos_counters where event_id = p_event and rehearsal = p_rehearsal for update;

  -- Wiederholung nach verlorener Antwort: dieselbe Buchung zurückgeben.
  select * into v_existing from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal and request_id = p_request;
  if found then return jsonb_build_object('sale', jsonb_build_object('number', v_existing.number, 'totalCents', v_existing.total_cents), 'replay', true, 'next', v_last + 1); end if;

  if p_number <> v_last + 1 then return jsonb_build_object('error', 'stale', 'next', v_last + 1); end if;

  v_tier := public.pos_active_tier(p_event, p_rehearsal, p_at);
  if v_tier is null then return jsonb_build_object('error', 'no_prices'); end if;
  -- Die Stufe, die das Gerät angezeigt hat, muss noch gelten (sonst zeigte der Bildschirm einen anderen Preis).
  if p_tier is not null and p_tier <> v_tier then return jsonb_build_object('error', 'tier_changed'); end if;
  select label into v_label from public.pos_tiers where event_id = p_event and key = v_tier;

  begin
    select count(*), count(distinct x.key), coalesce(bool_and(x.key is not null and x.qty between 1 and 50), false)
      into v_count, v_persons, v_ok from jsonb_to_recordset(p_lines) as x(key text, qty integer);
  exception when others then
    return jsonb_build_object('error', 'invalid');
  end;
  if not v_ok or v_count <> v_persons then return jsonb_build_object('error', 'invalid'); end if;
  select count(*), sum(i.cents * x.qty), sum(x.qty) into v_persons, v_total, v_sum
    from jsonb_to_recordset(p_lines) as x(key text, qty integer)
    join public.pos_items i on i.event_id = p_event and i.tier_key = v_tier and i.key = x.key;
  if v_persons <> v_count then return jsonb_build_object('error', 'invalid_item'); end if;
  v_persons := v_sum;

  insert into public.pos_sales (event_id, rehearsal, number, request_id, cashier, tier_key, tier_label, method, total_cents, persons)
    values (p_event, p_rehearsal, p_number, p_request, auth.uid(), v_tier, v_label, p_method, v_total, v_persons);
  insert into public.pos_sale_lines (event_id, rehearsal, number, item_key, label, age_label, unit_cents, qty)
    select p_event, p_rehearsal, p_number, i.key, i.label, i.age_label, i.cents, x.qty
    from jsonb_to_recordset(p_lines) as x(key text, qty integer)
    join public.pos_items i on i.event_id = p_event and i.tier_key = v_tier and i.key = x.key;
  update public.pos_counters set last_number = p_number where event_id = p_event and rehearsal = p_rehearsal;

  return jsonb_build_object('sale', jsonb_build_object('number', p_number, 'totalCents', v_total, 'persons', v_persons), 'next', p_number + 1);
end;
$$;

-- Korrektur: nur Admins. Die Nummer bleibt belegt und sichtbar; eine neue Buchung bekommt die nächste Nummer.
create function public.pos_void(p_event uuid, p_rehearsal boolean, p_number integer, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 3 and 200 then return jsonb_build_object('error', 'reason'); end if;
  update public.pos_sales set voided_at = clock_timestamp(), voided_by = auth.uid(), void_reason = btrim(p_reason)
    where event_id = p_event and rehearsal = p_rehearsal and number = p_number and voided_at is null;
  if not found then
    return jsonb_build_object('error', case when exists (select 1 from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal and number = p_number)
      then 'already_voided' else 'not_found' end);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Preise lesen (Team) und setzen (Admin). Beim Setzen entfällt die Bestätigung; erst „Preise geprüft“ öffnet die Kasse.
create function public.pos_prices(p_event uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'confirmedAt', (select prices_confirmed_at from public.pos_settings where event_id = p_event),
    'tiers', coalesce((select jsonb_agg(jsonb_build_object('key', t.key, 'label', t.label, 'from', to_char(t.from_time, 'HH24:MI'),
        'items', coalesce((select jsonb_agg(jsonb_build_object('key', i.key, 'label', i.label, 'age', i.age_label, 'cents', i.cents) order by i.sort, i.key)
          from public.pos_items i where i.event_id = t.event_id and i.tier_key = t.key), '[]'::jsonb)) order by t.from_time)
      from public.pos_tiers t where t.event_id = p_event), '[]'::jsonb));
end;
$$;

create function public.pos_set_prices(p_event uuid, p_tiers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t jsonb;
  i jsonb;
  n integer := 0;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_tiers is null or jsonb_typeof(p_tiers) <> 'array' or jsonb_array_length(p_tiers) not between 1 and 6
     or not exists (select 1 from public.events where id = p_event) then return jsonb_build_object('error', 'invalid'); end if;
  begin
    delete from public.pos_tiers where event_id = p_event;
    for t in select * from jsonb_array_elements(p_tiers) loop
      insert into public.pos_tiers (event_id, key, label, from_time) values (p_event, t->>'key', t->>'label', (t->>'from')::time);
      if jsonb_typeof(t->'items') <> 'array' or jsonb_array_length(t->'items') not between 1 and 10 then raise exception 'invalid'; end if;
      n := 0;
      for i in select * from jsonb_array_elements(t->'items') loop
        n := n + 1;
        insert into public.pos_items (event_id, tier_key, key, label, age_label, cents, sort)
          values (p_event, t->>'key', i->>'key', i->>'label', coalesce(i->>'age', ''), (i->>'cents')::integer, n);
      end loop;
    end loop;
  exception when others then
    return jsonb_build_object('error', 'invalid');
  end;
  insert into public.pos_settings (event_id) values (p_event)
    on conflict (event_id) do update set prices_confirmed_at = null, prices_confirmed_by = null;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.pos_confirm_prices(p_event uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.pos_items where event_id = p_event) then return jsonb_build_object('error', 'no_prices'); end if;
  insert into public.pos_settings (event_id, prices_confirmed_at, prices_confirmed_by) values (p_event, clock_timestamp(), auth.uid())
    on conflict (event_id) do update set prices_confirmed_at = clock_timestamp(), prices_confirmed_by = auth.uid();
  return jsonb_build_object('ok', true);
end;
$$;

-- Tagesabschluss für Admins: Zahlen nach Zahlart, Stufe, Kassenkraft, Stornos und der Abgleich mit der Einlass-Tageskasse.
create function public.pos_report(p_event uuid, p_rehearsal boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'sales', (select count(*) from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal and voided_at is null),
    'persons', (select coalesce(sum(persons), 0) from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal and voided_at is null),
    'totalCents', (select coalesce(sum(total_cents), 0) from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal and voided_at is null),
    'lastNumber', coalesce((select last_number from public.pos_counters where event_id = p_event and rehearsal = p_rehearsal), 0),
    'numbersMissing', coalesce((select last_number from public.pos_counters where event_id = p_event and rehearsal = p_rehearsal), 0)
      - (select count(*) from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal),
    'byMethod', coalesce((select jsonb_agg(jsonb_build_object('method', method, 'sales', n, 'totalCents', c) order by method) from (
      select method, count(*) n, sum(total_cents) c from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal and voided_at is null group by method) x), '[]'::jsonb),
    'byTier', coalesce((select jsonb_agg(jsonb_build_object('tier', tier_label, 'sales', n, 'totalCents', c) order by tier_label) from (
      select tier_label, count(*) n, sum(total_cents) c from public.pos_sales where event_id = p_event and rehearsal = p_rehearsal and voided_at is null group by tier_label) x), '[]'::jsonb),
    'byItem', coalesce((select jsonb_agg(jsonb_build_object('label', label, 'age', age_label, 'unitCents', unit_cents, 'qty', q) order by label, unit_cents) from (
      select l.label, l.age_label, l.unit_cents, sum(l.qty) q from public.pos_sale_lines l
        join public.pos_sales s on (s.event_id, s.rehearsal, s.number) = (l.event_id, l.rehearsal, l.number)
        where l.event_id = p_event and l.rehearsal = p_rehearsal and s.voided_at is null group by l.label, l.age_label, l.unit_cents) x), '[]'::jsonb),
    'byCashier', coalesce((select jsonb_agg(jsonb_build_object('cashier', nick, 'sales', n, 'totalCents', c) order by nick) from (
      select coalesce(p.nickname, '?') nick, count(*) n, sum(s.total_cents) c from public.pos_sales s left join public.profiles p on p.id = s.cashier
        where s.event_id = p_event and s.rehearsal = p_rehearsal and s.voided_at is null group by 1) x), '[]'::jsonb),
    'voided', coalesce((select jsonb_agg(jsonb_build_object('number', s.number, 'totalCents', s.total_cents, 'reason', s.void_reason, 'at', s.voided_at,
        'by', (select nickname from public.profiles where id = s.voided_by), 'cashier', (select nickname from public.profiles where id = s.cashier)) order by s.number)
      from public.pos_sales s where s.event_id = p_event and s.rehearsal = p_rehearsal and s.voided_at is not null), '[]'::jsonb),
    -- Dots Einlass-Tageskasse: ausgegebene und als „Ticket verkauft“ abgehakte Nummern zum Vergleich mit den Kassenbuchungen.
    'deskQueue', (select jsonb_build_object('issued', issued, 'admitted', admitted, 'missed', missed)
      from public.entry_queues where event_id = p_event and rehearsal = p_rehearsal and desk)
  );
end;
$$;

revoke all on function public.pos_sales_guard(), public.pos_active_tier(uuid, boolean, time),
  public.pos_state(uuid, boolean, time), public.pos_sell(uuid, boolean, uuid, integer, jsonb, text, time, text),
  public.pos_void(uuid, boolean, integer, text), public.pos_prices(uuid), public.pos_set_prices(uuid, jsonb),
  public.pos_confirm_prices(uuid), public.pos_report(uuid, boolean) from public, anon, authenticated;
grant execute on function public.pos_state(uuid, boolean, time), public.pos_sell(uuid, boolean, uuid, integer, jsonb, text, time, text),
  public.pos_void(uuid, boolean, integer, text), public.pos_prices(uuid), public.pos_set_prices(uuid, jsonb),
  public.pos_confirm_prices(uuid), public.pos_report(uuid, boolean) to authenticated;
