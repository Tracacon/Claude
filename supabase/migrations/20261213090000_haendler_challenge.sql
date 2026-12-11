-- Tracacon App: Händler-Challenge (Abzeichen bei jedem teilnehmenden Händler holen).
-- Im SQL Editor von Supabase ausführen (nach 20261212120000_event_pass_station_entry.sql). Darf auch mehrmals laufen.
--
-- Ablauf:
--   1. Ein Händler meldet sich in der App für einen Termin an: Standnummer, Bild (rund ausgeschnitten),
--      Zustimmung. Das unbeschnittene Originalbild wird zusätzlich als Vorlage für die Legetrick-Charaktere
--      abgelegt (privater Speicher, nur das Team sieht es).
--   2. Das Team gibt die Anmeldung frei. Dabei entsteht automatisch eine Messe-Station (QR-Code für den Stand).
--   3. Eingecheckte Besucher scannen den QR-Code am Stand und sammeln so die Händler. Wer alle hat,
--      bekommt das Abzeichen „Händler-Challenge“ im Profil.
-- Händler, die nicht mitmachen, kommen in der Challenge nicht vor.

-- ---------------------------------------------------------------------------
-- Bilder
-- ---------------------------------------------------------------------------
-- Rundes Charakterbild für den Hallenplan: öffentlich lesbar (zufälliger Dateiname), nur in den eigenen Ordner hochladen
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('haendler-challenge', 'haendler-challenge', true, 1048576, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Originalbild als Vorlage für die Legetrick-Charaktere: nicht öffentlich, nur Händler selbst und Team
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('haendler-vorlagen', 'haendler-vorlagen', false, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "haendler_bilder_upload_own_folder" on storage.objects;
create policy "haendler_bilder_upload_own_folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('haendler-challenge', 'haendler-vorlagen')
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
  );

drop policy if exists "haendler_bilder_delete_own_folder" on storage.objects;
create policy "haendler_bilder_delete_own_folder"
  on storage.objects for delete
  to authenticated
  using (bucket_id in ('haendler-challenge', 'haendler-vorlagen') and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "haendler_vorlagen_read" on storage.objects;
create policy "haendler_vorlagen_read"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'haendler-vorlagen' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_team()));

-- ---------------------------------------------------------------------------
-- Anmeldungen
-- ---------------------------------------------------------------------------
create table if not exists public.dealer_challenge_entries (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  stand_nr     integer not null check (stand_nr between 1 and 999),
  display_name text not null check (length(trim(display_name)) between 1 and 40),
  avatar_id    uuid not null,
  template_id  uuid not null,
  consent_at   timestamptz not null default now(),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  station_id   uuid references public.event_stations (id) on delete set null,
  reviewed_by  uuid references public.profiles (id) on delete set null,
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now(),
  unique (event_id, user_id)
);
-- Ein Stand hat höchstens einen freigegebenen Charakter
create unique index if not exists dealer_challenge_stand_approved
  on public.dealer_challenge_entries (event_id, stand_nr) where status = 'approved';
create unique index if not exists dealer_challenge_station
  on public.dealer_challenge_entries (station_id) where station_id is not null;

-- Wer die Challenge geschafft hat (bleibt bestehen, auch wenn später noch Händler dazukommen)
create table if not exists public.dealer_challenge_done (
  event_id   uuid not null references public.events (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

alter table public.dealer_challenge_entries enable row level security;
alter table public.dealer_challenge_done enable row level security;
revoke all on public.dealer_challenge_entries from anon, authenticated;
revoke all on public.dealer_challenge_done from anon, authenticated;
-- Lesen nur über die Funktionen unten; das Team darf die Tabellen direkt ansehen
grant select on public.dealer_challenge_entries, public.dealer_challenge_done to authenticated;
drop policy if exists "dealer_challenge_entries_team" on public.dealer_challenge_entries;
create policy "dealer_challenge_entries_team" on public.dealer_challenge_entries for select to authenticated
  using (public.is_team());
drop policy if exists "dealer_challenge_done_team" on public.dealer_challenge_done;
create policy "dealer_challenge_done_team" on public.dealer_challenge_done for select to authenticated
  using (public.is_team());

-- ---------------------------------------------------------------------------
-- Händler: anmelden, Stand ansehen, zurückziehen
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
  if p_consent is distinct from true then return 'consent'; end if;
  if p_stand is null or p_stand not between 1 and 999 then return 'stand'; end if;
  if length(v_name) not between 1 and 40 then return 'name'; end if;
  if not exists (select 1 from public.events e where e.id = p_event and e.published and e.ends_at > now()) then
    return 'event';
  end if;
  -- Beide Bilder müssen im eigenen Ordner liegen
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
    -- Neue Angaben müssen wieder freigegeben werden; der QR-Code wirkt bis dahin nicht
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

-- Eigene Anmeldung (für die Anmeldeseite)
create or replace function public.dealer_challenge_mine(p_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'stand_nr', d.stand_nr, 'display_name', d.display_name, 'status', d.status,
    'avatar', d.user_id || '/' || d.avatar_id || '.jpg', 'template', d.user_id || '/' || d.template_id || '.jpg'
  )
  from public.dealer_challenge_entries d
  where d.event_id = p_event and d.user_id = auth.uid();
$$;

-- Teilnahme zurückziehen. Gibt die Bildpfade zurück, damit die App die Bilder löschen kann.
create or replace function public.dealer_challenge_withdraw(p_event uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.dealer_challenge_entries;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  delete from public.dealer_challenge_entries where event_id = p_event and user_id = auth.uid() returning * into d;
  if d.id is null then return null; end if;
  if d.station_id is not null then
    update public.event_stations set active = false where id = d.station_id;
  end if;
  return jsonb_build_object('avatar', d.user_id || '/' || d.avatar_id || '.jpg', 'template', d.user_id || '/' || d.template_id || '.jpg');
end;
$$;

-- ---------------------------------------------------------------------------
-- Team: Anmeldungen freigeben oder ablehnen
-- ---------------------------------------------------------------------------
create or replace function public.dealer_challenge_review(p_entry uuid, p_approve boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.dealer_challenge_entries;
  e public.events;
  v_station uuid;
begin
  if not public.is_team() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into d from public.dealer_challenge_entries where id = p_entry for update;
  if not found then return 'gone'; end if;
  select * into e from public.events where id = d.event_id;

  if not coalesce(p_approve, false) then
    if d.station_id is not null then
      update public.event_stations set active = false where id = d.station_id;
    end if;
    update public.dealer_challenge_entries set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now() where id = d.id;
    return 'ok';
  end if;

  if exists (select 1 from public.dealer_challenge_entries
              where event_id = d.event_id and stand_nr = d.stand_nr and status = 'approved' and id <> d.id) then
    return 'stand_taken';
  end if;
  v_station := d.station_id;
  if v_station is null or not exists (select 1 from public.event_stations where id = v_station) then
    -- Die Station gilt nur am Messetag (eine Stunde vorher bis zum Ende)
    insert into public.event_stations (name, opens_at, closes_at)
    values (left('Händler-Challenge · Stand ' || d.stand_nr || ' · ' || d.display_name, 60),
            e.starts_at - interval '1 hour', e.ends_at)
    returning id into v_station;
  else
    update public.event_stations
       set name = left('Händler-Challenge · Stand ' || d.stand_nr || ' · ' || d.display_name, 60), active = true
     where id = v_station;
  end if;
  update public.dealer_challenge_entries
     set status = 'approved', station_id = v_station, reviewed_by = auth.uid(), reviewed_at = now()
   where id = d.id;
  return 'ok';
end;
$$;

-- ---------------------------------------------------------------------------
-- Besucher: teilnehmende Händler und eigener Fortschritt
-- ---------------------------------------------------------------------------
-- Öffentlich: freigegebene Händler eines Termins mit Bild; angemeldet zusätzlich, wen man schon hat
create or replace function public.dealer_challenge_board(p_event uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'dealers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'stand_nr', d.stand_nr,
               'name', d.display_name,
               'avatar', d.user_id || '/' || d.avatar_id || '.jpg',
               'done', c.user_id is not null
             ) order by d.stand_nr)
        from public.dealer_challenge_entries d
        left join public.event_station_claims c on c.station_id = d.station_id and c.user_id = auth.uid()
       where d.event_id = p_event and d.status = 'approved'
    ), '[]'::jsonb),
    'complete', exists (select 1 from public.dealer_challenge_done x where x.event_id = p_event and x.user_id = auth.uid())
  );
$$;

-- Nach dem Scan: gehört die Station zur Händler-Challenge? Dann Fortschritt zeigen.
create or replace function public.dealer_challenge_progress(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('event_id', d.event_id, 'stand_nr', d.stand_nr, 'name', d.display_name)
         || public.dealer_challenge_board(d.event_id)
    from public.event_stations s
    join public.dealer_challenge_entries d on d.station_id = s.id and d.status = 'approved'
   where s.code = lower(trim(coalesce(p_code, '')))
     and auth.uid() is not null;
$$;

-- ---------------------------------------------------------------------------
-- Regeln beim Einlösen einer Händler-Station
-- ---------------------------------------------------------------------------
-- Nur eingecheckte Besucher (Check-in am Eingang oder erster Scan im Messepass) bekommen das Abzeichen
create or replace function public._dealer_challenge_claim_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event uuid;
begin
  select d.event_id into v_event from public.dealer_challenge_entries d
   where d.station_id = new.station_id and d.status = 'approved';
  if v_event is not null
     and not exists (select 1 from public.checkins c where c.event_id = v_event and c.user_id = new.user_id) then
    raise exception 'not_checked_in' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Alle Händler gesammelt? Dann ist die Challenge geschafft.
create or replace function public._dealer_challenge_claim_done()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event uuid;
begin
  select d.event_id into v_event from public.dealer_challenge_entries d
   where d.station_id = new.station_id and d.status = 'approved';
  if v_event is null then return null; end if;
  if not exists (
    select 1 from public.dealer_challenge_entries d
     where d.event_id = v_event and d.status = 'approved'
       and not exists (select 1 from public.event_station_claims c where c.station_id = d.station_id and c.user_id = new.user_id)
  ) then
    insert into public.dealer_challenge_done (event_id, user_id) values (v_event, new.user_id) on conflict do nothing;
  end if;
  return null;
end;
$$;

drop trigger if exists dealer_challenge_claim_check on public.event_station_claims;
create trigger dealer_challenge_claim_check before insert on public.event_station_claims
  for each row execute function public._dealer_challenge_claim_check();
drop trigger if exists dealer_challenge_claim_done on public.event_station_claims;
create trigger dealer_challenge_claim_done after insert on public.event_station_claims
  for each row execute function public._dealer_challenge_claim_done();

-- ---------------------------------------------------------------------------
-- Abzeichen im Profil: wie in 20261212090000_messe_stationen.sql, dazu „Händler-Challenge geschafft“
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
revoke all on function public.dealer_challenge_apply(uuid, integer, text, uuid, uuid, boolean) from public, anon;
grant execute on function public.dealer_challenge_apply(uuid, integer, text, uuid, uuid, boolean) to authenticated;
revoke all on function public.dealer_challenge_mine(uuid) from public, anon;
grant execute on function public.dealer_challenge_mine(uuid) to authenticated;
revoke all on function public.dealer_challenge_withdraw(uuid) from public, anon;
grant execute on function public.dealer_challenge_withdraw(uuid) to authenticated;
revoke all on function public.dealer_challenge_review(uuid, boolean) from public, anon;
grant execute on function public.dealer_challenge_review(uuid, boolean) to authenticated;
revoke all on function public.dealer_challenge_board(uuid) from public;
grant execute on function public.dealer_challenge_board(uuid) to anon, authenticated;
revoke all on function public.dealer_challenge_progress(text) from public, anon;
grant execute on function public.dealer_challenge_progress(text) to authenticated;
revoke all on function public._dealer_challenge_claim_check() from public, anon, authenticated;
revoke all on function public._dealer_challenge_claim_done() from public, anon, authenticated;
revoke execute on function public.profile_badges(uuid) from public;
