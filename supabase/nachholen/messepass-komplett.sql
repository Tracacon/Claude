-- MESSEPASS NACHHOLEN: eine Datei für alles. Ganz kopieren und einmal im Supabase SQL Editor ausführen.
-- Enthält die drei Messepass-Dateien in der richtigen Reihenfolge, wortgleich aus supabase/migrations.
-- Danach ist nichts öffentlich und kein Termin verknüpft; beides macht ein Admin später selbst in der App.
-- Vorhandene Runden, Lose und Preise bleiben unverändert. Darf mehrfach ausgeführt werden.
-- Geprüft in tests/db/messepass-nachholen.test.ts.
set lock_timeout = '5s';

-- ===== 20261212103000_event_pass_regie.sql =====
-- Die Verwaltung kann vorab im Team genutzt werden. Die öffentliche Freigabe ist standardmäßig aus.
create table if not exists public.event_pass_ops (
  event_slug text primary key check (event_slug = 'das-k'),
  live boolean not null default false
);
alter table public.event_pass_ops enable row level security;
revoke all on public.event_pass_ops from public, anon, authenticated;
grant select on public.event_pass_ops to service_role;
insert into public.event_pass_ops(event_slug) values ('das-k') on conflict do nothing;

create or replace function public.event_pass_save_schedule(p_early_open timestamptz, p_early_cutoff timestamptz,
  p_early_draw timestamptz, p_early_end timestamptz, p_late_open timestamptz,
  p_late_cutoff timestamptz, p_late_draw timestamptz, p_late_end timestamptz)
returns text language plpgsql security definer set search_path = '' as $$
declare active boolean;
begin
  select live into active from public.event_pass_ops where event_slug = 'das-k' for update;
  if not found or active or exists (select 1 from public.event_pass_tickets where event_slug = 'das-k') then return 'locked'; end if;
  if p_early_open is null or p_early_cutoff is null or p_early_draw is null or p_early_end is null or
     p_late_open is null or p_late_cutoff is null or p_late_draw is null or p_late_end is null or
     not (p_early_open < p_early_cutoff and p_early_cutoff <= p_early_draw and p_early_draw < p_early_end and
          p_late_open < p_late_cutoff and p_late_cutoff <= p_late_draw and p_late_draw < p_late_end and
          p_early_cutoff <= p_late_open and p_early_end <= p_late_draw) then return 'times'; end if;
  insert into public.event_pass_rounds(event_slug,bucket,opens_at,cutoff_at,starts_at,ends_at)
    values ('das-k','early',p_early_open,p_early_cutoff,p_early_draw,p_early_end),
           ('das-k','late',p_late_open,p_late_cutoff,p_late_draw,p_late_end)
  on conflict (event_slug,bucket) do update set opens_at=excluded.opens_at, cutoff_at=excluded.cutoff_at,
    starts_at=excluded.starts_at, ends_at=excluded.ends_at;
  return 'ok';
end;
$$;

create or replace function public.event_pass_set_live(p_enabled boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare early public.event_pass_rounds%rowtype;
        late public.event_pass_rounds%rowtype;
begin
  perform 1 from public.event_pass_ops where event_slug = 'das-k' for update;
  if not found or p_enabled is null then return 'unavailable'; end if;
  if p_enabled then
    select * into early from public.event_pass_rounds where event_slug = 'das-k' and bucket = 'early';
    select * into late from public.event_pass_rounds where event_slug = 'das-k' and bucket = 'late';
    if early.id is null or late.id is null or early.cutoff_at > late.opens_at or early.ends_at > late.starts_at
       or clock_timestamp() >= late.ends_at
       or not exists (select 1 from public.event_pass_prizes where round_id=early.id)
       or not exists (select 1 from public.event_pass_prizes where round_id=late.id) then return 'not_ready'; end if;
  end if;
  update public.event_pass_ops set live=p_enabled where event_slug = 'das-k';
  return 'ok';
end;
$$;

-- Gemeinsame Sperrreihenfolge: erst Betriebsstatus, dann Runde. Probe-Runden nutzen ihre eigenen Funktionen.
create or replace function public.event_pass_register_live(p_round uuid, p_hash text)
returns text language plpgsql security definer set search_path = '' as $$
declare active boolean;
begin
  select live into active from public.event_pass_ops where event_slug = 'das-k' for share;
  if not coalesce(active,false) or not exists
    (select 1 from public.event_pass_rounds where id=p_round and event_slug='das-k') then return 'closed'; end if;
  return public.event_pass_register(p_round,p_hash);
end;
$$;

create or replace function public.event_pass_manage_live(p_round uuid, p_revision integer, p_action text, p_id uuid, p_name text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare active boolean;
begin
  select live into active from public.event_pass_ops where event_slug = 'das-k' for share;
  if not found or (p_action <> 'add' and not active) or not exists
    (select 1 from public.event_pass_rounds where id=p_round and event_slug='das-k') then return 'closed'; end if;
  return public.event_pass_manage(p_round,p_revision,p_action,p_id,p_name);
end;
$$;

revoke all on function public.event_pass_save_schedule(timestamptz,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz),
  public.event_pass_set_live(boolean), public.event_pass_register_live(uuid,text),
  public.event_pass_manage_live(uuid,integer,text,uuid,text) from public, anon, authenticated;
grant execute on function public.event_pass_save_schedule(timestamptz,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz,timestamptz),
  public.event_pass_set_live(boolean), public.event_pass_register_live(uuid,text),
  public.event_pass_manage_live(uuid,integer,text,uuid,text) to service_role;

-- ===== 20261212120000_event_pass_station_entry.sql =====
-- Verknüpft den DAS-K-Messepass mit einem veröffentlichten Termin. Kein Termin ist vorausgewählt.
alter table public.event_pass_ops
  add column if not exists source_event_id uuid references public.events (id) on delete set null;

alter table public.event_pass_tickets
  add column if not exists voided boolean not null default false;

create table if not exists public.event_pass_visits (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  browser_hash text not null check (browser_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid references public.profiles (id) on delete set null,
  ticket_id uuid unique references public.event_pass_tickets (id) on delete set null,
  checked_in_at timestamptz not null default clock_timestamp(),
  unique (event_id, browser_hash)
);
create index if not exists event_pass_visits_account
  on public.event_pass_visits (event_id, user_id) where user_id is not null;

create table if not exists public.event_pass_visit_stations (
  visit_id uuid not null references public.event_pass_visits (id) on delete cascade,
  station_id uuid not null references public.event_stations (id) on delete cascade,
  scanned_at timestamptz not null default clock_timestamp(),
  primary key (visit_id, station_id)
);

alter table public.event_pass_visits enable row level security;
alter table public.event_pass_visit_stations enable row level security;
revoke all on public.event_pass_visits, public.event_pass_visit_stations from public, anon, authenticated;

-- Alle Schreiboperationen sperren zuerst die Betriebszeile, vor einer möglichen Rundensperre.
-- Dadurch kann es beim Verbinden mehrerer Browser nie zwei aktive Lose für dasselbe Konto geben.
create or replace function public.event_pass_link_event(p_event uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare op public.event_pass_ops%rowtype;
begin
  select * into op from public.event_pass_ops where event_slug = 'das-k' for update;
  if op.event_slug is null or p_event is null or not exists
    (select 1 from public.events e where e.id = p_event and e.published) then return 'unavailable'; end if;
  if op.source_event_id = p_event then return 'ok'; end if;
  if op.live or exists (select 1 from public.event_pass_visits v where v.event_id = op.source_event_id)
    or exists (select 1 from public.event_pass_tickets t where t.event_slug = 'das-k') then return 'locked'; end if;
  update public.event_pass_ops set source_event_id = p_event where event_slug = 'das-k';
  return 'ok';
end;
$$;

-- Nur für interne Aufrufer: kein Hash, kein Stationscode, kein anderer Gast.
create or replace function public._event_pass_visit_receipt(p_event uuid, p_ticket uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', 'ok', 'event_id', p_event, 'ticket_id', t.id, 'number', t.number,
    'bucket', r.bucket, 'starts_at', r.starts_at, 'ends_at', r.ends_at
  )
  from (select 1) x left join public.event_pass_tickets t
    on t.id = p_ticket and t.event_slug = 'das-k' and not t.voided
  left join public.event_pass_rounds r on r.id = t.round_id and r.event_slug = 'das-k';
$$;

-- Zwei schon ausgegebene Nummern: Das bereits am Konto hängende Los bleibt gültig.
-- Ein ungezogenes doppeltes Los bleibt als Nummer erhalten, nimmt aber an keiner Ziehung teil.
-- Ein bereits aufgerufenes Los nie stillschweigend ändern; dieses Verbinden beim Team klären.
create or replace function public._event_pass_merge_visit(p_visit uuid, p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v public.event_pass_visits%rowtype;
        original_ticket uuid;
        round_uuid uuid;
begin
  select * into v from public.event_pass_visits where id = p_visit;
  if v.id is null or (v.user_id is not null and v.user_id <> p_user) then return false; end if;
  select t.id into original_ticket
  from public.event_pass_visits a join public.event_pass_tickets t on t.id = a.ticket_id
  where a.event_id = v.event_id and a.user_id = p_user and a.id <> v.id and not t.voided
  order by t.created_at, t.id limit 1;
  if v.ticket_id is not null and original_ticket is not null then
    select t.round_id into round_uuid from public.event_pass_tickets t where t.id = v.ticket_id;
    perform 1 from public.event_pass_rounds where id = round_uuid for update;
    if exists (select 1 from public.event_pass_draws d where d.ticket_id = v.ticket_id) then return false; end if;
    update public.event_pass_tickets set voided = true where id = v.ticket_id;
    update public.event_pass_visits set ticket_id = null where id = v.id;
  end if;
  update public.event_pass_visits set user_id = p_user where id = v.id;
  insert into public.checkins (event_id, user_id, checked_in_at) values (v.event_id, p_user, v.checked_in_at)
    on conflict (event_id, user_id) do nothing;
  return true;
end;
$$;

create or replace function public.event_pass_visit_state(p_hash text, p_user uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.event_pass_visits%rowtype;
begin
  if p_hash is not null and p_hash !~ '^[0-9a-f]{64}$' then return null; end if;
  select a.* into v
  from public.event_pass_ops op
  join public.events e on e.id = op.source_event_id and e.published
  join public.event_pass_visits a on a.event_id = e.id
  left join public.event_pass_tickets t on t.id = a.ticket_id and not t.voided
  where op.event_slug = 'das-k' and (
    (p_user is not null and a.user_id = p_user) or
    (a.user_id is null and a.browser_hash = p_hash)
  )
  order by (t.id is not null) desc, (p_user is not null and a.user_id = p_user) desc nulls last,
    a.checked_in_at, a.id limit 1;
  if v.id is null then return null; end if;
  return public._event_pass_visit_receipt(v.event_id, v.ticket_id);
end;
$$;

create or replace function public.event_pass_station_scan(p_kind text, p_code text, p_hash text, p_user uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare op public.event_pass_ops%rowtype;
        event_row public.events%rowtype;
        station public.event_stations%rowtype;
        v public.event_pass_visits%rowtype;
        round_uuid uuid;
        existing uuid;
        physical_event uuid;
        stamp timestamptz;
        safe_code text := lower(btrim(coalesce(p_code, '')));
        first_scan boolean;
        invalid jsonb := '{"status":"invalid"}'::jsonb;
        closed jsonb := '{"status":"closed"}'::jsonb;
        unmanaged jsonb := '{"status":"unmanaged"}'::jsonb;
begin
  if (p_hash is not null and p_hash !~ '^[0-9a-f]{64}$') or p_kind is null
    or p_kind not in ('station', 'checkin') then return invalid; end if;
  -- Null hash is a classification-only preflight, without the global write lock.
  if p_hash is null then
    select * into op from public.event_pass_ops where event_slug = 'das-k';
  else
    select * into op from public.event_pass_ops where event_slug = 'das-k' for update;
  end if;
  if op.source_event_id is null then return unmanaged; end if;
  stamp := clock_timestamp();
  if p_kind = 'station' then
    if safe_code !~ '^[a-z0-9]{8,24}$' then return unmanaged; end if;
    select * into station from public.event_stations
      where code = safe_code and event_slug = 'das-k' for share;
    if station.id is null then return unmanaged; end if;
  else
    if safe_code !~ '^[a-z0-9]{24,64}$' then return unmanaged; end if;
    select c.event_id into physical_event from public.checkin_codes c
      where c.code = safe_code and c.event_id = op.source_event_id for share;
    if physical_event is null then return unmanaged; end if;
  end if;
  select * into event_row from public.events where id = op.source_event_id and published for share;
  if event_row.id is null then return unmanaged; end if;
  if p_kind = 'station' then
    -- Outside the event, the original station flow enforces its own reward windows.
    if stamp < event_row.starts_at or stamp >= event_row.ends_at then return unmanaged; end if;
    if not station.active then return invalid; end if;
    if station.opens_at > stamp or station.closes_at <= stamp then return closed; end if;
  elsif stamp < event_row.starts_at - interval '2 hours' or stamp > event_row.ends_at + interval '2 hours' then
    return closed;
  end if;
  if p_hash is null then return '{"status":"eligible"}'::jsonb; end if;
  if p_user is not null and not exists
    (select 1 from public.profiles where id = p_user and nickname is not null) then return invalid; end if;

  select * into v from public.event_pass_visits a where a.event_id = event_row.id and a.browser_hash = p_hash;
  if v.user_id is not null and (p_user is null or v.user_id <> p_user) then return invalid; end if;
  first_scan := v.id is null and (p_user is null or not exists
    (select 1 from public.event_pass_visits a where a.event_id = event_row.id and a.user_id = p_user));

  if v.id is null then
    select id into existing from public.event_pass_tickets
      where event_slug = 'das-k' and browser_hash = p_hash and not voided;
    insert into public.event_pass_visits (event_id, browser_hash, ticket_id, checked_in_at)
    values (event_row.id, p_hash, existing, stamp) returning * into v;
  end if;
  if p_user is not null and not public._event_pass_merge_visit(v.id, p_user) then
    return jsonb_build_object('status', 'locked');
  end if;
  if station.id is not null then
    insert into public.event_pass_visit_stations (visit_id, station_id, scanned_at) values (v.id, station.id, stamp)
      on conflict (visit_id, station_id) do nothing;
  end if;

  select t.id into existing from public.event_pass_visits a
    join public.event_pass_tickets t on t.id = a.ticket_id and not t.voided
    where a.event_id = event_row.id and (a.id = v.id or (p_user is not null and a.user_id = p_user))
    order by t.created_at, t.id limit 1;
  if existing is null and op.live then
    select r.id into round_uuid from public.event_pass_rounds r
      where r.event_slug = 'das-k' and r.opens_at <= stamp and r.cutoff_at > stamp
      order by r.starts_at limit 1;
    if round_uuid is not null then
      perform public.event_pass_register(round_uuid, p_hash);
      select t.id into existing from public.event_pass_tickets t
        where t.event_slug = 'das-k' and t.browser_hash = p_hash and not t.voided;
      if existing is not null then
        update public.event_pass_visits set ticket_id = existing where id = v.id;
      end if;
    end if;
  end if;
  return public._event_pass_visit_receipt(event_row.id, existing) || jsonb_build_object('first', first_scan);
end;
$$;

create or replace function public.event_pass_attach_visit(p_hash text, p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare event_uuid uuid;
        v public.event_pass_visits%rowtype;
        codes jsonb;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_user is null
    or not exists (select 1 from public.profiles where id = p_user and nickname is not null) then
    return '{"status":"invalid"}'::jsonb;
  end if;
  select source_event_id into event_uuid from public.event_pass_ops where event_slug = 'das-k' for update;
  select * into v from public.event_pass_visits a where a.event_id = event_uuid and a.browser_hash = p_hash;
  if v.id is null or (v.user_id is not null and v.user_id <> p_user)
    or not exists (select 1 from public.events where id = event_uuid and published) then return '{"status":"invalid"}'::jsonb; end if;
  if not public._event_pass_merge_visit(v.id, p_user) then return '{"status":"locked"}'::jsonb; end if;
  select coalesce(jsonb_agg(c.code order by c.first_scan, c.code), '[]'::jsonb) into codes from (
    select s.code, min(x.scanned_at) first_scan
    from public.event_pass_visit_stations x
    join public.event_pass_visits a on a.id = x.visit_id and a.event_id = event_uuid and a.user_id = p_user
    join public.event_stations s on s.id = x.station_id and s.event_slug = 'das-k' and s.active
    group by s.code
  ) c;
  return jsonb_build_object('status', 'ok', 'station_codes', codes);
end;
$$;

revoke all on function public._event_pass_visit_receipt(uuid, uuid),
  public._event_pass_merge_visit(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.event_pass_link_event(uuid), public.event_pass_visit_state(text, uuid),
  public.event_pass_station_scan(text, text, text, uuid), public.event_pass_attach_visit(text, uuid)
  from public, anon, authenticated;
grant execute on function public.event_pass_link_event(uuid), public.event_pass_visit_state(text, uuid),
  public.event_pass_station_scan(text, text, text, uuid), public.event_pass_attach_visit(text, uuid)
  to service_role;
create or replace function public.event_pass_manage(p_round uuid, p_revision integer, p_action text,
  p_id uuid, p_name text default null)
returns text language plpgsql set search_path = '' as $$
declare r public.event_pass_rounds%rowtype;
  selected_prize uuid;
  selected_ticket uuid;
  selected_draw uuid;
  redraw_prize uuid;
begin
  select * into r from public.event_pass_rounds where id = p_round for update;
  if not found then return 'unavailable'; end if;
  if r.revision <> p_revision then return 'stale'; end if;

  if p_action = 'add' then
    if clock_timestamp() >= r.ends_at then return 'closed'; end if;
    insert into public.event_pass_prizes (id, round_id, name) values (p_id, r.id, btrim(p_name))
      on conflict (id) do nothing;
  elsif p_action = 'draw' then
    if clock_timestamp() < r.starts_at or clock_timestamp() >= r.ends_at then return 'closed'; end if;
    if exists (select 1 from public.event_pass_draws where round_id = r.id and status = 'called') then
      return 'active';
    end if;
    select case when d.status = 'absent' then d.prize_id end into redraw_prize
      from public.event_pass_draws d where d.round_id = r.id order by d.created_at desc, d.id desc limit 1;
    -- Wenn beim Nachziehen kein Los mehr übrig ist, kann auch kein anderer Preis gezogen werden.
    if redraw_prize is not null and redraw_prize <> p_id then return 'no_prize'; end if;
    select p.id into selected_prize from public.event_pass_prizes p where p.round_id = r.id and p.id = p_id
      and not exists (select 1 from public.event_pass_draws d where d.prize_id = p.id and d.status = 'claimed');
    if not found then return 'no_prize'; end if;
    select t.id into selected_ticket from public.event_pass_tickets t where t.round_id = r.id and not t.voided
      and not exists (select 1 from public.event_pass_draws d where d.round_id = r.id and d.ticket_id = t.id)
      order by gen_random_uuid() limit 1;
    if not found then return 'empty'; end if;
    insert into public.event_pass_draws (round_id, prize_id, ticket_id) values (r.id, selected_prize, selected_ticket);
  elsif p_action in ('claimed', 'absent') then
    update public.event_pass_draws set status = p_action, resolved_at = clock_timestamp()
      where id = p_id and round_id = r.id and status = 'called'
      returning id into selected_draw;
    if selected_draw is null then return 'stale'; end if;
    if p_action = 'absent' and clock_timestamp() < r.ends_at then
      select prize_id into selected_prize from public.event_pass_draws where id = selected_draw;
      select t.id into selected_ticket from public.event_pass_tickets t where t.round_id = r.id and not t.voided
        and not exists (select 1 from public.event_pass_draws d where d.round_id = r.id and d.ticket_id = t.id)
        order by gen_random_uuid() limit 1;
      if found then
        insert into public.event_pass_draws (round_id, prize_id, ticket_id) values (r.id, selected_prize, selected_ticket);
      else
        update public.event_pass_rounds set revision = revision + 1 where id = r.id;
        return 'empty';
      end if;
    end if;
  else
    return 'unavailable';
  end if;

  update public.event_pass_rounds set revision = revision + 1 where id = r.id;
  return 'ok';
end;
$$;

-- ===== 20261213100000_messepass_challenge_bonus.sql =====
-- Erst nach 20261213090000_haendler_challenge.sql ausführen. Aktiviert keine Ziehung.
begin;

-- Die Challenge zählt nur für die bestehende Runde des Loses. Das Abzeichen bleibt
-- auch bei einem späteren Abschluss, ohne die bereits geschlossene Runde zu ändern.
create or replace function public._event_pass_challenge_bonus(p_round uuid, p_ticket uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.event_pass_rounds r
    join public.event_pass_ops op on op.event_slug = r.event_slug
    join public.event_pass_tickets t on t.round_id = r.id and t.event_slug = r.event_slug
    join public.event_pass_visits v on v.ticket_id = t.id and v.event_id = op.source_event_id
    join public.dealer_challenge_done c on c.event_id = v.event_id and c.user_id = v.user_id
    where r.id = p_round and t.id = p_ticket and r.event_slug = 'das-k'
      and not t.voided and c.created_at < r.cutoff_at
  );
$$;

-- Ein normaler und höchstens ein zusätzlicher Eintrag pro Nummer. Nach einem
-- Aufruf fallen beide Einträge aus dem Topf, auch beim Nachziehen für denselben Preis.
create or replace function public._event_pass_draw_entries(p_round uuid)
returns table (ticket_id uuid) language sql stable set search_path = '' as $$
  select t.id
  from public.event_pass_tickets t
  cross join lateral generate_series(1, case when public._event_pass_challenge_bonus(t.round_id, t.id) then 2 else 1 end) as entry
  where t.round_id = p_round and not t.voided
    and not exists (
      select 1 from public.event_pass_draws d where d.round_id = p_round and d.ticket_id = t.id
    );
$$;

revoke all on function public._event_pass_challenge_bonus(uuid, uuid),
  public._event_pass_draw_entries(uuid) from public, anon, authenticated;
grant execute on function public._event_pass_challenge_bonus(uuid, uuid),
  public._event_pass_draw_entries(uuid) to service_role;

create or replace function public._event_pass_visit_receipt(p_event uuid, p_ticket uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', 'ok', 'event_id', p_event, 'ticket_id', t.id, 'number', t.number,
    'bucket', r.bucket, 'starts_at', r.starts_at, 'ends_at', r.ends_at,
    'challenge_bonus', public._event_pass_challenge_bonus(r.id, t.id)
  )
  from (select 1) x left join public.event_pass_tickets t
    on t.id = p_ticket and t.event_slug = 'das-k' and not t.voided
  left join public.event_pass_rounds r on r.id = t.round_id and r.event_slug = 'das-k';
$$;

create or replace function public.event_pass_manage(p_round uuid, p_revision integer, p_action text,
  p_id uuid, p_name text default null)
returns text language plpgsql set search_path = '' as $$
declare r public.event_pass_rounds%rowtype;
  selected_prize uuid;
  selected_ticket uuid;
  selected_draw uuid;
  redraw_prize uuid;
begin
  select * into r from public.event_pass_rounds where id = p_round for update;
  if not found then return 'unavailable'; end if;
  if r.revision <> p_revision then return 'stale'; end if;

  if p_action = 'add' then
    if clock_timestamp() >= r.ends_at then return 'closed'; end if;
    insert into public.event_pass_prizes (id, round_id, name) values (p_id, r.id, btrim(p_name))
      on conflict (id) do nothing;
  elsif p_action = 'draw' then
    if clock_timestamp() < r.starts_at or clock_timestamp() >= r.ends_at then return 'closed'; end if;
    if exists (select 1 from public.event_pass_draws where round_id = r.id and status = 'called') then
      return 'active';
    end if;
    select case when d.status = 'absent' then d.prize_id end into redraw_prize
      from public.event_pass_draws d where d.round_id = r.id order by d.created_at desc, d.id desc limit 1;
    -- Wenn beim Nachziehen kein Los mehr übrig ist, kann auch kein anderer Preis gezogen werden.
    if redraw_prize is not null and redraw_prize <> p_id then return 'no_prize'; end if;
    select p.id into selected_prize from public.event_pass_prizes p where p.round_id = r.id and p.id = p_id
      and not exists (select 1 from public.event_pass_draws d where d.prize_id = p.id and d.status = 'claimed');
    if not found then return 'no_prize'; end if;
    select e.ticket_id into selected_ticket from public._event_pass_draw_entries(r.id) e
        order by gen_random_uuid() limit 1;
    if not found then return 'empty'; end if;
    insert into public.event_pass_draws (round_id, prize_id, ticket_id) values (r.id, selected_prize, selected_ticket);
  elsif p_action in ('claimed', 'absent') then
    update public.event_pass_draws set status = p_action, resolved_at = clock_timestamp()
      where id = p_id and round_id = r.id and status = 'called'
      returning id into selected_draw;
    if selected_draw is null then return 'stale'; end if;
    if p_action = 'absent' and clock_timestamp() < r.ends_at then
      select prize_id into selected_prize from public.event_pass_draws where id = selected_draw;
      select e.ticket_id into selected_ticket from public._event_pass_draw_entries(r.id) e
        order by gen_random_uuid() limit 1;
      if found then
        insert into public.event_pass_draws (round_id, prize_id, ticket_id) values (r.id, selected_prize, selected_ticket);
      else
        update public.event_pass_rounds set revision = revision + 1 where id = r.id;
        return 'empty';
      end if;
    end if;
  else
    return 'unavailable';
  end if;

  update public.event_pass_rounds set revision = revision + 1 where id = r.id;
  return 'ok';
end;
$$;

commit;

reset lock_timeout;
select 'Fertig: Der Messepass ist vollständig.' as ergebnis;
