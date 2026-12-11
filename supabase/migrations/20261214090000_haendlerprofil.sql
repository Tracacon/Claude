-- Tracacon App: richtiges Händlerprofil.
-- Im SQL Editor von Supabase ausführen (nach 20261213150000_haendler_stand_aus_odoo.sql). Darf auch mehrmals laufen.
--
-- Liefert für den neuen Reiter „Händler“ im Profil alle Messen, auf denen jemand ausstellt (kommende und vergangene):
-- Ort, Buchungsname, Odoo-Kontakt (daraus macht die App die Standnummer), das öffentliche Händlerprofil von
-- tracacon.de (nur wenn der Händler der Veröffentlichung zugestimmt hat) und die Teilnahme an der Händler-Challenge.
-- Öffentlich sichtbar ist nur ein freigegebener Challenge-Charakter. Den Anmeldestatus und wie viele Besucher am
-- Stand ein Abzeichen geholt haben, sieht nur der Händler selbst (und das Team).
-- E-Mail-Adressen verlassen die Datenbank nie.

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
           'published', e.published,
           'name', d.name,
           'odoo_partner_id', (
             select b.odoo_partner_id
               from public.dealer_bookings b
               join auth.users u on u.id = p_id and u.email_confirmed_at is not null and lower(u.email) = b.email
              where b.event_id = e.id
           ),
           -- Öffentliches Händlerprofil aus Odoo (steht nur mit Zustimmung in events.details)
           'shop', (
             select x from jsonb_array_elements(case when jsonb_typeof(e.details->'dealers') = 'array' then e.details->'dealers' else '[]'::jsonb end) x
              where lower(trim(x->>'name')) = lower(trim(d.name))
              limit 1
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

revoke all on function public.profile_dealer_overview(uuid) from public;
grant execute on function public.profile_dealer_overview(uuid) to anon, authenticated;
