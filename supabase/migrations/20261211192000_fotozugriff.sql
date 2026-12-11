-- Vor dem Veröffentlichen der App ausführen. Nach dem App-Test die
-- öffentlichen Altadressen mit supabase/rollout/fotos-privat-aktivieren.sql abschalten.

-- Die App und Supabase wenden dieselben Sichtbarkeitsregeln auf die Bilddateien an.
create or replace function public.can_read_app_photo(p_bucket text, p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_photo uuid;
begin
  if p_bucket is null or p_bucket not in ('listing-photos', 'post-photos')
     or p_path is null
     or p_path !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(_t)?\.jpg$' then
    return false;
  end if;
  v_owner := pg_catalog.split_part(p_path, '/', 1)::uuid;
  v_photo := substring(p_path from 38 for 36)::uuid;

  if v_owner = auth.uid() then return true; end if;
  if p_bucket = 'post-photos' then
    return exists (
      select 1 from public.post_photos ph join public.posts p on p.id = ph.post_id
      where ph.id = v_photo and p.author_id = v_owner and public.can_view_post(p.id)
    );
  end if;

  return exists (
    select 1 from public.listing_photos ph join public.listings l on l.id = ph.listing_id
    where ph.id = v_photo and l.owner_id = v_owner and ph.owner_id = v_owner
      and (
        public.is_team()
        or (
          not public.is_blocked_between(auth.uid(), v_owner)
          and (
            public.can_view_listing(l.id)
            or (l.status = 'done' and exists (
              select 1 from public.conversations c
              where c.listing_id = l.id and c.seller_id = v_owner and c.buyer_id = auth.uid()
            ))
          )
        )
      )
  ) or exists (
    select 1 from public.binders b
    where b.owner_id = v_owner and b.cover_image = v_photo
      and (public.is_team() or (
        public.binder_visible(b.id) and public.can_view_profile(v_owner)
        and not public.is_blocked_between(auth.uid(), v_owner)
      ))
  );
end;
$$;
revoke all on function public.can_read_app_photo(text, text) from public, anon, authenticated;
grant execute on function public.can_read_app_photo(text, text) to anon, authenticated;
grant select on storage.objects to anon;

drop policy if exists app_photos_read_visible on storage.objects;
create policy app_photos_read_visible on storage.objects
  for select to anon, authenticated
  using (bucket_id in ('listing-photos', 'post-photos') and public.can_read_app_photo(bucket_id, name));
