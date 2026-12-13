-- Tracacon App: Händlerstände im 3D-Rundgang.
-- Im SQL Editor von Supabase ausführen (nach 20261214150000_haendler_ansicht_team.sql). Darf auch mehrmals laufen.
--
-- Der Rundgang zeigt an jedem Stand, welcher Händler dort steht, und führt mit einem Klick in dessen Shop
-- in der App (Reiter „Inserate“ im Profil). Diese Lese-Funktion liefert dafür je Händlerkonto eines Termins:
-- Mitgliedsname, selbst gepflegter Shop-Name und Logo, Zahl der aktiven Inserate und woran der Stand zu
-- erkennen ist (Odoo-Kontakt der Tischbuchung oder Standnummer des freigegebenen Challenge-Charakters).
-- Es kommt nur heraus, was im Profil ohnehin sichtbar ist: nur veröffentlichte Termine, nur Profile,
-- die der Betrachter sehen darf. E-Mail-Adressen und Buchungsnamen werden nicht ausgegeben.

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
      select u.id as user_id
        from public.dealer_bookings b
        join auth.users u on u.email_confirmed_at is not null and lower(u.email) = b.email
       where b.event_id = p_event
      union
      select i.used_by from public.dealer_invites i where i.event_id = p_event and i.used_by is not null
    ) x
    join public.profiles p on p.id = x.user_id
    left join public.dealer_profiles d on d.user_id = x.user_id
   where p.nickname is not null
     and public.can_view_profile(x.user_id)
     and exists (select 1 from public.events e where e.id = p_event and e.published);
$$;

revoke all on function public.event_stand_shops(uuid) from public;
grant execute on function public.event_stand_shops(uuid) to anon, authenticated;
