-- Tracacon App: Messe-Stationen (besondere QR-Codes auf der Messe).
-- Im SQL Editor von Supabase ausführen (nach 20261211200000_event_pass_flyer.sql). Darf auch mehrmals laufen.
--
-- Jede Station hat einen eigenen QR-Code (/qr/<code>). Wer ihn angemeldet scannt, bekommt einmalig
-- die Belohnung der Station. Eine Station kann mehreres zugleich sein:
--   * Scan-Bonus:      scans > 0, Extra-Scans aufs Scan-Guthaben
--   * Stempel:         stempel = true, zählt für die Stempel-Rallye der Messe
--   * Abzeichen:       abzeichen = Text, erscheint im Profil unter Abzeichen
--   * Goldenes Ticket: max_claims = 1 und preis = Text, nur der erste Finder sieht den Preis
-- Stationen legt das Team in der App an (Team → Messe-Stationen). Der Messepass (event_pass_*) bleibt unberührt.

create table if not exists public.event_stations (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique default substr(md5(gen_random_uuid()::text), 1, 12)
                check (code ~ '^[a-z0-9]{8,24}$'),
  event_slug  text not null default 'das-k' check (event_slug ~ '^[a-z0-9-]{1,60}$'),
  name        text not null check (length(trim(name)) between 1 and 60),
  scans       integer not null default 0 check (scans between 0 and 500),
  stempel     boolean not null default false,
  abzeichen   text check (abzeichen is null or length(trim(abzeichen)) between 1 and 40),
  preis       text check (preis is null or length(trim(preis)) between 1 and 120),
  max_claims  integer check (max_claims is null or max_claims between 1 and 100000),
  opens_at    timestamptz,
  closes_at   timestamptz,
  active      boolean not null default true,
  created_by  uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  constraint event_station_times check (opens_at is null or closes_at is null or opens_at < closes_at)
);

create table if not exists public.event_station_claims (
  station_id uuid not null references public.event_stations (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (station_id, user_id)
);
create index if not exists event_station_claims_user on public.event_station_claims (user_id);

alter table public.event_stations enable row level security;
alter table public.event_station_claims enable row level security;
revoke all on public.event_stations from anon, authenticated;
revoke all on public.event_station_claims from anon, authenticated;

-- Team und Admins pflegen die Stationen direkt; Mitglieder nur über die Funktionen unten.
grant select, insert, update on public.event_stations to authenticated;
grant select on public.event_station_claims to authenticated;
drop policy if exists "event_stations_team" on public.event_stations;
create policy "event_stations_team" on public.event_stations for all to authenticated
  using (public.is_team()) with check (public.is_team());
drop policy if exists "event_station_claims_team" on public.event_station_claims;
create policy "event_station_claims_team" on public.event_station_claims for select to authenticated
  using (public.is_team());

-- Ansicht einer Station für ein Mitglied (intern)
create or replace function public._event_station_view(p_station uuid, p_user uuid, p_new boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name', s.name,
    'event', s.event_slug,
    'new', p_new,
    'claimed', c.user_id is not null,
    'scans', s.scans,
    'stempel', s.stempel,
    'abzeichen', s.abzeichen,
    'golden', s.max_claims is not null and s.preis is not null,
    -- Den Preis des Goldenen Tickets sieht nur, wer die Station eingelöst hat
    'preis', case when c.user_id is not null then s.preis end,
    'stamps', (
      select coalesce(jsonb_agg(jsonb_build_object('name', r.name, 'done', rc.user_id is not null) order by r.created_at), '[]'::jsonb)
        from public.event_stations r
        left join public.event_station_claims rc on rc.station_id = r.id and rc.user_id = p_user
       where r.event_slug = s.event_slug and r.stempel and (r.active or rc.user_id is not null)
    )
  )
  from public.event_stations s
  left join public.event_station_claims c on c.station_id = s.id and c.user_id = p_user
  where s.id = p_station;
$$;

-- QR-Code einer Station einlösen. Einmal je Mitglied; ein zweiter Scan zeigt nur den Stand.
create or replace function public.claim_event_station(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  s public.event_stations;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = v_user and nickname is not null) then
    raise exception 'onboarding_required' using errcode = '42501';
  end if;
  -- Zeile sperren, damit ein Goldenes Ticket nicht zweimal vergeben wird
  select * into s from public.event_stations where code = lower(trim(coalesce(p_code, ''))) for update;
  if not found or not s.active then
    raise exception 'station_invalid' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.event_station_claims where station_id = s.id and user_id = v_user) then
    return public._event_station_view(s.id, v_user, false);
  end if;
  if s.opens_at is not null and now() < s.opens_at then
    raise exception 'station_not_open' using errcode = 'P0001';
  end if;
  if s.closes_at is not null and now() >= s.closes_at then
    raise exception 'station_closed' using errcode = 'P0001';
  end if;
  if s.max_claims is not null and (select count(*) from public.event_station_claims where station_id = s.id) >= s.max_claims then
    raise exception 'station_gone' using errcode = 'P0001';
  end if;
  -- Nicht zu viele Stationen in kurzer Zeit (gegen Durchprobieren geteilter Links)
  if (select count(*) from public.event_station_claims where user_id = v_user and created_at > now() - interval '1 minute') >= 10 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.event_station_claims (station_id, user_id) values (s.id, v_user);
  -- Extra-Scans; Team und Admins scannen ohnehin ohne Guthaben
  if s.scans > 0 and not public.is_team() then
    perform public._scan_credit_refresh(v_user);
    update public.scan_credit set balance = balance + s.scans where user_id = v_user;
  end if;
  return public._event_station_view(s.id, v_user, true);
end;
$$;

-- Stand einer Station ansehen, ohne sie einzulösen (Ergebnisseite nach dem Scan)
create or replace function public.event_station_status(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select s.id into v_id from public.event_stations s
   where s.code = lower(trim(coalesce(p_code, '')))
     and (s.active or exists (select 1 from public.event_station_claims c where c.station_id = s.id and c.user_id = v_user));
  if v_id is null then
    return null;
  end if;
  return public._event_station_view(v_id, v_user, false);
end;
$$;

-- Abzeichen im Profil: wie bisher (20261125100000_phase4_termine.sql), dazu die Abzeichen der Messe-Stationen
create or replace function public.profile_badges(p_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array_remove(array[
    case when p.role in ('team', 'admin') then 'team' end,
    case when p.created_at < timestamptz '2027-07-01 00:00:00+02' then 'founder' end,
    case when (select count(*) from public.listings l where l.owner_id = p.id) >= 1 then 'first_listing' end,
    case when (select count(*) from public.listings l where l.owner_id = p.id) >= 10 then 'seller_10' end,
    case when (select count(*) from public.follows f where f.following_id = p.id and f.status = 'accepted') >= 10 then 'popular' end,
    case when v.visits >= 25 then 'regular_25'
         when v.visits >= 10 then 'regular_10'
         when v.visits >= 3 then 'regular_3' end
  ], null) || coalesce((
    select array_agg(b.abzeichen order by b.at)
      from (
        select s.abzeichen, min(c.created_at) as at
          from public.event_station_claims c
          join public.event_stations s on s.id = c.station_id
         where c.user_id = p.id and s.abzeichen is not null
         group by s.abzeichen
      ) b
  ), array[]::text[])
    from public.profiles p
   cross join lateral (select count(*) as visits from public.checkins c where c.user_id = p.id) v
   where p.id = p_id;
$$;

revoke all on function public._event_station_view(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.claim_event_station(text) from public, anon;
grant execute on function public.claim_event_station(text) to authenticated;
revoke all on function public.event_station_status(text) from public, anon;
grant execute on function public.event_station_status(text) to authenticated;
