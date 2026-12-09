-- Beiträge für alle oder nur für Follower; Kartenbild für Inserate ohne eigenes Foto im Feed.
--
-- Bisher sah man im Feed nur Beiträge von Leuten, denen man folgt. Wer schon jemandem folgte, bekam
-- Beiträge anderer Mitglieder gar nicht mehr zu sehen. Jetzt wählt man beim Posten:
--   public    = alle sehen den Beitrag im Feed (Standard, auch für alle bisherigen Beiträge)
--   followers = nur Follower (und man selbst, Team)
-- Ein privates Profil (nur Follower) bleibt privat: dann sehen Beiträge ohnehin nur Follower.

alter table public.posts add column if not exists audience text not null default 'public'
  check (audience in ('public', 'followers'));

create or replace function public.can_view_post(p_post uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select (p.hidden_at is null or p.author_id = auth.uid() or public.is_team())
       and public.can_view_profile(p.author_id)
       and (auth.uid() is null or public.is_team() or not public.is_blocked_between(auth.uid(), p.author_id))
       and (p.audience = 'public' or p.author_id = auth.uid() or public.is_team()
            or exists (select 1 from public.follows f
                        where f.follower_id = auth.uid() and f.following_id = p.author_id and f.status = 'accepted'))
      from public.posts p
     where p.id = p_post), false);
$$;

create or replace function public.post_item(p_post uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'type', 'post',
    'id', p.id,
    'created_at', p.created_at,
    'sort_at', greatest(p.created_at, coalesce(p.highlighted_at, p.created_at)),
    'caption', p.caption,
    'highlighted', p.highlighted_at is not null and p.source = 'app',
    'hidden', p.hidden_at is not null,
    'source', p.source,
    'external_url', p.external_url,
    'is_video', p.is_video,
    'audience', p.audience,
    'author', jsonb_build_object('id', a.id, 'nickname', a.nickname, 'avatar_id', a.avatar_id, 'role', a.role),
    'photos', coalesce((select jsonb_agg(ph.id order by ph.position) from public.post_photos ph where ph.post_id = p.id), '[]'::jsonb),
    'like_count', (select count(*) from public.post_likes l where l.post_id = p.id),
    'comment_count', (select count(*) from public.post_comments c where c.post_id = p.id),
    'liked', exists (select 1 from public.post_likes l where l.post_id = p.id and l.user_id = auth.uid()),
    'is_mine', p.author_id = auth.uid()
  )
    from public.posts p
    join public.profiles a on a.id = p.author_id
   where p.id = p_post;
$$;

create or replace function public.listing_item(p_listing uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'type', 'listing',
    'id', l.id,
    'created_at', l.created_at,
    'sort_at', l.created_at,
    'title', l.title,
    'tcg', l.tcg,
    'kind', l.kind,
    'offer', l.offer,
    'price_cents', l.price_cents,
    'negotiable', l.negotiable,
    'city', l.city,
    'card_image', l.card_image,
    'author', jsonb_build_object('id', a.id, 'nickname', a.nickname, 'avatar_id',
                                 case when public.can_view_profile(a.id) then a.avatar_id end, 'role', a.role),
    'photos', coalesce((select jsonb_agg(ph.id order by ph.position) from public.listing_photos ph where ph.listing_id = l.id), '[]'::jsonb),
    'is_mine', l.owner_id = auth.uid()
  )
    from public.listings l
    join public.profiles a on a.id = l.owner_id
   where l.id = p_listing;
$$;

-- Feed: eigene, hervorgehobene, von Leuten, denen man folgt, und alle öffentlichen Beiträge.
-- Inserate wie bisher: neue Inserate von Leuten, denen man folgt (wer niemandem folgt: alle).
create or replace function public.feed(p_before timestamptz default null, p_limit int default 10)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_limit int := least(greatest(coalesce(p_limit, 10), 1), 30);
  v_before timestamptz := coalesce(p_before, 'infinity'::timestamptz);
  v_follows boolean;
begin
  v_follows := v_me is not null and exists (
    select 1 from public.follows f where f.follower_id = v_me and f.status = 'accepted');

  return coalesce((
    select jsonb_agg(item order by sort_at desc)
      from (
        select x.item, x.sort_at
          from (
            select public.post_item(p.id) as item,
                   greatest(p.created_at, coalesce(p.highlighted_at, p.created_at)) as sort_at
              from public.posts p
              join public.profiles a on a.id = p.author_id
             where p.hidden_at is null
               and (
                     p.author_id = v_me
                  or p.highlighted_at is not null
                  or exists (select 1 from public.follows f
                              where f.follower_id = v_me and f.following_id = p.author_id and f.status = 'accepted')
                  or (p.audience = 'public' and a.profile_visibility = 'public')
               )
               and public.can_view_post(p.id)
            union all
            select public.listing_item(l.id), l.created_at
              from public.listings l
              join public.profiles o on o.id = l.owner_id
             where l.status = 'active'
               and o.nickname is not null
               and l.owner_id is distinct from v_me
               and (v_me is null or not public.is_blocked_between(v_me, l.owner_id))
               and (
                     not v_follows
                  or exists (select 1 from public.follows f
                              where f.follower_id = v_me and f.following_id = l.owner_id and f.status = 'accepted')
               )
          ) x
         where x.sort_at < v_before
         order by x.sort_at desc
         limit v_limit
      ) page
  ), '[]'::jsonb);
end;
$$;

create or replace function public.profile_posts(p_nickname text, p_limit int default 60, p_offset int default 0)
returns table (id uuid, author_id uuid, cover_photo_id uuid, photo_count bigint, like_count bigint, comment_count bigint, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.author_id,
         (select ph.id from public.post_photos ph where ph.post_id = p.id order by ph.position limit 1),
         (select count(*) from public.post_photos ph where ph.post_id = p.id),
         (select count(*) from public.post_likes l where l.post_id = p.id),
         (select count(*) from public.post_comments c where c.post_id = p.id),
         p.created_at
    from public.profiles pr
    join public.posts p on p.author_id = pr.id
   where lower(pr.nickname) = lower(p_nickname)
     and public.can_view_post(p.id)
   order by p.created_at desc
   limit least(greatest(coalesce(p_limit, 60), 1), 120)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

create or replace function public.explore_posts(p_limit int default 30, p_offset int default 0)
returns table (id uuid, author_id uuid, cover_photo_id uuid, photo_count bigint, like_count bigint, comment_count bigint, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.author_id,
         (select ph.id from public.post_photos ph where ph.post_id = p.id order by ph.position limit 1),
         (select count(*) from public.post_photos ph where ph.post_id = p.id),
         (select count(*) from public.post_likes l where l.post_id = p.id),
         (select count(*) from public.post_comments c where c.post_id = p.id),
         p.created_at
    from public.posts p
    join public.profiles a on a.id = p.author_id
   where p.hidden_at is null
     and ((a.profile_visibility = 'public' and p.audience = 'public') or p.highlighted_at is not null)
     and public.can_view_post(p.id)
   order by (p.highlighted_at is not null) desc, p.created_at desc
   limit least(greatest(coalesce(p_limit, 30), 1), 60)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

-- Beitrag anlegen, mit Wahl „alle“ oder „nur Follower“
drop function if exists public.create_post(text, uuid[]);
create function public.create_post(p_caption text, p_photos uuid[], p_audience text default 'public')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
  v_n int := coalesce(array_length(p_photos, 1), 0);
  i int;
begin
  if v_me is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles where id = v_me and nickname is not null) then
    raise exception 'onboarding_required' using errcode = '42501';
  end if;
  if coalesce(p_audience, 'public') not in ('public', 'followers') then
    raise exception 'invalid_audience' using errcode = '22023';
  end if;
  if v_n < 1 then
    raise exception 'photo_required' using errcode = '22023';
  end if;
  if v_n > 10 or (select count(distinct x) from unnest(p_photos) x) <> v_n then
    raise exception 'too_many_photos' using errcode = '22023';
  end if;
  if char_length(coalesce(p_caption, '')) > 2200 then
    raise exception 'caption_too_long' using errcode = '22023';
  end if;
  if (select count(*) from public.posts where author_id = v_me and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;
  for i in 1 .. v_n loop
    if not exists (
      select 1 from storage.objects o
       where o.bucket_id = 'post-photos'
         and o.name = v_me::text || '/' || p_photos[i]::text || '.jpg'
         and (o.owner = v_me or o.owner_id = v_me::text)
    ) or exists (select 1 from public.post_photos where id = p_photos[i]) then
      raise exception 'photo_missing' using errcode = '22023';
    end if;
  end loop;

  insert into public.posts (author_id, caption, audience)
  values (v_me, btrim(coalesce(p_caption, '')), coalesce(p_audience, 'public')) returning id into v_id;
  insert into public.post_photos (id, post_id, position)
  select p_photos[g], v_id, g - 1 from generate_series(1, v_n) g;
  return v_id;
end;
$$;
revoke execute on function public.create_post(text, uuid[], text) from public, anon;
grant execute on function public.create_post(text, uuid[], text) to authenticated;
