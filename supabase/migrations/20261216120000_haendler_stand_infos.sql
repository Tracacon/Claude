-- Tracacon App: Hallenplan mit Händlerleiste.
-- Im SQL Editor von Supabase ausführen (nach 20261216090000_haendler_freigabe.sql). Darf auch mehrmals laufen.
--
-- Unter dem Hallenplan eines Termins steht eine Leiste mit allen Händlern. Beim gewählten Händler klappt auf,
-- was er mitbringt, woher er kommt und wo sein Shop ist. Dafür:
--   1. zwei neue freiwillige Angaben im Händlerprofil: Ort und Shop-Adresse,
--   2. eine Lese-Funktion, die je freigegebenem Händlerkonto eines Termins die selbst gepflegten Angaben liefert.
-- Es kommt nur heraus, was der Händler selbst eingetragen hat und was im Profil ohnehin sichtbar ist:
-- nur veröffentlichte Termine, nur Profile, die der Betrachter sehen darf. Keine E-Mail-Adressen, keine Buchungsnamen.

alter table public.dealer_profiles add column if not exists city text;
alter table public.dealer_profiles add column if not exists shop_address text;
alter table public.dealer_profiles drop constraint if exists dealer_profiles_city_check;
alter table public.dealer_profiles add constraint dealer_profiles_city_check check (city is null or length(city) <= 60);
alter table public.dealer_profiles drop constraint if exists dealer_profiles_shop_address_check;
alter table public.dealer_profiles add constraint dealer_profiles_shop_address_check check (shop_address is null or length(shop_address) <= 120);

-- Ort und Shop-Adresse speichern (beides freiwillig, leer = entfernen).
-- Antwort: 'ok', 'not_dealer', 'no_profile' (erst Shop-Name speichern), 'city', 'address'.
create or replace function public.dealer_profile_place_save(p_city text, p_address text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_city text := nullif(trim(coalesce(p_city, '')), '');
  v_address text := nullif(trim(coalesce(p_address, '')), '');
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public._dealer_events(v_user)) then return 'not_dealer'; end if;
  if length(v_city) > 60 then return 'city'; end if;
  if length(v_address) > 120 then return 'address'; end if;
  update public.dealer_profiles set city = v_city, shop_address = v_address, updated_at = now() where user_id = v_user;
  if not found then return 'no_profile'; end if;
  return 'ok';
end;
$$;

revoke all on function public.dealer_profile_place_save(text, text) from public, anon;
grant execute on function public.dealer_profile_place_save(text, text) to authenticated;

-- Eigene Angaben für das Formular
create or replace function public.dealer_profile_place()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('city', d.city, 'shop_address', d.shop_address)
    from public.dealer_profiles d
   where d.user_id = auth.uid();
$$;

revoke all on function public.dealer_profile_place() from public, anon;
grant execute on function public.dealer_profile_place() to authenticated;

-- Händlerleiste unter dem Hallenplan: je freigegebenem Händlerkonto des Termins die selbst gepflegten Angaben.
-- Spiele, Warenarten und Text kommen aus „Das bringe ich mit“ für diesen Termin, sonst aus dem Händlerprofil.
create or replace function public.event_stand_infos(p_event uuid)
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
           'listings', (select count(*) from public.listings l where l.owner_id = x.user_id and l.status = 'active'),
           'about', d.about,
           'link_url', d.link_url,
           'city', d.city,
           'shop_address', d.shop_address,
           'tcgs', coalesce(case when o.user_id is not null and cardinality(o.tcgs) > 0 then o.tcgs end, d.tcgs, '{}'),
           'products', coalesce(case when o.user_id is not null and cardinality(o.products) > 0 then o.products end, d.products, '{}'),
           'note', o.note
         ) order by p.nickname), '[]'::jsonb)
    from (
      select a.user_id from public.dealer_approvals a where a.event_id = p_event and a.status = 'approved'
    ) x
    join public.profiles p on p.id = x.user_id
    left join public.dealer_profiles d on d.user_id = x.user_id
    left join public.dealer_event_offers o on o.event_id = p_event and o.user_id = x.user_id
   where p.nickname is not null
     and public.can_view_profile(x.user_id)
     and exists (select 1 from public.events e where e.id = p_event and e.published);
$$;

revoke all on function public.event_stand_infos(uuid) from public;
grant execute on function public.event_stand_infos(uuid) to anon, authenticated;
