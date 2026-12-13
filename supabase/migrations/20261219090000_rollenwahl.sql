-- Rollenwahl nach der Anmeldung: Besucher, Händler, Sponsor oder Creator.
-- * Jede Person wählt einmal ihre gewünschte Rolle (role_requests). Besucher gilt sofort.
-- * Sponsor und Creator sind Abzeichen (user_badges). Das Team bestätigt sie oder vergibt sie frei.
-- * Händler wird weiter nur über die Freigabe fürs Event (dealer_approvals, Haken in Odoo). Die Wahl „Händler“
--   ist nur ein Hinweis fürs Team und führt die Person zum Antrag unter /haendler.
-- Alle Tabellen sind für Clients gesperrt; Zugriff nur über die Funktionen unten.

create table if not exists public.role_requests (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role text not null check (role in ('visitor', 'dealer', 'sponsor', 'creator')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz
);

create table if not exists public.user_badges (
  user_id uuid not null references public.profiles (id) on delete cascade,
  badge text not null check (badge in ('sponsor', 'creator')),
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, badge)
);

alter table public.role_requests enable row level security;
alter table public.user_badges enable row level security;
revoke all on public.role_requests, public.user_badges from public, anon, authenticated;

-- Die eigene Wahl: null, solange noch nichts gewählt wurde
create or replace function public.my_role_request()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('role', r.role, 'status', r.status)
    from public.role_requests r
   where r.user_id = auth.uid();
$$;

-- Rolle wählen oder ändern. ok | invalid | decided (Sponsor/Creator wurde schon entschieden)
create or replace function public.role_request_save(p_role text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.role_requests%rowtype;
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and nickname is not null) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('visitor', 'dealer', 'sponsor', 'creator') then return 'invalid'; end if;
  select * into v_old from public.role_requests where user_id = auth.uid();
  if found and v_old.role in ('sponsor', 'creator') and v_old.status <> 'pending' and p_role <> v_old.role then
    return 'decided';
  end if;
  if found and v_old.role = p_role and v_old.status <> 'pending' then return 'ok'; end if;
  insert into public.role_requests (user_id, role, status)
  values (auth.uid(), p_role, case when p_role = 'visitor' then 'approved' else 'pending' end)
  on conflict (user_id) do update
    set role = excluded.role, status = excluded.status, created_at = now(), decided_by = null, decided_at = null;
  return 'ok';
end;
$$;

-- Team: offene Wünsche (Händler, Sponsor, Creator)
create or replace function public.team_role_requests()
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
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', r.user_id, 'nickname', p.nickname, 'role', r.role,
                                        'created_at', r.created_at) order by r.created_at)
      from public.role_requests r
      join public.profiles p on p.id = r.user_id
     where r.status = 'pending'
  ), '[]'::jsonb);
end;
$$;

-- Team: Wunsch bestätigen (true) oder ablehnen (false). Sponsor/Creator bekommt dabei das Abzeichen.
-- Händler: nur als erledigt markieren, die Freigabe für ein Event läuft über /team/haendler.
create or replace function public.team_role_decide(p_user uuid, p_approve boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
begin
  if not public.is_team() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_approve is null then return 'invalid'; end if;
  update public.role_requests
     set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now()
   where user_id = p_user and status = 'pending'
   returning role into v_role;
  if v_role is null then return 'invalid'; end if;
  if p_approve and v_role in ('sponsor', 'creator') then
    insert into public.user_badges (user_id, badge, granted_by) values (p_user, v_role, auth.uid())
    on conflict (user_id, badge) do nothing;
  end if;
  return 'ok';
end;
$$;

-- Team: Abzeichen frei vergeben oder entziehen, auch ohne Wunsch der Person
create or replace function public.team_badge_set(p_nickname text, p_badge text, p_on boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  if not public.is_team() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_on is null or p_badge not in ('sponsor', 'creator') then return 'invalid'; end if;
  select id into v_user from public.profiles where lower(nickname) = lower(p_nickname);
  if v_user is null then return 'unknown'; end if;
  if p_on then
    insert into public.user_badges (user_id, badge, granted_by) values (v_user, p_badge, auth.uid())
    on conflict (user_id, badge) do nothing;
  else
    delete from public.user_badges where user_id = v_user and badge = p_badge;
  end if;
  return 'ok';
end;
$$;

-- Team: wer hat welches Abzeichen
create or replace function public.team_badge_holders()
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
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'nickname', p.nickname, 'badge', b.badge)
                     order by b.badge, p.nickname)
      from public.user_badges b
      join public.profiles p on p.id = b.user_id
  ), '[]'::jsonb);
end;
$$;

-- Abzeichen im Profil: wie 20261213120000_haendlerkonten.sql, dazu „sponsor“ und „creator“
create or replace function public.profile_badges(p_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array_remove(array[
    case when p.role in ('team', 'admin') then 'team' end,
    case when exists (select 1 from public.user_badges b where b.user_id = p.id and b.badge = 'sponsor') then 'sponsor' end,
    case when exists (select 1 from public.user_badges b where b.user_id = p.id and b.badge = 'creator') then 'creator' end,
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

revoke all on function public.my_role_request() from public, anon;
revoke all on function public.role_request_save(text) from public, anon;
revoke all on function public.team_role_requests() from public, anon;
revoke all on function public.team_role_decide(uuid, boolean) from public, anon;
revoke all on function public.team_badge_set(text, text, boolean) from public, anon;
revoke all on function public.team_badge_holders() from public, anon;
grant execute on function public.my_role_request() to authenticated;
grant execute on function public.role_request_save(text) to authenticated;
grant execute on function public.team_role_requests() to authenticated;
grant execute on function public.team_role_decide(uuid, boolean) to authenticated;
grant execute on function public.team_badge_set(text, text, boolean) to authenticated;
grant execute on function public.team_badge_holders() to authenticated;
revoke execute on function public.profile_badges(uuid) from public;
