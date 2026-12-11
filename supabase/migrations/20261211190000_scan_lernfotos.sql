-- Tracacon App: Der Scanner lernt aus bestätigten Fotos der Mitglieder (nur mit Zustimmung).
-- Im SQL Editor von Supabase ausführen (nach 20261211120000_scan_guthaben.sql). Darf auch mehrmals laufen.
--
-- Ablauf:
--   1. Wer zustimmt (scan_learning_consent), von dem speichert der Scan-Modus das Kartenfoto, aber nur, wenn der
--      Bildvergleich unsicher war (Speicher „scan-lernfotos“, privat). Sichere Scans bringen dem Scanner nichts Neues.
--   2. Legt das Mitglied die Karte in die Sammlung, ist sie bestätigt (confirm_scan_learning_photos).
--   3. Ein nächtlicher GitHub-Ablauf (scripts/scan-lernen) nimmt verlässliche Fotos in den Kartenkatalog auf und
--      löscht danach das Foto. Im Katalog bleiben nur der Fingerabdruck (768 Zahlen) und ein winziges Graustufenbild
--      (40 × 56 Punkte) der Karte. Nicht bestätigte Fotos löscht er nach 3 Tagen, nicht verlässliche nach 14 Tagen.
--   4. Widerruf (oder Konto gelöscht): Der nächste Lauf entfernt Fotos und Katalogeinträge dieses Mitglieds.

-- --------------------------------------------------------------------------------------------------------------------
-- Zustimmung (eigene Tabelle, damit andere Mitglieder sie nicht im Profil sehen)
-- --------------------------------------------------------------------------------------------------------------------
create table if not exists public.scan_learning_consent (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  allowed    boolean not null,
  decided_at timestamptz not null default now()
);
alter table public.scan_learning_consent enable row level security;
revoke all on public.scan_learning_consent from anon, authenticated;

-- --------------------------------------------------------------------------------------------------------------------
-- Fotos und was mit ihnen passiert
-- --------------------------------------------------------------------------------------------------------------------
create table if not exists public.scan_learning_photos (
  id           uuid primary key default gen_random_uuid(),
  -- Konto gelöscht: null, der nächste Lauf räumt auf
  user_id      uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  -- Pfad im Speicher „scan-lernfotos“; null, sobald das Foto gelöscht ist
  photo        text check (photo is null or length(photo) <= 120),
  -- Was der Scanner gefunden hat (Kartenkennungen wie „sv03.5-199“): die vordersten Karten des Bildvergleichs
  -- und die erste Karte der KI-Lesung (null = nicht gelesen)
  image_cards  text[] not null default '{}' check (cardinality(image_cards) <= 5),
  image_sure   boolean not null default false,
  reading_card text check (reading_card is null or length(reading_card) <= 64),
  -- Was das Mitglied in die Sammlung gelegt hat
  card_id      text check (card_id is null or length(card_id) <= 64),
  card_lang    text check (card_lang is null or length(card_lang) <= 8),
  confirmed_at timestamptz,
  -- neu = wartet; gelernt = im Katalog (Foto gelöscht); entfernen = Widerruf, wird beim nächsten Lauf gelöscht
  status       text not null default 'neu' check (status in ('neu', 'gelernt', 'entfernen')),
  -- Kennung im Kartenkatalog (Cloudflare Vectorize), sobald gelernt
  vector_id    text check (vector_id is null or length(vector_id) <= 64),
  learned_at   timestamptz
);
create index if not exists scan_learning_photos_user_idx on public.scan_learning_photos (user_id);
create index if not exists scan_learning_photos_card_idx on public.scan_learning_photos (card_id) where card_id is not null;
alter table public.scan_learning_photos enable row level security;
revoke all on public.scan_learning_photos from anon, authenticated;

-- --------------------------------------------------------------------------------------------------------------------
-- Speicher für die Fotos: privat, nur JPEG bis 2,5 MB, jedes Mitglied nur in den eigenen Ordner und nur mit Zustimmung.
-- Lesen und Löschen nur mit dem geheimen Schlüssel (nächtlicher Ablauf).
-- --------------------------------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('scan-lernfotos', 'scan-lernfotos', false, 2621440, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Hat das Mitglied zugestimmt? (Hilfsfunktion für die Speicher-Regel: Mitglieder dürfen die Tabelle nicht lesen)
create or replace function public._scan_learning_allowed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select c.allowed from public.scan_learning_consent c where c.user_id = auth.uid()), false);
$$;
revoke execute on function public._scan_learning_allowed() from public, anon;
grant execute on function public._scan_learning_allowed() to authenticated;

drop policy if exists "scan_lernfotos_insert_own" on storage.objects;
create policy "scan_lernfotos_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'scan-lernfotos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ '^[0-9a-f-]{36}/[a-z0-9]{12,32}\.jpg$'
    and public._scan_learning_allowed()
  );

-- --------------------------------------------------------------------------------------------------------------------
-- Funktionen für Mitglieder
-- --------------------------------------------------------------------------------------------------------------------

-- Meine Zustimmung: true, false oder null (noch nicht gefragt)
create or replace function public.my_scan_learning()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select c.allowed from public.scan_learning_consent c where c.user_id = auth.uid();
$$;
revoke execute on function public.my_scan_learning() from public, anon;
grant execute on function public.my_scan_learning() to authenticated;

-- Zustimmen oder widerrufen. Beim Widerruf werden alle Fotos und Katalogeinträge beim nächsten Lauf entfernt.
create or replace function public.set_scan_learning(p_allowed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid() and nickname is not null) then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_allowed is null then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  insert into public.scan_learning_consent (user_id, allowed, decided_at)
  values (auth.uid(), p_allowed, now())
  on conflict (user_id) do update set allowed = excluded.allowed, decided_at = excluded.decided_at;
  if not p_allowed then
    update public.scan_learning_photos set status = 'entfernen' where user_id = auth.uid() and status <> 'entfernen';
  end if;
end;
$$;
revoke execute on function public.set_scan_learning(boolean) from public, anon;
grant execute on function public.set_scan_learning(boolean) to authenticated;

-- Gespeichertes Foto anmelden (Server direkt nach dem Hochladen). Gibt die Kennung zurück.
create or replace function public.register_scan_learning_photo(
  p_photo text, p_image_cards text[], p_image_sure boolean, p_reading_card text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.scan_learning_consent c where c.user_id = auth.uid() and c.allowed) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_photo is null or p_photo !~ ('^' || auth.uid()::text || '/[a-z0-9]{12,32}\.jpg$')
     or cardinality(coalesce(p_image_cards, '{}')) > 5
     or exists (select 1 from unnest(coalesce(p_image_cards, '{}')) x where x is null or length(x) > 64)
     or length(coalesce(p_reading_card, '')) > 64 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  -- Schutz vor Missbrauch: höchstens 500 neue Fotos je Mitglied und Tag
  if (select count(*) from public.scan_learning_photos where user_id = auth.uid() and created_at > now() - interval '1 day') >= 500 then
    raise exception 'scan_limit_reached' using errcode = 'P0001';
  end if;
  insert into public.scan_learning_photos (user_id, photo, image_cards, image_sure, reading_card)
  values (auth.uid(), p_photo, coalesce(p_image_cards, '{}'), coalesce(p_image_sure, false), nullif(p_reading_card, ''))
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.register_scan_learning_photo(text, text[], boolean, text) from public, anon;
grant execute on function public.register_scan_learning_photo(text, text[], boolean, text) to authenticated;

-- Karten wurden in die Sammlung gelegt: Welche Karte war auf welchem Foto? p_items: [{id, card, lang}, …]
-- Nur eigene, noch nicht bestätigte Fotos. Gibt die Zahl der bestätigten Fotos zurück.
create or replace function public.confirm_scan_learning_photos(p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 300 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  with items as (
    select distinct on (x.id) x.id, x.card, x.lang
      from jsonb_to_recordset(p_items) as x (id uuid, card text, lang text)
     where x.id is not null and x.card is not null and length(x.card) between 1 and 64 and length(coalesce(x.lang, '')) <= 8
  )
  update public.scan_learning_photos p
     set card_id = i.card, card_lang = nullif(i.lang, ''), confirmed_at = now()
    from items i
   where p.id = i.id and p.user_id = auth.uid() and p.status = 'neu' and p.card_id is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.confirm_scan_learning_photos(jsonb) from public, anon;
grant execute on function public.confirm_scan_learning_photos(jsonb) to authenticated;

-- --------------------------------------------------------------------------------------------------------------------
-- Funktionen für den nächtlichen Ablauf (nur geheimer Schlüssel)
-- --------------------------------------------------------------------------------------------------------------------

-- Alle Fotos, um die sich der Lauf kümmern muss: wartende, zu entfernende und die Zahl gelernter Fotos je Karte
create or replace function public.scan_learning_job()
returns table (
  id uuid, user_id uuid, created_at timestamptz, photo text, image_cards text[], image_sure boolean,
  reading_card text, card_id text, card_lang text, confirmed_at timestamptz, status text, vector_id text, allowed boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.user_id, p.created_at, p.photo, p.image_cards, p.image_sure, p.reading_card, p.card_id, p.card_lang,
         p.confirmed_at, p.status, p.vector_id, coalesce(c.allowed, false)
    from public.scan_learning_photos p
    left join public.scan_learning_consent c on c.user_id = p.user_id
   order by p.created_at
   limit 20000;
$$;
revoke all on function public.scan_learning_job() from public, anon, authenticated;
grant execute on function public.scan_learning_job() to service_role;

-- Ergebnis des Laufs eintragen. p_learned: [{id, vector_id}] (Foto gelöscht, im Katalog); p_deleted: Kennungen,
-- deren Foto und Katalogeintrag entfernt sind (Eintrag wird gelöscht)
create or replace function public.scan_learning_done(p_learned jsonb, p_deleted uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_learned is not null and jsonb_typeof(p_learned) = 'array' then
    update public.scan_learning_photos p
       -- Kennung immer eintragen (auch wenn inzwischen widerrufen), damit der nächste Lauf den Eintrag findet
       set status = case when p.status = 'neu' then 'gelernt' else p.status end,
           vector_id = x.vector_id, learned_at = now(), photo = null
      from jsonb_to_recordset(p_learned) as x (id uuid, vector_id text)
     where p.id = x.id and length(x.vector_id) <= 64;
  end if;
  if p_deleted is not null then
    delete from public.scan_learning_photos where id = any (p_deleted);
  end if;
end;
$$;
revoke all on function public.scan_learning_done(jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.scan_learning_done(jsonb, uuid[]) to service_role;
