-- Sammlung und Binder: Bild aus der Kartendatenbank mitliefern.
-- Eigene Fotos sind seit dem Scan-Modus freiwillig. Ohne eigenes Foto zeigt die App dann das
-- Kartenbild aus der Kartendatenbank (card_image). Darf auch mehrmals laufen.

drop function if exists public.profile_collection(text, int, int);
create function public.profile_collection(p_nickname text, p_limit int default 600, p_offset int default 0)
returns table (
  id uuid,
  title text,
  title_auto boolean,
  tcg public.tcg,
  kind public.listing_kind,
  offer public.listing_offer,
  price_cents int,
  negotiable boolean,
  status public.listing_status,
  quantity smallint,
  card_name text,
  cover_photo_id uuid,
  owner_id uuid,
  binder_id uuid,
  pocket int,
  created_at timestamptz,
  total_count bigint,
  card_image text
)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.title, l.title_auto, l.tcg, l.kind, l.offer, l.price_cents, l.negotiable, l.status, l.quantity,
         l.card_name,
         (select ph.id from public.listing_photos ph where ph.listing_id = l.id order by ph.position limit 1),
         l.owner_id, l.binder_id, l.pocket, l.created_at,
         count(*) over (),
         l.card_image
    from public.profiles p
    join public.listings l on l.owner_id = p.id
   where lower(p.nickname) = lower(p_nickname)
     and l.status::text in ('collection', 'active', 'reserved')
     and public.can_view_profile(p.id)
     and public.binder_visible(l.binder_id)
   order by l.binder_id nulls last, l.pocket, l.created_at desc
   limit least(greatest(coalesce(p_limit, 600), 1), 1000)
  offset greatest(coalesce(p_offset, 0), 0);
$$;
revoke execute on function public.profile_collection(text, int, int) from public;
grant execute on function public.profile_collection(text, int, int) to anon, authenticated;
