-- Tracacon App: Händlerprofil zum Selbstgestalten.
-- Im SQL Editor von Supabase ausführen (nach 20261214090000_haendlerprofil.sql). Darf auch mehrmals laufen.
--
-- Händler können in der App
--   1. ihr Logo hochladen, Shop-Name, Beschreibung, Link und Sortiment pflegen (gilt für das ganze Profil),
--   2. für jede Messe einzeln festlegen, was sie mitbringen (Spiele, Art der Ware, kurzer Text).
-- Nur wer Händler ist (Tischbuchung auf tracacon.de mit derselben E-Mail-Adresse oder Einladung des Teams),
-- darf speichern; „Das bringe ich mit“ nur für eigene Messen. Lesen dürfen alle, die das Profil sehen dürfen.

-- ---------------------------------------------------------------------------
-- Logo: öffentlich lesbar (zufälliger Dateiname), nur in den eigenen Ordner hochladen
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('haendler-logos', 'haendler-logos', true, 1048576, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "haendler_logos_upload_own_folder" on storage.objects;
create policy "haendler_logos_upload_own_folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'haendler-logos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
  );

drop policy if exists "haendler_logos_delete_own_folder" on storage.objects;
create policy "haendler_logos_delete_own_folder"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'haendler-logos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------------
-- Tabellen (nur über die Funktionen unten erreichbar)
-- ---------------------------------------------------------------------------
create table if not exists public.dealer_profiles (
  user_id    uuid primary key references public.profiles (id) on delete cascade,
  shop_name  text not null check (length(trim(shop_name)) between 1 and 60),
  about      text check (about is null or length(about) <= 300),
  link_url   text check (link_url is null or (link_url ~* '^https://[^\s]+$' and length(link_url) <= 200)),
  logo_id    uuid,
  tcgs       text[] not null default '{}',
  products   text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table public.dealer_profiles enable row level security;
revoke all on public.dealer_profiles from anon, authenticated;

create table if not exists public.dealer_event_offers (
  event_id   uuid not null references public.events (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  tcgs       text[] not null default '{}',
  products   text[] not null default '{}',
  note       text check (note is null or length(note) <= 300),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table public.dealer_event_offers enable row level security;
revoke all on public.dealer_event_offers from anon, authenticated;

-- Nur bekannte Spiele und Warenarten, ohne Doppelte, in fester Reihenfolge
create or replace function public._dealer_clean_tags(p text[], p_allowed text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(a order by ord), '{}')
    from unnest(p_allowed) with ordinality as t(a, ord)
   where a = any(coalesce(p, '{}'));
$$;

-- ---------------------------------------------------------------------------
-- Speichern
-- ---------------------------------------------------------------------------
-- Antwort: 'ok', 'not_dealer', 'name', 'about', 'link', 'logo'. p_logo = null lässt das bisherige Logo stehen.
create or replace function public.dealer_profile_save(
  p_shop_name text, p_about text, p_link text, p_tcgs text[], p_products text[], p_logo uuid, p_remove_logo boolean default false
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := trim(coalesce(p_shop_name, ''));
  v_about text := nullif(trim(coalesce(p_about, '')), '');
  v_link text := nullif(trim(coalesce(p_link, '')), '');
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public._dealer_events(v_user)) then return 'not_dealer'; end if;
  if length(v_name) not between 1 and 60 then return 'name'; end if;
  if length(v_about) > 300 then return 'about'; end if;
  if v_link is not null and (v_link !~* '^https://[^\s]+$' or length(v_link) > 200) then return 'link'; end if;
  if p_logo is not null and not exists (
       select 1 from storage.objects o where o.bucket_id = 'haendler-logos' and o.name = v_user || '/' || p_logo || '.jpg') then
    return 'logo';
  end if;
  insert into public.dealer_profiles as d (user_id, shop_name, about, link_url, logo_id, tcgs, products)
  values (v_user, v_name, v_about, v_link, case when p_remove_logo then null else p_logo end,
          public._dealer_clean_tags(p_tcgs, array['pokemon','onepiece','lorcana','magic','yugioh','dragonball','digimon','riftbound','cyberpunk']),
          public._dealer_clean_tags(p_products, array['singles','sealed','graded']))
  on conflict (user_id) do update
    set shop_name = excluded.shop_name, about = excluded.about, link_url = excluded.link_url,
        logo_id = case when p_remove_logo then null else coalesce(excluded.logo_id, d.logo_id) end,
        tcgs = excluded.tcgs, products = excluded.products, updated_at = now();
  return 'ok';
end;
$$;

-- „Das bringe ich mit“ für eine eigene Messe. Antwort: 'ok', 'not_dealer', 'note'. Alles leer = Eintrag entfernen.
create or replace function public.dealer_event_offer_save(p_event uuid, p_tcgs text[], p_products text[], p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_tcgs text[] := public._dealer_clean_tags(p_tcgs, array['pokemon','onepiece','lorcana','magic','yugioh','dragonball','digimon','riftbound','cyberpunk']);
  v_products text[] := public._dealer_clean_tags(p_products, array['singles','sealed','graded']);
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not public.is_dealer_for(p_event) then return 'not_dealer'; end if;
  if length(v_note) > 300 then return 'note'; end if;
  if v_note is null and cardinality(v_tcgs) = 0 and cardinality(v_products) = 0 then
    delete from public.dealer_event_offers where event_id = p_event and user_id = v_user;
    return 'ok';
  end if;
  insert into public.dealer_event_offers (event_id, user_id, tcgs, products, note)
  values (p_event, v_user, v_tcgs, v_products, v_note)
  on conflict (event_id, user_id) do update
    set tcgs = excluded.tcgs, products = excluded.products, note = excluded.note, updated_at = now();
  return 'ok';
end;
$$;

-- ---------------------------------------------------------------------------
-- Lesen
-- ---------------------------------------------------------------------------
-- Selbst gepflegte Shop-Angaben (null, solange der Händler nichts gespeichert hat)
create or replace function public.profile_dealer_shop(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('shop_name', d.shop_name, 'about', d.about, 'link_url', d.link_url,
                            'logo', case when d.logo_id is not null then d.user_id || '/' || d.logo_id || '.jpg' end,
                            'tcgs', to_jsonb(d.tcgs), 'products', to_jsonb(d.products))
    from public.dealer_profiles d
   where d.user_id = p_id and public.can_view_profile(p_id)
     and exists (select 1 from public._dealer_events(p_id));
$$;

-- Messen des Händlers wie bisher, dazu Titelbild des Termins und „Das bringe ich mit“
create or replace function public.profile_dealer_overview(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'event_id', e.id,
           'event', e.name,
           'starts_at', e.starts_at,
           'ends_at', e.ends_at,
           'venue', e.venue,
           'city', e.city,
           'website_url', e.website_url,
           'cover_url', case when e.details->>'cover_url' ~* '^https://' then e.details->>'cover_url' end,
           'published', e.published,
           'name', d.name,
           'odoo_partner_id', (
             select b.odoo_partner_id
               from public.dealer_bookings b
               join auth.users u on u.id = p_id and u.email_confirmed_at is not null and lower(u.email) = b.email
              where b.event_id = e.id
           ),
           'shop', (
             select x from jsonb_array_elements(case when jsonb_typeof(e.details->'dealers') = 'array' then e.details->'dealers' else '[]'::jsonb end) x
              where lower(trim(x->>'name')) = lower(trim(d.name))
              limit 1
           ),
           'offer', (
             select jsonb_build_object('tcgs', to_jsonb(o.tcgs), 'products', to_jsonb(o.products), 'note', o.note)
               from public.dealer_event_offers o
              where o.event_id = e.id and o.user_id = p_id
           ),
           'challenge', (
             select jsonb_build_object(
                      'status', c.status,
                      'stand_nr', c.stand_nr,
                      'display_name', c.display_name,
                      'avatar', c.user_id || '/' || c.avatar_id || '.jpg',
                      'claims', case when v.own then (select count(*) from public.event_station_claims s where s.station_id = c.station_id) end
                    )
               from public.dealer_challenge_entries c
              where c.event_id = e.id and c.user_id = p_id and (c.status = 'approved' or v.own)
           )
         ) order by e.starts_at desc), '[]'::jsonb)
    from (select distinct on (event_id) event_id, name from public._dealer_events(p_id)) d
    join public.events e on e.id = d.event_id
   cross join lateral (select (auth.uid() = p_id or public.is_team()) as own) v
   where public.can_view_profile(p_id)
     and (e.published or v.own);
$$;

-- ---------------------------------------------------------------------------
-- Ausführungsrechte
-- ---------------------------------------------------------------------------
revoke all on function public._dealer_clean_tags(text[], text[]) from public, anon, authenticated;
revoke all on function public.dealer_profile_save(text, text, text, text[], text[], uuid, boolean) from public, anon;
grant execute on function public.dealer_profile_save(text, text, text, text[], text[], uuid, boolean) to authenticated;
revoke all on function public.dealer_event_offer_save(uuid, text[], text[], text) from public, anon;
grant execute on function public.dealer_event_offer_save(uuid, text[], text[], text) to authenticated;
revoke all on function public.profile_dealer_shop(uuid) from public;
grant execute on function public.profile_dealer_shop(uuid) to anon, authenticated;
revoke all on function public.profile_dealer_overview(uuid) from public;
grant execute on function public.profile_dealer_overview(uuid) to anon, authenticated;
