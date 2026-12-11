-- Tracacon App: Händlerkonten aus Odoo.
-- Im SQL Editor von Supabase ausführen (nach 20261213090000_haendler_challenge.sql). Darf auch mehrmals laufen.
--
-- Wer auf tracacon.de einen Händlertisch bucht, wird in der App automatisch Händler für diesen Termin,
-- sobald er sich mit derselben (bestätigten) E-Mail-Adresse anmeldet. Händler mit einer anderen
-- E-Mail-Adresse bekommen vom Team einen Einladungslink.
-- Händler sehen im Profil das Abzeichen „Händler“ und die Messen, auf denen sie ausstellen.
-- Die Händler-Challenge ist nur noch für Händler des jeweiligen Termins offen (und fürs Team).

-- ---------------------------------------------------------------------------
-- Tischbuchungen aus Odoo (nur intern; E-Mail-Adressen sind nie öffentlich)
-- ---------------------------------------------------------------------------
create table if not exists public.dealer_bookings (
  event_id   uuid not null references public.events (id) on delete cascade,
  email      text not null check (email = lower(trim(email)) and email like '%@%'),
  name       text not null check (length(trim(name)) between 1 and 120),
  synced_at  timestamptz not null default now(),
  primary key (event_id, email)
);
alter table public.dealer_bookings enable row level security;
revoke all on public.dealer_bookings from anon, authenticated;

-- Einladungslinks des Teams und eingelöste Einladungen
create table if not exists public.dealer_invites (
  code       text primary key default substr(md5(gen_random_uuid()::text), 1, 20) check (code ~ '^[a-z0-9]{16,32}$'),
  event_id   uuid not null references public.events (id) on delete cascade,
  name       text not null check (length(trim(name)) between 1 and 120),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  used_by    uuid references public.profiles (id) on delete set null,
  used_at    timestamptz
);
create index if not exists dealer_invites_user on public.dealer_invites (used_by) where used_by is not null;
alter table public.dealer_invites enable row level security;
revoke all on public.dealer_invites from anon, authenticated;
grant select on public.dealer_invites to authenticated;
drop policy if exists "dealer_invites_team" on public.dealer_invites;
create policy "dealer_invites_team" on public.dealer_invites for select to authenticated using (public.is_team());

-- Abgleich: Buchungen der übergebenen Termine ersetzen. p = [{ odoo_id, bookings: [{ email, name }] }]
-- Nur der Server (Termin-Abgleich mit Odoo) ruft das auf.
create or replace function public.sync_dealer_bookings(p jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev jsonb;
  v_event uuid;
  n integer := 0;
  k integer;
begin
  for ev in select * from jsonb_array_elements(coalesce(p, '[]'::jsonb)) loop
    select id into v_event from public.events where odoo_id = (ev->>'odoo_id')::int;
    if v_event is null then continue; end if;
    delete from public.dealer_bookings where event_id = v_event;
    insert into public.dealer_bookings (event_id, email, name)
    select v_event, lower(trim(b->>'email')), left(trim(b->>'name'), 120)
      from jsonb_array_elements(coalesce(ev->'bookings', '[]'::jsonb)) b
     where coalesce(trim(b->>'email'), '') like '%@%' and length(trim(coalesce(b->>'name', ''))) > 0
    on conflict (event_id, email) do nothing;
    get diagnostics k = row_count;
    n := n + k;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Wer ist Händler auf welchem Termin?
-- ---------------------------------------------------------------------------
create or replace function public._dealer_events(p_user uuid)
returns table (event_id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select b.event_id, b.name
    from public.dealer_bookings b
    join auth.users u on u.id = p_user and u.email_confirmed_at is not null and lower(u.email) = b.email
  union
  select i.event_id, i.name
    from public.dealer_invites i
   where i.used_by = p_user;
$$;

create or replace function public.is_dealer_for(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (select 1 from public._dealer_events(auth.uid()) d where d.event_id = p_event);
$$;

-- Eigene Händler-Termine (für die Anmeldung zur Challenge und das eigene Profil)
create or replace function public.my_dealer_events()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('event_id', e.id, 'event', e.name, 'starts_at', e.starts_at, 'name', d.name)
                            order by e.starts_at desc), '[]'::jsonb)
    from (select distinct on (event_id) event_id, name from public._dealer_events(auth.uid())) d
    join public.events e on e.id = d.event_id;
$$;

-- Öffentliches Händlerprofil: kommende und vergangene Messen, auf denen jemand ausstellt
create or replace function public.profile_dealer_events(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('event_id', e.id, 'event', e.name, 'starts_at', e.starts_at, 'name', d.name)
                            order by e.starts_at desc), '[]'::jsonb)
    from (select distinct on (event_id) event_id, name from public._dealer_events(p_id)) d
    join public.events e on e.id = d.event_id and e.published
   where public.can_view_profile(p_id);
$$;

-- ---------------------------------------------------------------------------
-- Einladungen
-- ---------------------------------------------------------------------------
create or replace function public.dealer_invite_create(p_event uuid, p_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  if not public.is_team() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 120
     or not exists (select 1 from public.events where id = p_event) then
    return null;
  end if;
  insert into public.dealer_invites (event_id, name) values (p_event, trim(p_name)) returning code into v_code;
  return v_code;
end;
$$;

-- Einladung ansehen (vor dem Einlösen)
create or replace function public.dealer_invite_info(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('name', i.name, 'event', e.name, 'event_id', e.id,
                            'used', i.used_by is not null, 'mine', i.used_by = auth.uid())
    from public.dealer_invites i
    join public.events e on e.id = i.event_id
   where i.code = lower(trim(coalesce(p_code, ''))) and auth.uid() is not null;
$$;

create or replace function public.dealer_invite_redeem(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  i public.dealer_invites;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and nickname is not null) then
    raise exception 'onboarding_required' using errcode = '42501';
  end if;
  select * into i from public.dealer_invites where code = lower(trim(coalesce(p_code, ''))) for update;
  if not found then return 'invalid'; end if;
  if i.used_by = auth.uid() then return 'ok'; end if;
  if i.used_by is not null then return 'used'; end if;
  update public.dealer_invites set used_by = auth.uid(), used_at = now() where code = i.code;
  return 'ok';
end;
$$;

-- Team: Händler eines Termins mit Status (verknüpft mit welchem Konto?), ohne E-Mail-Adressen
create or replace function public.team_dealer_accounts(p_event uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_team() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'bookings', coalesce((
      select jsonb_agg(jsonb_build_object('name', b.name, 'nickname', p.nickname) order by b.name)
        from public.dealer_bookings b
        left join auth.users u on lower(u.email) = b.email and u.email_confirmed_at is not null
        left join public.profiles p on p.id = u.id
       where b.event_id = p_event
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('code', i.code, 'name', i.name, 'nickname', p.nickname, 'created_at', i.created_at)
                       order by i.created_at desc)
        from public.dealer_invites i
        left join public.profiles p on p.id = i.used_by
       where i.event_id = p_event
    ), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Händler-Challenge: nur Händler des Termins (oder Team) dürfen sich anmelden
-- ---------------------------------------------------------------------------
create or replace function public.dealer_challenge_apply(
  p_event uuid, p_stand integer, p_name text, p_avatar uuid, p_template uuid, p_consent boolean
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := trim(coalesce(p_name, ''));
  v_old public.dealer_challenge_entries;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = v_user and nickname is not null) then
    raise exception 'onboarding_required' using errcode = '42501';
  end if;
  if not public.is_dealer_for(p_event) and not public.is_team() then return 'not_dealer'; end if;
  if p_consent is distinct from true then return 'consent'; end if;
  if p_stand is null or p_stand not between 1 and 999 then return 'stand'; end if;
  if length(v_name) not between 1 and 40 then return 'name'; end if;
  if not exists (select 1 from public.events e where e.id = p_event and e.published and e.ends_at > now()) then
    return 'event';
  end if;
  if p_avatar is null or p_template is null
     or not exists (select 1 from storage.objects o where o.bucket_id = 'haendler-challenge' and o.name = v_user || '/' || p_avatar || '.jpg')
     or not exists (select 1 from storage.objects o where o.bucket_id = 'haendler-vorlagen' and o.name = v_user || '/' || p_template || '.jpg') then
    return 'photo';
  end if;
  if exists (select 1 from public.dealer_challenge_entries
              where event_id = p_event and stand_nr = p_stand and status = 'approved' and user_id <> v_user) then
    return 'stand_taken';
  end if;

  select * into v_old from public.dealer_challenge_entries where event_id = p_event and user_id = v_user for update;
  if found then
    if v_old.station_id is not null then
      update public.event_stations set active = false where id = v_old.station_id;
    end if;
    update public.dealer_challenge_entries
       set stand_nr = p_stand, display_name = v_name, avatar_id = p_avatar, template_id = p_template,
           consent_at = now(), status = 'pending', reviewed_by = null, reviewed_at = null
     where id = v_old.id;
  else
    insert into public.dealer_challenge_entries (event_id, user_id, stand_nr, display_name, avatar_id, template_id)
    values (p_event, v_user, p_stand, v_name, p_avatar, p_template);
  end if;
  return 'ok';
end;
$$;

-- ---------------------------------------------------------------------------
-- Abzeichen „Händler“ im Profil (wie 20261213090000_haendler_challenge.sql, dazu „dealer“)
-- ---------------------------------------------------------------------------
create or replace function public.profile_badges(p_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array_remove(array[
    case when p.role in ('team', 'admin') then 'team' end,
    case when exists (select 1 from public._dealer_events(p.id)) then 'dealer' end,
    case when p.created_at < timestamptz '2027-07-01 00:00:00+02' then 'founder' end,
    case when (select count(*) from public.listings l where l.owner_id = p.id) >= 1 then 'first_listing' end,
    case when (select count(*) from public.listings l where l.owner_id = p.id) >= 10 then 'seller_10' end,
    case when (select count(*) from public.follows f where f.following_id = p.id and f.status = 'accepted') >= 10 then 'popular' end,
    case when v.visits >= 25 then 'regular_25'
         when v.visits >= 10 then 'regular_10'
         when v.visits >= 3 then 'regular_3' end,
    case when exists (select 1 from public.dealer_challenge_done x where x.user_id = p.id) then 'dealer_challenge' end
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

-- ---------------------------------------------------------------------------
-- Ausführungsrechte
-- ---------------------------------------------------------------------------
revoke all on function public.sync_dealer_bookings(jsonb) from public, anon, authenticated;
grant execute on function public.sync_dealer_bookings(jsonb) to service_role;
revoke all on function public._dealer_events(uuid) from public, anon, authenticated;
revoke all on function public.is_dealer_for(uuid) from public, anon;
grant execute on function public.is_dealer_for(uuid) to authenticated;
revoke all on function public.my_dealer_events() from public, anon;
grant execute on function public.my_dealer_events() to authenticated;
revoke all on function public.profile_dealer_events(uuid) from public;
grant execute on function public.profile_dealer_events(uuid) to anon, authenticated;
revoke all on function public.dealer_invite_create(uuid, text) from public, anon;
grant execute on function public.dealer_invite_create(uuid, text) to authenticated;
revoke all on function public.dealer_invite_info(text) from public, anon;
grant execute on function public.dealer_invite_info(text) to authenticated;
revoke all on function public.dealer_invite_redeem(text) from public, anon;
grant execute on function public.dealer_invite_redeem(text) to authenticated;
revoke all on function public.team_dealer_accounts(uuid) from public, anon;
grant execute on function public.team_dealer_accounts(uuid) to authenticated;
revoke execute on function public.profile_badges(uuid) from public;
