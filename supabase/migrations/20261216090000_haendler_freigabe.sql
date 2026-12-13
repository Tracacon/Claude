-- Tracacon App: Händler nur nach Freigabe durch das Team.
-- Im SQL Editor von Supabase ausführen (nach 20261215120000_haendler_etiketten.sql). Darf auch mehrmals laufen.
--
-- Bisher wurde automatisch Händler, wer in der App dieselbe bestätigte E-Mail-Adresse hat wie eine
-- Anmeldung zum Termin in Odoo. Ab jetzt ist jeder zuerst Besucher. Händler wird man nur noch so:
--   1. Man beantragt es in der App („Händler werden beantragen“) und das Team gibt den Antrag frei, oder
--   2. das Team gibt jemanden in der Liste direkt frei (die passende Tischbuchung ist nur noch ein Hinweis), oder
--   3. man löst einen Einladungslink ein, den das Team persönlich verschickt hat.
-- Alle Händler-Vorteile (Händlerprofil, Stand im 3D-Rundgang, Etiketten, Challenge) hängen an der Freigabe.
-- Das Team kann eine Freigabe jederzeit zurücknehmen.
--
-- Wer beim ersten Ausführen schon Händler ist (Tischbuchung mit derselben E-Mail oder eingelöste Einladung),
-- bleibt freigegeben, damit kein Händler sein Profil verliert.

do $$
begin
  if to_regclass('public.dealer_approvals') is null then
    create table public.dealer_approvals (
      user_id    uuid not null references public.profiles (id) on delete cascade,
      event_id   uuid not null references public.events (id) on delete cascade,
      name       text not null check (length(trim(name)) between 1 and 120),
      note       text check (note is null or length(note) <= 300),
      status     text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
      source     text not null check (source in ('request', 'booking', 'invite')),
      created_at timestamptz not null default now(),
      decided_by uuid references public.profiles (id) on delete set null,
      decided_at timestamptz,
      primary key (user_id, event_id)
    );

    -- Einmalig: wer heute schon Händler ist, bleibt es
    insert into public.dealer_approvals (user_id, event_id, name, status, source, decided_at)
    select distinct on (x.user_id, x.event_id) x.user_id, x.event_id, x.name, 'approved', x.source, now()
      from (
        select u.id as user_id, b.event_id, b.name, 'booking' as source
          from public.dealer_bookings b
          join auth.users u on u.email_confirmed_at is not null and lower(u.email) = b.email
        union all
        select i.used_by, i.event_id, i.name, 'invite'
          from public.dealer_invites i
         where i.used_by is not null
      ) x
      join public.profiles p on p.id = x.user_id
     order by x.user_id, x.event_id, x.source
    on conflict do nothing;
  end if;
end;
$$;

create index if not exists dealer_approvals_event on public.dealer_approvals (event_id, status);
alter table public.dealer_approvals enable row level security;
revoke all on public.dealer_approvals from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Wer ist Händler auf welchem Termin? Nur noch, wer freigegeben ist.
-- (Alle Händler-Funktionen fragen hier nach: Profil, Shop, Etiketten, Challenge.)
-- ---------------------------------------------------------------------------
create or replace function public._dealer_events(p_user uuid)
returns table (event_id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select a.event_id, a.name
    from public.dealer_approvals a
   where a.user_id = p_user and a.status = 'approved';
$$;

-- Stände im 3D-Rundgang: nur freigegebene Händler
create or replace function public.event_stand_shops(p_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'nickname', p.nickname,
           'odoo_partner_id', (
             select b.odoo_partner_id
               from public.dealer_bookings b
               join auth.users u on u.id = x.user_id and u.email_confirmed_at is not null and lower(u.email) = b.email
              where b.event_id = p_event
           ),
           'stand_nr', (
             select c.stand_nr from public.dealer_challenge_entries c
              where c.event_id = p_event and c.user_id = x.user_id and c.status = 'approved'
           ),
           'shop_name', d.shop_name,
           'logo', case when d.logo_id is not null then d.user_id || '/' || d.logo_id || '.jpg' end,
           'listings', (select count(*) from public.listings l where l.owner_id = x.user_id and l.status = 'active')
         ) order by p.nickname), '[]'::jsonb)
    from (
      select a.user_id from public.dealer_approvals a where a.event_id = p_event and a.status = 'approved'
    ) x
    join public.profiles p on p.id = x.user_id
    left join public.dealer_profiles d on d.user_id = x.user_id
   where p.nickname is not null
     and public.can_view_profile(x.user_id)
     and exists (select 1 from public.events e where e.id = p_event and e.published);
$$;

revoke all on function public.event_stand_shops(uuid) from public;
grant execute on function public.event_stand_shops(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Einladungslink des Teams: gilt als Freigabe (das Team hat ihn persönlich verschickt)
-- ---------------------------------------------------------------------------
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
  insert into public.dealer_approvals (user_id, event_id, name, status, source, decided_by, decided_at)
  values (auth.uid(), i.event_id, i.name, 'approved', 'invite', i.created_by, now())
  on conflict (user_id, event_id) do update
    set status = 'approved', name = excluded.name, source = 'invite', decided_by = excluded.decided_by, decided_at = now();
  return 'ok';
end;
$$;

-- ---------------------------------------------------------------------------
-- Mitglied: Händler werden beantragen
-- ---------------------------------------------------------------------------
create or replace function public.dealer_request(p_event uuid, p_name text, p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := trim(coalesce(p_name, ''));
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_status text;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = v_user and nickname is not null) then
    raise exception 'onboarding_required' using errcode = '42501';
  end if;
  if length(v_name) not between 1 and 60 then return 'name'; end if;
  if length(v_note) > 300 then return 'note'; end if;
  if not exists (select 1 from public.events e where e.id = p_event and e.published and e.ends_at > now()) then
    return 'event';
  end if;
  select status into v_status from public.dealer_approvals where user_id = v_user and event_id = p_event;
  if v_status = 'approved' then return 'approved'; end if;
  if v_status = 'rejected' then return 'rejected'; end if;
  insert into public.dealer_approvals (user_id, event_id, name, note, status, source)
  values (v_user, p_event, v_name, v_note, 'pending', 'request')
  on conflict (user_id, event_id) do update set name = excluded.name, note = excluded.note;
  return 'ok';
end;
$$;

-- Eigene Anträge mit Stand (für die Händler-Seite)
create or replace function public.my_dealer_requests()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('event_id', e.id, 'event', e.name, 'name', a.name, 'status', a.status)
                            order by e.starts_at), '[]'::jsonb)
    from public.dealer_approvals a
    join public.events e on e.id = a.event_id
   where a.user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Team: Freigabe-Liste und Entscheidung
-- ---------------------------------------------------------------------------
-- Offene Anträge (alle Termine). „booking“ = Name der Tischbuchung mit derselben bestätigten E-Mail (nur Hinweis).
create or replace function public.team_dealer_requests()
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
    select jsonb_agg(jsonb_build_object(
             'user_id', a.user_id, 'event_id', a.event_id, 'event', e.name, 'nickname', p.nickname,
             'name', a.name, 'note', a.note, 'created_at', a.created_at,
             'booking', (select b.name from public.dealer_bookings b
                           join auth.users u on u.id = a.user_id and u.email_confirmed_at is not null and lower(u.email) = b.email
                          where b.event_id = a.event_id)
           ) order by a.created_at)
      from public.dealer_approvals a
      join public.events e on e.id = a.event_id
      join public.profiles p on p.id = a.user_id
     where a.status = 'pending'
  ), '[]'::jsonb);
end;
$$;

-- Team-Übersicht je Termin: Tischbuchungen mit passendem Konto und Stand der Freigabe,
-- Einladungslinks und alle entschiedenen Freigaben (ohne E-Mail-Adressen)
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
      select jsonb_agg(jsonb_build_object('name', b.name, 'nickname', p.nickname, 'odoo_partner_id', b.odoo_partner_id,
                                          'user_id', p.id, 'status', a.status) order by b.name)
        from public.dealer_bookings b
        left join auth.users u on lower(u.email) = b.email and u.email_confirmed_at is not null
        left join public.profiles p on p.id = u.id
        left join public.dealer_approvals a on a.user_id = p.id and a.event_id = b.event_id
       where b.event_id = p_event
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('code', i.code, 'name', i.name, 'nickname', p.nickname, 'created_at', i.created_at)
                       order by i.created_at desc)
        from public.dealer_invites i
        left join public.profiles p on p.id = i.used_by
       where i.event_id = p_event
    ), '[]'::jsonb),
    'approvals', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'name', a.name, 'nickname', p.nickname,
                                          'status', a.status, 'source', a.source) order by a.name)
        from public.dealer_approvals a
        join public.profiles p on p.id = a.user_id
       where a.event_id = p_event and a.status <> 'pending'
    ), '[]'::jsonb)
  );
end;
$$;

-- Team: freigeben (true) oder ablehnen bzw. Freigabe zurücknehmen (false).
-- Gibt es noch keinen Antrag, wird der Name aus der Tischbuchung mit derselben E-Mail übernommen.
create or replace function public.team_dealer_decide(p_user uuid, p_event uuid, p_approve boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if not public.is_team() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_approve is null then return 'invalid'; end if;
  update public.dealer_approvals
     set status = case when p_approve then 'approved' else 'rejected' end, decided_by = auth.uid(), decided_at = now()
   where user_id = p_user and event_id = p_event;
  if found then return 'ok'; end if;
  select b.name into v_name
    from public.dealer_bookings b
    join auth.users u on u.id = p_user and u.email_confirmed_at is not null and lower(u.email) = b.email
   where b.event_id = p_event;
  if v_name is null or not exists (select 1 from public.profiles where id = p_user) then return 'invalid'; end if;
  insert into public.dealer_approvals (user_id, event_id, name, status, source, decided_by, decided_at)
  values (p_user, p_event, v_name, case when p_approve then 'approved' else 'rejected' end, 'booking', auth.uid(), now());
  return 'ok';
end;
$$;

revoke all on function public.dealer_request(uuid, text, text) from public, anon;
revoke all on function public.my_dealer_requests() from public, anon;
revoke all on function public.team_dealer_requests() from public, anon;
revoke all on function public.team_dealer_decide(uuid, uuid, boolean) from public, anon;
grant execute on function public.dealer_request(uuid, text, text) to authenticated;
grant execute on function public.my_dealer_requests() to authenticated;
grant execute on function public.team_dealer_requests() to authenticated;
grant execute on function public.team_dealer_decide(uuid, uuid, boolean) to authenticated;
