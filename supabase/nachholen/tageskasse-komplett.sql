-- TAGESKASSE NACHHOLEN: eine Datei für alles. Ganz kopieren und einmal im Supabase SQL Editor ausführen.
-- Enthält alle Kassen-Dateien in der richtigen Reihenfolge, wortgleich aus supabase/migrations. Was schon da ist,
-- bleibt da: Verkäufe, Nummern und Preise werden nicht verändert. Darf mehrfach ausgeführt werden.
-- Geprüft in tests/db/kasse-nachholen.test.ts.

-- ===== 20261218090000_kasse.sql =====
begin;
-- Kasse für die Tageskasse (Eintritt): Preise je Event, lückenlose Nummern, Bestätigen, Korrektur nur durch Admins.
-- Ersetzt KEINE zugelassene Kasse. Die App zählt, ordnet zu und kontrolliert; Fragen zu Kassensicherungsverordnung
-- und TSE sind vor dem Echtbetrieb mit dem Steuerberater zu klären (docs/KASSE.md).
-- Alle Tabellen sind für Clients gesperrt; Zugriff nur über die Funktionen unten.

create table if not exists public.pos_settings (
  event_id uuid primary key references public.events(id) on delete cascade,
  prices_confirmed_at timestamptz,
  prices_confirmed_by uuid references public.profiles(id) on delete set null
);

create table if not exists public.pos_tiers (
  event_id uuid not null references public.events(id) on delete cascade,
  key text not null check (key ~ '^[a-z0-9_]{1,20}$'),
  label text not null check (char_length(label) between 1 and 40),
  from_time time not null,
  primary key (event_id, key)
);

create table if not exists public.pos_items (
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

create table if not exists public.pos_counters (
  event_id uuid not null references public.events(id) on delete cascade,
  rehearsal boolean not null,
  last_number integer not null default 0,
  primary key (event_id, rehearsal)
);

create table if not exists public.pos_sales (
  event_id uuid not null references public.events(id) on delete restrict,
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

create table if not exists public.pos_sale_lines (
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

-- Auch beim Löschen eines Events darf keine gebuchte Kassenhistorie mitgelöscht werden.
do $$
begin
  if exists(select 1 from pg_constraint where conrelid='public.pos_sales'::regclass
    and conname='pos_sales_event_id_fkey' and confdeltype<>'r') then
    alter table public.pos_sales drop constraint pos_sales_event_id_fkey;
    alter table public.pos_sales add constraint pos_sales_event_id_fkey foreign key(event_id) references public.events(id) on delete restrict;
  end if;
end;
$$;

alter table public.pos_settings enable row level security;
alter table public.pos_tiers enable row level security;
alter table public.pos_items enable row level security;
alter table public.pos_counters enable row level security;
alter table public.pos_sales enable row level security;
alter table public.pos_sale_lines enable row level security;
revoke all on public.pos_settings, public.pos_tiers, public.pos_items, public.pos_counters, public.pos_sales, public.pos_sale_lines
  from public, anon, authenticated;

-- Gebuchte Sätze sind unveränderlich: kein Löschen, nur das Storno-Feld darf einmal gesetzt werden.
create or replace function public.pos_sales_guard() returns trigger language plpgsql as $$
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
drop trigger if exists pos_sales_guard on public.pos_sales;
create trigger pos_sales_guard before update or delete on public.pos_sales for each row execute function public.pos_sales_guard();

alter table public.entry_queues
  add column if not exists cash_managed boolean not null default false,
  add column if not exists cash_number integer;
alter table public.entry_numbers add column if not exists paid_call_at timestamptz;
alter table public.pos_sales add column if not exists queue_number integer;
alter table public.pos_settings add column if not exists control_enabled boolean not null default false;
create unique index if not exists pos_one_sale_per_queue_number on public.pos_sales(event_id,rehearsal,queue_number)
  where queue_number is not null;
create unique index if not exists pos_tiers_event_time_key on public.pos_tiers(event_id,from_time);

-- Ein Helfer für den nächsten Gast. Beide Aufrufer halten vorher die Sperre der Tageskassen-Zeile.
create or replace function public.pos_call_next(p_event uuid,p_rehearsal boolean)
returns integer language plpgsql set search_path = '' as $$
declare n integer;
begin
  select a.number into n from public.entry_numbers a
  where a.event_id=p_event and a.rehearsal=p_rehearsal and a.desk and not a.admitted and a.missed_at_call is null
    and not exists(select 1 from public.pos_sales s where s.event_id=p_event and s.rehearsal=p_rehearsal and s.queue_number=a.number)
  order by a.number limit 1;
  update public.entry_queues set cash_number=n, last_call_from=coalesce(n,0),
    called_through=greatest(called_through,coalesce(n,0)), revision=revision+1
  where event_id=p_event and rehearsal=p_rehearsal and desk and not closed;
  return n;
end;
$$;
revoke all on function public.pos_call_next(uuid,boolean) from public,anon,authenticated;

-- Ausgewählte Preisstufe zur Berliner Uhrzeit (im Probebetrieb darf die Uhrzeit zum Üben vorgegeben werden).
create or replace function public.pos_active_tier(p_event uuid, p_rehearsal boolean, p_at time)
returns text language sql stable security definer set search_path = '' as $$
  select key from public.pos_tiers where event_id = p_event
    and from_time <= (case when p_rehearsal and p_at is not null then p_at else (statement_timestamp() at time zone 'Europe/Berlin')::time end)
  order by from_time desc limit 1
$$;

create or replace function public.pos_state(p_event uuid, p_rehearsal boolean, p_at time default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tier text;
  v_label text;
  v_from time;
  v_next jsonb;
  v_now time;
  v_confirmed timestamptz;
  q public.entry_queues%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.events where id = p_event and published) then return null; end if;
  v_now := case when p_rehearsal and p_at is not null then p_at else (statement_timestamp() at time zone 'Europe/Berlin')::time end;
  v_tier := public.pos_active_tier(p_event, p_rehearsal, p_at);
  select label, from_time into v_label, v_from from public.pos_tiers where event_id = p_event and key = v_tier;
  select jsonb_build_object('label', label, 'from', to_char(from_time, 'HH24:MI')) into v_next
    from public.pos_tiers where event_id = p_event and from_time > v_now order by from_time limit 1;
  select prices_confirmed_at into v_confirmed from public.pos_settings where event_id = p_event;
  select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk;
  return jsonb_build_object(
    'serverNow', clock_timestamp(),
    'berlinTime', to_char(v_now, 'HH24:MI'),
    'rehearsal', p_rehearsal,
    'isAdmin', public.is_admin(),
    'pricesConfirmed', v_confirmed is not null,
    'open', coalesce(q.cash_managed and not q.closed,false) and v_tier is not null and
      (p_rehearsal or (v_confirmed is not null and exists (
        select 1 from public.events e join public.pos_settings z on z.event_id=e.id
        where e.id=p_event and z.control_enabled and statement_timestamp() between e.starts_at and e.ends_at))),
    'deskOpen', coalesce(q.cash_managed and not q.closed,false),
    'issued', coalesce(q.issued,0), 'called', coalesce(q.called_through,0),
    'paid', (select count(*) from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and queue_number is not null and voided_at is null),
    'admitted', coalesce(q.admitted,0),
    'admittedPersons', (select coalesce(sum(s.persons),0) from public.entry_numbers n join public.pos_sales s on
      s.event_id=n.event_id and s.rehearsal=n.rehearsal and s.queue_number=n.number
      where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.admitted),
    'entryOpen', exists(select 1 from public.entry_queues e where e.event_id=p_event and e.rehearsal=p_rehearsal and not e.desk and not e.closed and (e.stop_until is null or e.stop_until<=statement_timestamp())),
    'paidWaiting', coalesce((select jsonb_agg(x order by (x->>'number')::int) from (
      select jsonb_build_object('number',n.number,'persons',s.persons,'called',n.paid_call_at is not null) x
      from public.entry_numbers n join public.pos_sales s on s.event_id=n.event_id and s.rehearsal=n.rehearsal and s.queue_number=n.number
      where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and not n.admitted and s.voided_at is null order by n.number limit 60) y),'[]'::jsonb),
    'tier', case when v_tier is null then null else jsonb_build_object('key', v_tier, 'label', v_label, 'from', to_char(v_from, 'HH24:MI')) end,
    'nextTier', v_next,
    'items', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'label', label, 'age', age_label, 'cents', cents) order by sort, key)
      from public.pos_items where event_id = p_event and tier_key = v_tier), '[]'::jsonb),
    'next', case when not q.closed then q.cash_number end,
    'controlEnabled', coalesce((select control_enabled from public.pos_settings where event_id=p_event),false),
    'recent', coalesce((select jsonb_agg(r order by (r->>'number')::int desc) from (
      select jsonb_build_object('number', s.number, 'queueNumber',s.queue_number, 'admitted',exists(select 1 from public.entry_numbers n where n.event_id=s.event_id and n.rehearsal=s.rehearsal and n.desk and n.number=s.queue_number and n.admitted), 'totalCents', s.total_cents, 'persons', s.persons, 'method', s.method,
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
create or replace function public.pos_sell(p_event uuid, p_rehearsal boolean, p_request uuid, p_number integer, p_lines jsonb, p_method text, p_at time default null, p_tier text default null)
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
  q public.entry_queues%rowtype;
  v_next integer;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_request is null or p_number is null or p_method is null or p_method not in ('bar', 'karte')
     or p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 10 then
    return jsonb_build_object('error', 'invalid');
  end if;
  if not exists (select 1 from public.events where id = p_event and published
      and (p_rehearsal or clock_timestamp() between starts_at - interval '4 hours' and ends_at + interval '4 hours')) then
    return jsonb_build_object('error', 'inactive');
  end if;
  -- Nachfrage und Verkauf teilen eine Sperre; Belegnummer und Wartenummer sind getrennt.
  select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
  select * into v_existing from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and request_id=p_request;
  if found then
    if v_existing.cashier is distinct from auth.uid() or v_existing.queue_number is distinct from p_number then return jsonb_build_object('error','stale'); end if;
    return jsonb_build_object('sale', jsonb_build_object('number',p_number,'receipt',v_existing.number,'persons',v_existing.persons,'totalCents',v_existing.total_cents),'replay',true,'next',q.cash_number);
  end if;
  if not p_rehearsal then
    perform 1 from public.pos_settings where event_id=p_event and prices_confirmed_at is not null for share;
    if not found then return jsonb_build_object('error','prices_unconfirmed'); end if;
    if not exists(select 1 from public.pos_settings where event_id=p_event and control_enabled)
      or not exists(select 1 from public.events where id=p_event and statement_timestamp() between starts_at and ends_at)
    then return jsonb_build_object('error','control_locked'); end if;
  end if;
  if q.cash_managed is distinct from true or q.closed then return jsonb_build_object('error','desk_closed'); end if;
  if q.cash_number is distinct from p_number then return jsonb_build_object('error','stale','next',q.cash_number); end if;
  if exists(select 1 from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and queue_number=p_number) then
    return jsonb_build_object('error','stale');
  end if;
  insert into public.pos_counters (event_id,rehearsal) values (p_event,p_rehearsal) on conflict do nothing;
  select last_number into v_last from public.pos_counters where event_id=p_event and rehearsal=p_rehearsal for update;

  v_tier := public.pos_active_tier(p_event, p_rehearsal, p_at);
  if v_tier is null then return jsonb_build_object('error', 'no_prices'); end if;
  -- Die Stufe, die das Gerät angezeigt hat, muss noch gelten (sonst zeigte der Bildschirm einen anderen Preis).
  if p_tier is distinct from v_tier then return jsonb_build_object('error', 'tier_changed'); end if;
  select label into v_label from public.pos_tiers where event_id = p_event and key = v_tier;

  begin
    select count(*), count(distinct x.key), coalesce(bool_and(x.key is not null and x.qty is not null and x.qty between 1 and 50 and x.cents is not null and x.cents between 0 and 100000), false)
      into v_count, v_persons, v_ok from jsonb_to_recordset(p_lines) as x(key text, qty integer,cents integer);
  exception when others then
    return jsonb_build_object('error', 'invalid');
  end;
  if v_ok is distinct from true or v_count <> v_persons then return jsonb_build_object('error', 'invalid'); end if;
  select count(*), sum(i.cents * x.qty), sum(x.qty) into v_persons, v_total, v_sum
    from jsonb_to_recordset(p_lines) as x(key text, qty integer)
    join public.pos_items i on i.event_id = p_event and i.tier_key = v_tier and i.key = x.key;
  if v_persons <> v_count then return jsonb_build_object('error', 'invalid_item'); end if;
  if exists(select 1 from jsonb_to_recordset(p_lines) as x(key text,cents integer)
      join public.pos_items i on i.event_id=p_event and i.tier_key=v_tier and i.key=x.key
      where i.cents is distinct from x.cents) then return jsonb_build_object('error','price_changed'); end if;
  v_persons := v_sum;

  insert into public.pos_sales (event_id, rehearsal, number, request_id, cashier, tier_key, tier_label, method, total_cents, persons, queue_number)
    values (p_event, p_rehearsal, v_last+1, p_request, auth.uid(), v_tier, v_label, p_method, v_total, v_persons, p_number);
  insert into public.pos_sale_lines (event_id, rehearsal, number, item_key, label, age_label, unit_cents, qty)
    select p_event, p_rehearsal, v_last+1, i.key, i.label, i.age_label, i.cents, x.qty
    from jsonb_to_recordset(p_lines) as x(key text, qty integer)
    join public.pos_items i on i.event_id = p_event and i.tier_key = v_tier and i.key = x.key;
  update public.pos_counters set last_number = v_last+1 where event_id = p_event and rehearsal = p_rehearsal;

  v_next := public.pos_call_next(p_event,p_rehearsal);
  return jsonb_build_object('sale', jsonb_build_object('number',p_number,'receipt',v_last+1,'totalCents',v_total,'persons',v_persons),'next',v_next);
end;
$$;

-- Korrektur: nur Admins. Die Nummer bleibt belegt und sichtbar; eine neue Buchung bekommt die nächste Nummer.
create or replace function public.pos_void(p_event uuid, p_rehearsal boolean, p_number integer, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 3 and 200 then return jsonb_build_object('error', 'reason'); end if;
  perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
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
create or replace function public.pos_prices(p_event uuid)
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

create or replace function public.pos_set_prices(p_event uuid, p_tiers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t jsonb;
  i jsonb;
  n integer := 0;
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_tiers is null or jsonb_typeof(p_tiers) <> 'array' or jsonb_array_length(p_tiers) not between 1 and 6
     or not exists (select 1 from public.events where id = p_event) then return jsonb_build_object('error', 'invalid'); end if;
  insert into public.pos_settings(event_id) values(p_event) on conflict do nothing;
  perform 1 from public.pos_settings where event_id=p_event for update;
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

create or replace function public.pos_confirm_prices(p_event uuid)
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
create or replace function public.pos_report(p_event uuid, p_rehearsal boolean)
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
    'admittedPersons', (select coalesce(sum(s.persons),0) from public.entry_numbers n join public.pos_sales s on
      s.event_id=n.event_id and s.rehearsal=n.rehearsal and s.queue_number=n.number
      where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.admitted),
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

-- Kontrolle betrifft echte, extern bestätigte Zahlungen; kein Zahlungsgerät/TSE wird angesteuert.
create or replace function public.pos_set_control(p_event uuid,p_enable boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_enable is null then return jsonb_build_object('error','invalid'); end if;
  update public.pos_settings set control_enabled=p_enable where event_id=p_event and (not p_enable or prices_confirmed_at is not null);
  if not found then return jsonb_build_object('error','prices_unconfirmed'); end if;
  return jsonb_build_object('ok',true);
end;
$$;

create or replace function public.pos_desk_action(p_event uuid,p_rehearsal boolean,p_action text,p_number integer,p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q public.entry_queues%rowtype;
  n integer;
  door public.entry_queues%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_rehearsal is null or p_action is null or p_action not in ('open','close','issue','next','miss','paid_call','paid_admit') then
    return jsonb_build_object('error','invalid');
  end if;
  if not exists(select 1 from public.events where id=p_event and published and
    (p_rehearsal or statement_timestamp() between starts_at-interval '4 hours' and ends_at+interval '4 hours')) then
    return jsonb_build_object('error','inactive');
  end if;
  if p_action in ('paid_call','paid_admit') then
    -- Lock order: general entry, then sales lane. Admission and a stop cannot cross.
    select * into door from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
    if not found or door.closed or door.stop_until>clock_timestamp() then return jsonb_build_object('error','entry_closed'); end if;
  end if;
  insert into public.entry_queues(event_id,rehearsal,desk,closed,cash_managed)
    values(p_event,p_rehearsal,true,true,true) on conflict do nothing;
  select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
  if not q.cash_managed then
    if p_action not in ('issue','open','close') or q.stop_until>clock_timestamp() then return jsonb_build_object('error','legacy_queue'); end if;
    update public.entry_queues set cash_managed=true,closed=true,cash_number=null,first_batch=0,stop_until=null,last_call_from=0
      where event_id=p_event and rehearsal=p_rehearsal and desk;
    q.closed:=true; q.cash_number:=null;
  end if;
  case p_action
  when 'open' then
    if not p_rehearsal and not exists(select 1 from public.pos_settings where event_id=p_event and control_enabled and prices_confirmed_at is not null) then
      return jsonb_build_object('error','control_locked');
    end if;
    update public.entry_queues set closed=false,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk and closed;
  when 'close' then
    update public.entry_queues set closed=true,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk and not closed;
  when 'issue' then
    if p_request is null then return jsonb_build_object('error','invalid'); end if;
    select number into n from public.entry_numbers where event_id=p_event and rehearsal=p_rehearsal and desk and request_id=p_request;
    if not found then
      n:=q.issued+1;
      insert into public.entry_numbers(event_id,rehearsal,desk,number,request_id) values(p_event,p_rehearsal,true,n,p_request);
      update public.entry_queues set issued=n,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
    end if;
  when 'next' then
    if q.closed then return jsonb_build_object('error','desk_closed'); end if;
    if q.cash_number is not null then return jsonb_build_object('error','current_customer'); end if;
    n:=public.pos_call_next(p_event,p_rehearsal);
  when 'miss' then
    if q.closed or q.cash_number is null or q.cash_number is distinct from p_number then return jsonb_build_object('error','stale'); end if;
    update public.entry_numbers set missed_at_call=q.called_through
      where event_id=p_event and rehearsal=p_rehearsal and desk and number=q.cash_number and not admitted and missed_at_call is null;
    if not found then return jsonb_build_object('error','stale'); end if;
    update public.entry_queues set missed=missed+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
    perform public.pos_call_next(p_event,p_rehearsal);
  when 'paid_call' then
    select a.number into n from public.entry_numbers a join public.pos_sales s on
      s.event_id=a.event_id and s.rehearsal=a.rehearsal and s.queue_number=a.number
      where a.event_id=p_event and a.rehearsal=p_rehearsal and a.desk and not a.admitted and a.paid_call_at is null
        and a.missed_at_call is null and s.voided_at is null order by a.number limit 1;
    if not found then return jsonb_build_object('error','not_paid'); end if;
    if n is distinct from p_number then return jsonb_build_object('error','stale'); end if;
    update public.entry_numbers set paid_call_at=clock_timestamp()
      where event_id=p_event and rehearsal=p_rehearsal and desk and number=n;
  when 'paid_admit' then
    update public.entry_numbers a set admitted=true
      where a.event_id=p_event and a.rehearsal=p_rehearsal and a.desk and a.number=p_number and not a.admitted
        and a.missed_at_call is null and a.paid_call_at is not null and exists(
          select 1 from public.pos_sales s where s.event_id=a.event_id and s.rehearsal=a.rehearsal and s.queue_number=a.number and s.voided_at is null);
    if not found then return jsonb_build_object('error','not_paid'); end if;
    update public.entry_queues set admitted=admitted+1,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
  end case;
  return jsonb_build_object('ok',true,'number',n);
end;
$$;

-- Die alte, manuelle Tageskassen-Bestätigung darf eine gekoppelte Schlange nicht verändern.
-- Der Funktionsname bleibt für alte App-Seiten bestehen, ohne der Kassen-API Rechte zu geben.
do $$
begin
  if to_regprocedure('public.entry_command_uncoupled(uuid,boolean,text,integer,integer,uuid,integer,boolean)') is null then
    alter function public.entry_command_v3(uuid,boolean,text,integer,integer,uuid,integer,boolean) rename to entry_command_uncoupled;
  end if;
end;
$$;
revoke all on function public.entry_command_uncoupled(uuid,boolean,text,integer,integer,uuid,integer,boolean) from public,anon,authenticated;
create or replace function public.entry_command_v3(p_event uuid,p_rehearsal boolean,p_action text,p_value integer,p_revision integer,p_request uuid,p_first_batch integer,p_desk boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare managed boolean;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_desk then
    if p_action in ('stop','open','close') and exists(select 1 from public.events where id=p_event and published and
      (p_rehearsal or statement_timestamp() between starts_at-interval '4 hours' and ends_at+interval '4 hours')) then
      insert into public.entry_queues(event_id,rehearsal,desk,revision) values(p_event,p_rehearsal,true,0) on conflict do nothing;
    end if;
    select cash_managed into managed from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
    if not found then return jsonb_build_object('error','inactive'); end if;
    if managed then return jsonb_build_object('error','use_cash_control'); end if;
  end if;
  return public.entry_command_uncoupled(p_event,p_rehearsal,p_action,p_value,p_revision,p_request,p_first_batch,p_desk);
end;
$$;
-- Refresh references in compatibility wrappers after the function was renamed.
create or replace function public.entry_command(p_event uuid,p_rehearsal boolean,p_action text,p_value integer,p_revision integer,p_request uuid)
returns jsonb language sql security definer set search_path = '' as $$
  select public.entry_command_v3(p_event,p_rehearsal,p_action,p_value,p_revision,p_request,0,false)
$$;
create or replace function public.entry_command_v2(p_event uuid,p_rehearsal boolean,p_action text,p_value integer,p_revision integer,p_request uuid,p_first_batch integer)
returns jsonb language sql security definer set search_path = '' as $$
  select public.entry_command_v3(p_event,p_rehearsal,p_action,p_value,p_revision,p_request,p_first_batch,false)
$$;
revoke all on function public.entry_command_v3(uuid,boolean,text,integer,integer,uuid,integer,boolean),public.pos_desk_action(uuid,boolean,text,integer,uuid),public.pos_set_control(uuid,boolean) from public,anon,authenticated;
grant execute on function public.entry_command_v3(uuid,boolean,text,integer,integer,uuid,integer,boolean),public.pos_desk_action(uuid,boolean,text,integer,uuid),public.pos_set_control(uuid,boolean) to authenticated;
-- Öffentliche Anzeige: keine Beträge oder Mitarbeitenden, nur die aktuelle Schalternummer
-- und am Haupteinlass die aufgerufenen, noch nicht eingelassenen Tageskassen-Gruppen.
do $$
begin
  if to_regprocedure('public.entry_status_uncoupled(uuid,boolean,boolean,boolean)') is null then
    alter function public.entry_status_v3(uuid,boolean,boolean,boolean) rename to entry_status_uncoupled;
  end if;
end;
$$;
revoke all on function public.entry_status_uncoupled(uuid,boolean,boolean,boolean) from public,anon,authenticated;
create or replace function public.entry_status_v3(p_event uuid,p_rehearsal boolean,p_team boolean,p_desk boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare base jsonb; q public.entry_queues%rowtype;
begin
  base:=public.entry_status_uncoupled(p_event,p_rehearsal,p_team,p_desk);
  if base is null then return null; end if;
  if p_desk then
    select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk;
    if q.cash_managed then return base||jsonb_build_object('cashManaged',true,'cashCurrent',case when not q.closed then q.cash_number end); end if;
  else
    return base||jsonb_build_object('paidCalling',coalesce((
      select jsonb_agg(number order by number) from (
        select n.number from public.entry_numbers n join public.pos_sales s on
         s.event_id=n.event_id and s.rehearsal=n.rehearsal and s.queue_number=n.number
        where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.paid_call_at is not null
          and not n.admitted and s.voided_at is null order by n.number limit 20
      ) y
    ),'[]'::jsonb));
  end if;
  return base;
end;
$$;
create or replace function public.entry_status(p_event uuid,p_rehearsal boolean default false,p_team boolean default false)
returns jsonb language sql security definer set search_path = '' as $$
  select public.entry_status_v3(p_event,p_rehearsal,p_team,false)
$$;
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
      and (not q.cash_managed or n.number=q.cash_number)
  )
$$;
revoke all on function public.entry_status_v3(uuid,boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.entry_status_v3(uuid,boolean,boolean,boolean) to anon,authenticated;
notify pgrst,'reload schema';
commit;

-- ===== 20261218100000_kasse_aufrufe.sql =====
-- Nach 20261218090000_kasse.sql. Keine Verkäufe, Preise oder bestehenden Aufrufe ändern.
begin;
set local lock_timeout = '5s';

-- Die Rechte der bestehenden Dienste bleiben beim Ersetzen der Funktionen erhalten.
do $$
begin
  if to_regprocedure('public.pos_desk_action(uuid,boolean,text,integer,uuid)') is null
     or to_regprocedure('public.pos_state(uuid,boolean,time)') is null
     or to_regprocedure('public.entry_status_v3(uuid,boolean,boolean,boolean)') is null
     or to_regprocedure('public.entry_status_uncoupled(uuid,boolean,boolean,boolean)') is null then
    raise exception 'Zuerst die Einlass-Reparatur und anschließend 20261218090000_kasse.sql prüfen.';
  end if;
end;
$$;

alter table public.entry_numbers add column if not exists paid_deferred_at timestamptz;

-- Gemeinsame Definition für die Anzeige, das Team und die Prüfung unter Sperre.
create or replace function public.pos_paid_groups(p_event uuid, p_rehearsal boolean)
returns table (number integer, persons integer, called boolean, deferred boolean)
language sql stable set search_path = '' as $$
  select n.number, s.persons, n.paid_call_at is not null, n.paid_deferred_at is not null
  from public.entry_numbers n join public.pos_sales s on
    s.event_id=n.event_id and s.rehearsal=n.rehearsal and s.queue_number=n.number
  where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and not n.admitted
    and n.missed_at_call is null and s.voided_at is null
$$;

-- Das ist die Anzeigegrenze, keine Aussage über die Hallenbelegung.
create or replace function public.pos_call_limit()
returns integer language sql immutable set search_path = '' as $$ select 20 $$;
revoke all on function public.pos_paid_groups(uuid,boolean), public.pos_call_limit() from public, anon, authenticated;

create or replace function public.pos_state(p_event uuid, p_rehearsal boolean, p_at time default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tier text;
  v_label text;
  v_from time;
  v_next jsonb;
  v_now time;
  v_confirmed timestamptz;
  q public.entry_queues%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.events where id = p_event and published) then return null; end if;
  v_now := case when p_rehearsal and p_at is not null then p_at else (statement_timestamp() at time zone 'Europe/Berlin')::time end;
  v_tier := public.pos_active_tier(p_event, p_rehearsal, p_at);
  select label, from_time into v_label, v_from from public.pos_tiers where event_id = p_event and key = v_tier;
  select jsonb_build_object('label', label, 'from', to_char(from_time, 'HH24:MI')) into v_next
    from public.pos_tiers where event_id = p_event and from_time > v_now order by from_time limit 1;
  select prices_confirmed_at into v_confirmed from public.pos_settings where event_id = p_event;
  select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk;
  return jsonb_build_object(
    'serverNow', clock_timestamp(),
    'berlinTime', to_char(v_now, 'HH24:MI'),
    'rehearsal', p_rehearsal,
    'isAdmin', public.is_admin(),
    'pricesConfirmed', v_confirmed is not null,
    'open', coalesce(q.cash_managed and not q.closed,false) and v_tier is not null and
      (p_rehearsal or (v_confirmed is not null and exists (
        select 1 from public.events e join public.pos_settings z on z.event_id=e.id
        where e.id=p_event and z.control_enabled and statement_timestamp() between e.starts_at and e.ends_at))),
    'deskOpen', coalesce(q.cash_managed and not q.closed,false),
    'issued', coalesce(q.issued,0), 'called', coalesce(q.called_through,0),
    'paid', (select count(*) from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and queue_number is not null and voided_at is null),
    'admitted', coalesce(q.admitted,0),
    'admittedPersons', (select coalesce(sum(s.persons),0) from public.entry_numbers n join public.pos_sales s on
      s.event_id=n.event_id and s.rehearsal=n.rehearsal and s.queue_number=n.number
      where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.admitted),
    'entryOpen', exists(select 1 from public.entry_queues e where e.event_id=p_event and e.rehearsal=p_rehearsal and not e.desk and not e.closed and (e.stop_until is null or e.stop_until<=statement_timestamp())),
    'paidCallLimit', public.pos_call_limit(),
    -- Die nächste Gruppe bleibt auch bei vielen bereits aufgerufenen oder später kommenden Gruppen sichtbar.
    'paidWaiting', coalesce((
      with groups_paid as (select * from public.pos_paid_groups(p_event,p_rehearsal)),
      next_group as (select * from groups_paid where not called and not deferred order by number limit 1)
      select jsonb_agg(to_jsonb(g) order by g.deferred, g.called, g.number)
      from (select * from next_group union all select * from groups_paid where called or deferred) g
    ),'[]'::jsonb),
    'tier', case when v_tier is null then null else jsonb_build_object('key', v_tier, 'label', v_label, 'from', to_char(v_from, 'HH24:MI')) end,
    'nextTier', v_next,
    'items', coalesce((select jsonb_agg(jsonb_build_object('key', key, 'label', label, 'age', age_label, 'cents', cents) order by sort, key)
      from public.pos_items where event_id = p_event and tier_key = v_tier), '[]'::jsonb),
    'next', case when not q.closed then q.cash_number end,
    'controlEnabled', coalesce((select control_enabled from public.pos_settings where event_id=p_event),false),
    'recent', coalesce((select jsonb_agg(r order by (r->>'number')::int desc) from (
      select jsonb_build_object('number', s.number, 'queueNumber',s.queue_number, 'admitted',exists(select 1 from public.entry_numbers n where n.event_id=s.event_id and n.rehearsal=s.rehearsal and n.desk and n.number=s.queue_number and n.admitted), 'totalCents', s.total_cents, 'persons', s.persons, 'method', s.method,
        'tier', s.tier_label, 'voided', s.voided_at is not null, 'at', s.created_at,
        'cashier', (select nickname from public.profiles where id = s.cashier),
        'lines', (select jsonb_agg(jsonb_build_object('label', l.label, 'age', l.age_label, 'qty', l.qty, 'unitCents', l.unit_cents) order by l.item_key)
                  from public.pos_sale_lines l where l.event_id = s.event_id and l.rehearsal = s.rehearsal and l.number = s.number)) as r
      from public.pos_sales s where s.event_id = p_event and s.rehearsal = p_rehearsal order by s.number desc limit 8) x), '[]'::jsonb)
  );
end;
$$;

create or replace function public.pos_desk_action(p_event uuid,p_rehearsal boolean,p_action text,p_number integer,p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  q public.entry_queues%rowtype;
  n integer;
  door public.entry_queues%rowtype;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_rehearsal is null or p_action is null or p_action not in ('open','close','issue','next','miss','paid_call','paid_admit','paid_defer','paid_recall') then
    return jsonb_build_object('error','invalid');
  end if;
  if not exists(select 1 from public.events where id=p_event and published and
    (p_rehearsal or statement_timestamp() between starts_at-interval '4 hours' and ends_at+interval '4 hours')) then
    return jsonb_build_object('error','inactive');
  end if;
  if p_action in ('paid_call','paid_admit','paid_defer','paid_recall') then
    -- Lock order: general entry, then sales lane. Admission and a stop cannot cross.
    select * into door from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
    if not found or door.closed or door.stop_until>clock_timestamp() then return jsonb_build_object('error','entry_closed'); end if;
  end if;
  insert into public.entry_queues(event_id,rehearsal,desk,closed,cash_managed)
    values(p_event,p_rehearsal,true,true,true) on conflict do nothing;
  select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
  if not q.cash_managed then
    if p_action not in ('issue','open','close') or q.stop_until>clock_timestamp() then return jsonb_build_object('error','legacy_queue'); end if;
    update public.entry_queues set cash_managed=true,closed=true,cash_number=null,first_batch=0,stop_until=null,last_call_from=0
      where event_id=p_event and rehearsal=p_rehearsal and desk;
    q.closed:=true; q.cash_number:=null;
  end if;
  case p_action
  when 'open' then
    if not p_rehearsal and not exists(select 1 from public.pos_settings where event_id=p_event and control_enabled and prices_confirmed_at is not null) then
      return jsonb_build_object('error','control_locked');
    end if;
    update public.entry_queues set closed=false,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk and closed;
  when 'close' then
    update public.entry_queues set closed=true,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk and not closed;
  when 'issue' then
    if p_request is null then return jsonb_build_object('error','invalid'); end if;
    select number into n from public.entry_numbers where event_id=p_event and rehearsal=p_rehearsal and desk and request_id=p_request;
    if not found then
      n:=q.issued+1;
      insert into public.entry_numbers(event_id,rehearsal,desk,number,request_id) values(p_event,p_rehearsal,true,n,p_request);
      update public.entry_queues set issued=n,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
    end if;
  when 'next' then
    if q.closed then return jsonb_build_object('error','desk_closed'); end if;
    if q.cash_number is not null then return jsonb_build_object('error','current_customer'); end if;
    n:=public.pos_call_next(p_event,p_rehearsal);
  when 'miss' then
    if q.closed or q.cash_number is null or q.cash_number is distinct from p_number then return jsonb_build_object('error','stale'); end if;
    update public.entry_numbers set missed_at_call=q.called_through
      where event_id=p_event and rehearsal=p_rehearsal and desk and number=q.cash_number and not admitted and missed_at_call is null;
    if not found then return jsonb_build_object('error','stale'); end if;
    update public.entry_queues set missed=missed+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
    perform public.pos_call_next(p_event,p_rehearsal);
  when 'paid_call', 'paid_recall' then
    -- Tür und Tageskasse sind bereits gesperrt. Kein zweiter Aufruf darf den letzten Platz belegen.
    if p_action='paid_recall' then
      select g.number into n from public.pos_paid_groups(p_event,p_rehearsal) g
        where g.number=p_number and g.deferred and not g.called;
    else
      select g.number into n from public.pos_paid_groups(p_event,p_rehearsal) g
        where not g.called and not g.deferred order by g.number limit 1;
    end if;
    if n is null then return jsonb_build_object('error','not_paid'); end if;
    if n is distinct from p_number then return jsonb_build_object('error','stale'); end if;
    if (select count(*) from public.pos_paid_groups(p_event,p_rehearsal) g where g.called)
         >= public.pos_call_limit() then
      return jsonb_build_object('error','display_full');
    end if;
    update public.entry_numbers set paid_call_at=clock_timestamp(),paid_deferred_at=null
      where event_id=p_event and rehearsal=p_rehearsal and desk and number=n;
  when 'paid_defer' then
    -- Wartestatus und Zahlung bleiben getrennt. Nur die aktive Nummer verschwindet vom Monitor.
    select g.number into n from public.pos_paid_groups(p_event,p_rehearsal) g
      where g.number=p_number and g.called and not g.deferred;
    if not found then return jsonb_build_object('error','stale'); end if;
    update public.entry_numbers set paid_call_at=null,paid_deferred_at=clock_timestamp()
      where event_id=p_event and rehearsal=p_rehearsal and desk and number=n;
  when 'paid_admit' then
    update public.entry_numbers a set admitted=true
      where a.event_id=p_event and a.rehearsal=p_rehearsal and a.desk and a.number=p_number and not a.admitted
        and a.missed_at_call is null and a.paid_call_at is not null and a.paid_deferred_at is null and exists(
          select 1 from public.pos_sales s where s.event_id=a.event_id and s.rehearsal=a.rehearsal and s.queue_number=a.number and s.voided_at is null);
    if not found then return jsonb_build_object('error','not_paid'); end if;
    update public.entry_queues set admitted=admitted+1,revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
  end case;
  return jsonb_build_object('ok',true,'number',n);
end;
$$;

create or replace function public.entry_status_v3(p_event uuid,p_rehearsal boolean,p_team boolean,p_desk boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare base jsonb; q public.entry_queues%rowtype;
begin
  base:=public.entry_status_uncoupled(p_event,p_rehearsal,p_team,p_desk);
  if base is null then return null; end if;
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

commit;

-- ===== 20261218110000_kasse_einlassbloecke.sql =====
-- Nach 20261218100000_kasse_aufrufe.sql. Alte Zahlungen und Nummern bleiben erhalten.
begin;
set local lock_timeout = '5s';
alter table public.entry_numbers add column if not exists paid_block integer;
create or replace function public.pos_entry_blocks(p_event uuid,p_rehearsal boolean)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_current integer; v_call_at timestamptz;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  select max(n.paid_block) into v_current from public.entry_numbers n where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk;
  select max(n.paid_call_at) into v_call_at from public.entry_numbers n
    where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and coalesce(n.paid_block,0)=coalesce(v_current,0);
  return jsonb_build_object('serverNow',statement_timestamp(),'current',v_current, 'nextAfter',v_call_at+interval '5 minutes',
    'waiting',(select count(*) from public.pos_paid_groups(p_event,p_rehearsal) g where not g.called and not g.deferred),
    'open',coalesce((select jsonb_agg(jsonb_build_object('number',g.number,'persons',g.persons,'block',coalesce(n.paid_block,0),'called',g.called) order by n.paid_block desc nulls last,g.number)
      from public.pos_paid_groups(p_event,p_rehearsal) g join public.entry_numbers n
        on n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.number=g.number
      where g.called or g.deferred),'[]'::jsonb));
end;
$$;

create or replace function public.pos_entry_block_action(p_event uuid,p_rehearsal boolean,p_action text,p_value integer,p_expected integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare door public.entry_queues%rowtype; cur integer; target integer; v_call_at timestamptz; active_count integer; selected integer[];
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_value is null or p_value<1 or p_action is null or p_action not in ('call','admit') then return jsonb_build_object('error','invalid'); end if;
  if not exists(select 1 from public.events where id=p_event and published and
    (p_rehearsal or statement_timestamp() between starts_at-interval '4 hours' and ends_at+interval '4 hours')) then
    return jsonb_build_object('error','inactive');
  end if;
  select * into door from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
  if not found or door.closed or door.stop_until>clock_timestamp() then return jsonb_build_object('error','entry_closed'); end if;
  perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk and cash_managed for update;
  if not found then return jsonb_build_object('error','not_paid'); end if;
  select coalesce(max(n.paid_block),0) into cur from public.entry_numbers n where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk;
  if cur is distinct from p_expected then return jsonb_build_object('error','stale'); end if;
  select count(*), max(n.paid_call_at) into active_count,v_call_at
    from public.pos_paid_groups(p_event,p_rehearsal) g join public.entry_numbers n
      on n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.number=g.number
    where g.called and coalesce(n.paid_block,0)=cur;
  if p_action='call' then
    if p_value>public.pos_call_limit() then return jsonb_build_object('error','display_full'); end if;
    if active_count>0 and clock_timestamp()<v_call_at+interval '5 minutes' then return jsonb_build_object('error','block_wait'); end if;
    select array_agg(g.number order by g.number) into selected from
      (select number from public.pos_paid_groups(p_event,p_rehearsal) where not called and not deferred order by number limit p_value) g;
    if selected is null then return jsonb_build_object('error','not_paid'); end if;
    -- Vorige offene Aufrufe bleiben als eigener Block für Nachzügler erhalten.
    update public.entry_numbers n set paid_deferred_at=clock_timestamp(),paid_call_at=null,paid_block=coalesce(n.paid_block,0)
      where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.paid_call_at is not null and not n.admitted;
    update public.entry_numbers n set paid_call_at=clock_timestamp(),paid_block=cur+1
      where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.number=any(selected);
    return jsonb_build_object('ok',true,'number',cur+1);
  end if;
  select coalesce(n.paid_block,0) into target from public.pos_paid_groups(p_event,p_rehearsal) g join public.entry_numbers n
    on n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.number=g.number
    where g.number=p_value and (g.called or g.deferred);
  if not found then return jsonb_build_object('error','not_paid'); end if;
  if active_count>0 and (target<cur or exists(select 1 from public.entry_numbers n where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk and n.number=p_value and n.paid_deferred_at is not null)) then return jsonb_build_object('error','block_priority'); end if;
  update public.entry_numbers set admitted=true where event_id=p_event and rehearsal=p_rehearsal and desk and number=p_value;
  update public.entry_queues set admitted=admitted+1, revision=revision+1 where event_id=p_event and rehearsal=p_rehearsal and desk;
  return jsonb_build_object('ok',true,'number',p_value);
end;
$$;
revoke all on function public.pos_entry_blocks(uuid,boolean),public.pos_entry_block_action(uuid,boolean,text,integer,integer) from public, anon;
grant execute on function public.pos_entry_blocks(uuid,boolean),public.pos_entry_block_action(uuid,boolean,text,integer,integer) to authenticated;
commit;

-- ===== 20261218120000_kasse_direktverkauf.sql =====
-- Nach 20261218110000_kasse_einlassbloecke.sql. Keine bestehenden Verkäufe verändern.
begin;
set local lock_timeout='5s';
do $$
begin
  if to_regprocedure('public.pos_entry_block_action(uuid,boolean,text,integer,integer)') is null then
    raise exception 'Zuerst 20261218110000_kasse_einlassbloecke.sql anwenden.';
  end if;
end;
$$;
alter table public.pos_sales add column if not exists ticket_code text;
create unique index if not exists pos_unique_ticket_code on public.pos_sales(event_id,rehearsal,ticket_code)
  where ticket_code is not null;
create table if not exists public.pos_direct_admissions (
  event_id uuid not null, rehearsal boolean not null, number integer not null,
  admitted_at timestamptz not null default clock_timestamp(), team_member uuid references public.profiles(id) on delete set null,
  primary key(event_id,rehearsal,number),
  foreign key(event_id,rehearsal,number) references public.pos_sales(event_id,rehearsal,number) on delete restrict
);
alter table public.pos_direct_admissions enable row level security;
revoke all on public.pos_direct_admissions from public,anon,authenticated;

create or replace function public.pos_cash_waiting(p_event uuid,p_rehearsal boolean)
returns integer language sql stable set search_path = '' as $$
  select count(*)::int from public.entry_numbers n where n.event_id=p_event and n.rehearsal=p_rehearsal and n.desk
    and not n.admitted and n.missed_at_call is null and not exists(
      select 1 from public.pos_sales s where s.event_id=p_event and s.rehearsal=p_rehearsal and s.queue_number=n.number)
$$;
create or replace function public.pos_direct_admitted_persons(p_event uuid,p_rehearsal boolean)
returns integer language sql stable set search_path = '' as $$
  select coalesce(sum(s.persons),0)::int from public.pos_sales s join public.pos_direct_admissions a using(event_id,rehearsal,number)
    where s.event_id=p_event and s.rehearsal=p_rehearsal
$$;
revoke all on function public.pos_cash_waiting(uuid,boolean),public.pos_direct_admitted_persons(uuid,boolean) from public,anon,authenticated;

create or replace function public.pos_sell(p_event uuid, p_rehearsal boolean, p_request uuid, p_number integer, p_lines jsonb, p_method text, p_at time default null, p_tier text default null)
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
  q public.entry_queues%rowtype;
  v_next integer;
  v_created timestamptz;
  v_code text;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_request is null or p_number is null or p_number<0 or p_method is null or p_method not in ('bar', 'karte')
     or p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 10 then
    return jsonb_build_object('error', 'invalid');
  end if;
  if not exists (select 1 from public.events where id = p_event and published
      and (p_rehearsal or clock_timestamp() between starts_at - interval '4 hours' and ends_at + interval '4 hours')) then
    return jsonb_build_object('error', 'inactive');
  end if;
  -- Nachfrage und Verkauf teilen eine Sperre; Belegnummer und Wartenummer sind getrennt.
  select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
  select * into v_existing from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and request_id=p_request;
  if found then
    if v_existing.cashier is distinct from auth.uid() or v_existing.queue_number is distinct from nullif(p_number,0) or (p_number=0 and v_existing.ticket_code is null) then return jsonb_build_object('error','stale'); end if;
    return jsonb_build_object('sale', jsonb_build_object('number',p_number,'receipt',v_existing.number,'persons',v_existing.persons,'totalCents',v_existing.total_cents,'ticketCode',v_existing.ticket_code),'replay',true,'next',q.cash_number);
  end if;
  if not p_rehearsal then
    perform 1 from public.pos_settings where event_id=p_event and prices_confirmed_at is not null for share;
    if not found then return jsonb_build_object('error','prices_unconfirmed'); end if;
    if not exists(select 1 from public.pos_settings where event_id=p_event and control_enabled)
      or not exists(select 1 from public.events where id=p_event and statement_timestamp() between starts_at and ends_at)
    then return jsonb_build_object('error','control_locked'); end if;
  end if;
  if q.cash_managed is distinct from true or q.closed then return jsonb_build_object('error','desk_closed'); end if;
  if p_number=0 then
    -- Dieselbe Sperre wie Nummernausgabe und Kassieren: kein Überholen einer aktiven Warteschlange.
    if q.cash_number is not null or public.pos_cash_waiting(p_event,p_rehearsal)>0 then
      return jsonb_build_object('error','queue_waiting','next',q.cash_number);
    end if;
  elsif q.cash_number is distinct from p_number then return jsonb_build_object('error','stale','next',q.cash_number); end if;
  if exists(select 1 from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and queue_number=p_number) then
    return jsonb_build_object('error','stale');
  end if;
  insert into public.pos_counters (event_id,rehearsal) values (p_event,p_rehearsal) on conflict do nothing;
  select last_number into v_last from public.pos_counters where event_id=p_event and rehearsal=p_rehearsal for update;

  v_tier := public.pos_active_tier(p_event, p_rehearsal, p_at);
  if v_tier is null then return jsonb_build_object('error', 'no_prices'); end if;
  -- Die Stufe, die das Gerät angezeigt hat, muss noch gelten (sonst zeigte der Bildschirm einen anderen Preis).
  if p_tier is distinct from v_tier then return jsonb_build_object('error', 'tier_changed'); end if;
  select label into v_label from public.pos_tiers where event_id = p_event and key = v_tier;

  begin
    select count(*), count(distinct x.key), coalesce(bool_and(x.key is not null and x.qty is not null and x.qty between 1 and 50 and x.cents is not null and x.cents between 0 and 100000), false)
      into v_count, v_persons, v_ok from jsonb_to_recordset(p_lines) as x(key text, qty integer,cents integer);
  exception when others then
    return jsonb_build_object('error', 'invalid');
  end;
  if v_ok is distinct from true or v_count <> v_persons then return jsonb_build_object('error', 'invalid'); end if;
  select count(*), sum(i.cents * x.qty), sum(x.qty) into v_persons, v_total, v_sum
    from jsonb_to_recordset(p_lines) as x(key text, qty integer)
    join public.pos_items i on i.event_id = p_event and i.tier_key = v_tier and i.key = x.key;
  if v_persons <> v_count then return jsonb_build_object('error', 'invalid_item'); end if;
  if exists(select 1 from jsonb_to_recordset(p_lines) as x(key text,cents integer)
      join public.pos_items i on i.event_id=p_event and i.tier_key=v_tier and i.key=x.key
      where i.cents is distinct from x.cents) then return jsonb_build_object('error','price_changed'); end if;
  v_persons := v_sum;

  v_created:=clock_timestamp();
  if p_number=0 then
    v_code:='TK-'||to_char(v_created at time zone 'Europe/Berlin','DDMMYY-HH24MI')||'-'||
      lpad(v_persons::text,greatest(2,length(v_persons::text)),'0')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  end if;
  insert into public.pos_sales (event_id, rehearsal, number, request_id, cashier, tier_key, tier_label, method, total_cents, persons, queue_number, created_at, ticket_code)
    values (p_event, p_rehearsal, v_last+1, p_request, auth.uid(), v_tier, v_label, p_method, v_total, v_persons, nullif(p_number,0), v_created, v_code);
  insert into public.pos_sale_lines (event_id, rehearsal, number, item_key, label, age_label, unit_cents, qty)
    select p_event, p_rehearsal, v_last+1, i.key, i.label, i.age_label, i.cents, x.qty
    from jsonb_to_recordset(p_lines) as x(key text, qty integer)
    join public.pos_items i on i.event_id = p_event and i.tier_key = v_tier and i.key = x.key;
  update public.pos_counters set last_number = v_last+1 where event_id = p_event and rehearsal = p_rehearsal;

  if p_number>0 then v_next := public.pos_call_next(p_event,p_rehearsal); end if;
  return jsonb_build_object('sale', jsonb_build_object('number',p_number,'receipt',v_last+1,'totalCents',v_total,'persons',v_persons,'ticketCode',v_code),'next',v_next);
end;
$$;

-- Anstelle einer zweiten Kasse dieselben Rollen, Preisstufen und Zahlungshistorien verwenden.
do $$
begin
  if to_regprocedure('public.pos_state_before_direct(uuid,boolean,time)') is null then
    alter function public.pos_state(uuid,boolean,time) rename to pos_state_before_direct;
  end if;
  if to_regprocedure('public.pos_report_before_direct(uuid,boolean)') is null then
    alter function public.pos_report(uuid,boolean) rename to pos_report_before_direct;
  end if;
end;
$$;
revoke all on function public.pos_state_before_direct(uuid,boolean,time),public.pos_report_before_direct(uuid,boolean) from public,anon,authenticated;

create or replace function public.pos_state(p_event uuid,p_rehearsal boolean,p_at time default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare b jsonb;
begin
  b:=public.pos_state_before_direct(p_event,p_rehearsal,p_at);
  if b is null then return null; end if;
  return b||jsonb_build_object(
    'directReady',true,'cashWaiting',public.pos_cash_waiting(p_event,p_rehearsal),
    'paid',(select count(*) from public.pos_sales s where s.event_id=p_event and s.rehearsal=p_rehearsal and s.voided_at is null),
    'admittedPersons',coalesce((b->>'admittedPersons')::int,0)+public.pos_direct_admitted_persons(p_event,p_rehearsal),
    'recent',coalesce((select jsonb_agg(r.value||jsonb_build_object('ticketCode',s.ticket_code,
      'admitted',coalesce((r.value->>'admitted')::boolean,false) or a.number is not null) order by r.ordinality)
      from jsonb_array_elements(b->'recent') with ordinality r
      join public.pos_sales s on s.event_id=p_event and s.rehearsal=p_rehearsal and s.number=(r.value->>'number')::int
      left join public.pos_direct_admissions a using(event_id,rehearsal,number)),'[]'::jsonb));
end;
$$;
create or replace function public.pos_report(p_event uuid,p_rehearsal boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare b jsonb;
begin
  b:=public.pos_report_before_direct(p_event,p_rehearsal);
  return b||jsonb_build_object('admittedPersons',coalesce((b->>'admittedPersons')::int,0)+public.pos_direct_admitted_persons(p_event,p_rehearsal));
end;
$$;

-- Das Team prüft den exakten Ticketcode und bestätigt erst am Einlass. Nie über öffentliche Statusseiten.
create or replace function public.pos_direct_ticket(p_event uuid,p_rehearsal boolean,p_code text,p_admit boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.entry_queues%rowtype; s public.pos_sales%rowtype; used boolean;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_rehearsal is null or p_admit is null or p_code is null or upper(btrim(p_code)) !~ '^TK-[0-9]{6}-[0-9]{4}-[0-9]{2,3}-[0-9A-F]{12}$' then
    return jsonb_build_object('error','ticket_invalid');
  end if;
  if not exists(select 1 from public.events where id=p_event and published and
    (p_rehearsal or statement_timestamp() between starts_at-interval '4 hours' and ends_at+interval '4 hours')) then
    return jsonb_build_object('error','inactive');
  end if;
  if p_admit then
    select * into d from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and not desk for update;
    if not found or d.closed or d.stop_until>clock_timestamp() then return jsonb_build_object('error','entry_closed'); end if;
    -- Storno, Einlass und Buchung haben dieselbe Kassen-Sperre.
    perform 1 from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk and cash_managed for update;
    if not found then return jsonb_build_object('error','ticket_invalid'); end if;
  end if;
  select * into s from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and ticket_code=upper(btrim(p_code));
  if not found then return jsonb_build_object('error','ticket_invalid'); end if;
  if s.voided_at is not null then return jsonb_build_object('error','ticket_void'); end if;
  used:=exists(select 1 from public.pos_direct_admissions where event_id=p_event and rehearsal=p_rehearsal and number=s.number);
  if p_admit then
    if used then return jsonb_build_object('error','ticket_used'); end if;
    insert into public.pos_direct_admissions(event_id,rehearsal,number,team_member) values(p_event,p_rehearsal,s.number,auth.uid());
    used:=true;
  end if;
  return jsonb_build_object('ticketCode',s.ticket_code,'persons',s.persons,'admitted',used);
end;
$$;
revoke all on function public.pos_state(uuid,boolean,time),public.pos_report(uuid,boolean),public.pos_direct_ticket(uuid,boolean,text,boolean)
  from public,anon,authenticated;
grant execute on function public.pos_state(uuid,boolean,time),public.pos_report(uuid,boolean),public.pos_direct_ticket(uuid,boolean,text,boolean)
  to authenticated;
commit;

-- ===== 20261219100000_einlass_kapazitaet.sql =====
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

-- ===== 20261224150000_kasse_direkt_und_probe_neustart.sql =====
-- Nach 20261219100000_einlass_kapazitaet.sql.
-- 1. Die Tageskasse verkauft immer auch ohne Wartenummer. Offene Wartenummern sperren den Verkauf nicht mehr.
-- 2. Eine Probe lässt sich neu starten: alles auf 0. Echte Verkäufe bleiben unlöschbar.
-- Bestehende Verkäufe, Nummern und Preise werden durch diese Datei nicht verändert. Mehrfach ausführbar.
begin;
set local lock_timeout='5s';
do $$
begin
  if to_regprocedure('public.pos_direct_ticket(uuid,boolean,text,boolean)') is null
    or to_regprocedure('public.entry_capacity_stop(uuid,boolean,integer,boolean)') is null then
    raise exception 'Zuerst 20261218120000_kasse_direktverkauf.sql und 20261219100000_einlass_kapazitaet.sql anwenden.';
  end if;
end;
$$;

create or replace function public.pos_sell(p_event uuid, p_rehearsal boolean, p_request uuid, p_number integer, p_lines jsonb, p_method text, p_at time default null, p_tier text default null)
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
  q public.entry_queues%rowtype;
  v_next integer;
  v_created timestamptz;
  v_code text;
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_rehearsal is null or p_request is null or p_number is null or p_number<0 or p_method is null or p_method not in ('bar', 'karte')
     or p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) not between 1 and 10 then
    return jsonb_build_object('error', 'invalid');
  end if;
  if not exists (select 1 from public.events where id = p_event and published
      and (p_rehearsal or clock_timestamp() between starts_at - interval '4 hours' and ends_at + interval '4 hours')) then
    return jsonb_build_object('error', 'inactive');
  end if;
  -- Nachfrage und Verkauf teilen eine Sperre; Belegnummer und Wartenummer sind getrennt.
  select * into q from public.entry_queues where event_id=p_event and rehearsal=p_rehearsal and desk for update;
  select * into v_existing from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and request_id=p_request;
  if found then
    if v_existing.cashier is distinct from auth.uid() or v_existing.queue_number is distinct from nullif(p_number,0) or (p_number=0 and v_existing.ticket_code is null) then return jsonb_build_object('error','stale'); end if;
    return jsonb_build_object('sale', jsonb_build_object('number',p_number,'receipt',v_existing.number,'persons',v_existing.persons,'totalCents',v_existing.total_cents,'ticketCode',v_existing.ticket_code),'replay',true,'next',q.cash_number);
  end if;
  if not p_rehearsal then
    perform 1 from public.pos_settings where event_id=p_event and prices_confirmed_at is not null for share;
    if not found then return jsonb_build_object('error','prices_unconfirmed'); end if;
    if not exists(select 1 from public.pos_settings where event_id=p_event and control_enabled)
      or not exists(select 1 from public.events where id=p_event and statement_timestamp() between starts_at and ends_at)
    then return jsonb_build_object('error','control_locked'); end if;
  end if;
  if q.cash_managed is distinct from true or q.closed then return jsonb_build_object('error','desk_closed'); end if;
  -- p_number=0: Verkauf ohne Wartenummer. Geht immer, auch wenn Nummern warten oder jemand gerade aufgerufen ist.
  if p_number>0 and q.cash_number is distinct from p_number then return jsonb_build_object('error','stale','next',q.cash_number); end if;
  if exists(select 1 from public.pos_sales where event_id=p_event and rehearsal=p_rehearsal and queue_number=p_number) then
    return jsonb_build_object('error','stale');
  end if;
  insert into public.pos_counters (event_id,rehearsal) values (p_event,p_rehearsal) on conflict do nothing;
  select last_number into v_last from public.pos_counters where event_id=p_event and rehearsal=p_rehearsal for update;

  v_tier := public.pos_active_tier(p_event, p_rehearsal, p_at);
  if v_tier is null then return jsonb_build_object('error', 'no_prices'); end if;
  -- Die Stufe, die das Gerät angezeigt hat, muss noch gelten (sonst zeigte der Bildschirm einen anderen Preis).
  if p_tier is distinct from v_tier then return jsonb_build_object('error', 'tier_changed'); end if;
  select label into v_label from public.pos_tiers where event_id = p_event and key = v_tier;

  begin
    select count(*), count(distinct x.key), coalesce(bool_and(x.key is not null and x.qty is not null and x.qty between 1 and 50 and x.cents is not null and x.cents between 0 and 100000), false)
      into v_count, v_persons, v_ok from jsonb_to_recordset(p_lines) as x(key text, qty integer,cents integer);
  exception when others then
    return jsonb_build_object('error', 'invalid');
  end;
  if v_ok is distinct from true or v_count <> v_persons then return jsonb_build_object('error', 'invalid'); end if;
  select count(*), sum(i.cents * x.qty), sum(x.qty) into v_persons, v_total, v_sum
    from jsonb_to_recordset(p_lines) as x(key text, qty integer)
    join public.pos_items i on i.event_id = p_event and i.tier_key = v_tier and i.key = x.key;
  if v_persons <> v_count then return jsonb_build_object('error', 'invalid_item'); end if;
  if exists(select 1 from jsonb_to_recordset(p_lines) as x(key text,cents integer)
      join public.pos_items i on i.event_id=p_event and i.tier_key=v_tier and i.key=x.key
      where i.cents is distinct from x.cents) then return jsonb_build_object('error','price_changed'); end if;
  v_persons := v_sum;

  v_created:=clock_timestamp();
  if p_number=0 then
    v_code:='TK-'||to_char(v_created at time zone 'Europe/Berlin','DDMMYY-HH24MI')||'-'||
      lpad(v_persons::text,greatest(2,length(v_persons::text)),'0')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  end if;
  insert into public.pos_sales (event_id, rehearsal, number, request_id, cashier, tier_key, tier_label, method, total_cents, persons, queue_number, created_at, ticket_code)
    values (p_event, p_rehearsal, v_last+1, p_request, auth.uid(), v_tier, v_label, p_method, v_total, v_persons, nullif(p_number,0), v_created, v_code);
  insert into public.pos_sale_lines (event_id, rehearsal, number, item_key, label, age_label, unit_cents, qty)
    select p_event, p_rehearsal, v_last+1, i.key, i.label, i.age_label, i.cents, x.qty
    from jsonb_to_recordset(p_lines) as x(key text, qty integer)
    join public.pos_items i on i.event_id = p_event and i.tier_key = v_tier and i.key = x.key;
  update public.pos_counters set last_number = v_last+1 where event_id = p_event and rehearsal = p_rehearsal;

  -- Ein Verkauf ohne Nummer lässt die Warteschlange unberührt.
  if p_number>0 then v_next := public.pos_call_next(p_event,p_rehearsal); else v_next := q.cash_number; end if;
  return jsonb_build_object('sale', jsonb_build_object('number',p_number,'receipt',v_last+1,'totalCents',v_total,'persons',v_persons,'ticketCode',v_code),'next',v_next);
end;
$$;

-- Gebuchte Sätze bleiben unveränderlich. Einzige Ausnahme: Probebuchungen beim Neustart der Probe (siehe unten).
create or replace function public.pos_sales_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and pg_trigger_depth() = 1
     and not (old.rehearsal and coalesce(current_setting('tracacon.probe_neustart', true), '') = 'an') then
    raise exception 'pos_sales_immutable';
  end if;
  if tg_op = 'UPDATE' then
    if old.voided_at is not null
       or (to_jsonb(new) - 'voided_at' - 'voided_by' - 'void_reason') is distinct from (to_jsonb(old) - 'voided_at' - 'voided_by' - 'void_reason') then
      raise exception 'pos_sales_immutable';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

-- Probe neu starten. Bewusst ohne Schalter für den Echtbetrieb: Die Funktion kennt nur Probedaten.
create or replace function public.pos_reset_rehearsal(p_event uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_team() then raise exception 'forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.events where id = p_event and published) then return jsonb_build_object('error', 'inactive'); end if;
  -- Gleiche Reihenfolge wie überall: erst Einlass, dann Tageskasse. Laufende Buchungen werden vorher fertig.
  perform 1 from public.entry_queues where event_id = p_event and rehearsal and not desk for update;
  perform 1 from public.entry_queues where event_id = p_event and rehearsal and desk for update;
  delete from public.pos_direct_admissions where event_id = p_event and rehearsal;
  perform set_config('tracacon.probe_neustart', 'an', true);
  delete from public.pos_sales where event_id = p_event and rehearsal;
  perform set_config('tracacon.probe_neustart', '', true);
  delete from public.pos_counters where event_id = p_event and rehearsal;
  -- Nummern hängen an der Warteschlange und verschwinden mit ihr.
  delete from public.entry_queues where event_id = p_event and rehearsal;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.pos_reset_rehearsal(uuid) from public, anon, authenticated;
grant execute on function public.pos_reset_rehearsal(uuid) to authenticated;
commit;

select 'Fertig: Die Tageskasse ist vollständig.' as ergebnis;
