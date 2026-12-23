-- Ein Binder-Beitrag enthält kein kopiertes Foto, sondern den aktuellen Binder.
-- Der Beitrag folgt immer zusätzlich der Sichtbarkeit des Binders; beim Löschen
-- des Binders verschwindet auch sein Verweis mitsamt Likes und Kommentaren.
begin;

alter table public.posts add column if not exists binder_id uuid references public.binders(id) on delete cascade;
create index if not exists posts_binder_id_idx on public.posts(binder_id) where binder_id is not null;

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
       and (p.binder_id is null or public.binder_visible(p.binder_id))
       and (auth.uid() is null or public.is_team() or not public.is_blocked_between(auth.uid(), p.author_id))
       and (p.audience = 'public' or p.author_id = auth.uid() or public.is_team()
            or exists (select 1 from public.follows f
                        where f.follower_id = auth.uid() and f.following_id = p.author_id and f.status = 'accepted'))
      from public.posts p
     where p.id = p_post), false);
$$;

-- Nur schon sichtbare Beiträge dürfen eine Binder-Vorschau liefern.
create or replace function public.binder_post_preview(p_post uuid)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', b.id, 'name', b.name, 'color', b.color, 'effect', b.effect,
    'visibility', b.visibility, 'cover_image', b.cover_image
  )
  from public.posts p join public.binders b on b.id = p.binder_id and b.owner_id = p.author_id
  where p.id = p_post and public.can_view_post(p.id);
$$;
revoke execute on function public.binder_post_preview(uuid) from public, anon, authenticated;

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
    'binder', case when p.binder_id is not null then public.binder_post_preview(p.id) end,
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

-- Raster-RPCs behalten ihr bisheriges Rückgabeformat. Ergänze Vorschauen
-- nur für die bereits geladenen Post-IDs, ohne Rechte zu erweitern.
create or replace function public.post_binder_previews(p_ids uuid[])
returns table(post_id uuid, binder jsonb)
language sql stable security definer
set search_path = ''
as $$
  select p.id, public.binder_post_preview(p.id)
  from public.posts p
  where p.id in (select unnest(p_ids[1:120]))
    and p.binder_id is not null
    and public.can_view_post(p.id);
$$;
revoke execute on function public.post_binder_previews(uuid[]) from public;
grant execute on function public.post_binder_previews(uuid[]) to anon, authenticated;

-- Kein fremder/privater Binder; die Sichtbarkeit des Beitrags ist maximal
-- die des Binders und Profils. Die Foto-Regeln für normale Beiträge bleiben.
create or replace function public.create_binder_post(p_binder uuid, p_caption text, p_audience text default 'public')
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
  v_visibility text;
  v_profile_visibility text;
  v_audience text := coalesce(p_audience, 'public');
begin
  if v_me is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select profile_visibility into v_profile_visibility
  from public.profiles where id=v_me and nickname is not null;
  if not found then raise exception 'onboarding_required' using errcode = '42501'; end if;
  if v_audience not in ('public', 'followers') then raise exception 'invalid_audience' using errcode = '22023'; end if;
  if char_length(coalesce(p_caption, '')) > 2200 then raise exception 'caption_too_long' using errcode = '22023'; end if;
  select visibility into v_visibility from public.binders where id=p_binder and owner_id=v_me for share;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_visibility='private' then raise exception 'binder_private' using errcode = '22023'; end if;
  if v_visibility='followers' or v_profile_visibility='followers' then v_audience := 'followers'; end if;
  if (select count(*) from public.posts where author_id=v_me and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'rate_limited' using errcode = '54000';
  end if;
  insert into public.posts (author_id, caption, audience, binder_id)
  values (v_me, btrim(coalesce(p_caption,'')), v_audience, p_binder)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.create_binder_post(uuid,text,text) from public, anon;
grant execute on function public.create_binder_post(uuid,text,text) to authenticated;

-- Auch der Profilzähler führt keine fremden, unsichtbar gewordenen Binder-Beiträge auf.
create or replace function public.get_profile(p_nickname text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.profiles;
  v_can boolean;
  v_me uuid := auth.uid();
begin
  select * into p from public.profiles where lower(nickname) = lower(p_nickname) and nickname is not null;
  if p.id is null then
    return null;
  end if;
  v_can := public.can_view_profile(p.id);
  return jsonb_build_object(
    'id', p.id,
    'nickname', p.nickname,
    'role', p.role,
    'member_since', p.created_at,
    'is_me', p.id = v_me,
    'can_view', v_can,
    'visibility', p.profile_visibility,
    'avatar_id', case when v_can then p.avatar_id end,
    'bio', case when v_can then p.bio end,
    'city', case when v_can then p.city end,
    'website', case when v_can then p.website end,
    'website2', case when v_can then p.website2 end,
    'instagram', case when v_can then p.instagram end,
    'post_count', (select count(*) from public.posts po where po.author_id = p.id and po.hidden_at is null
      and (po.binder_id is null or public.can_view_post(po.id))),
    'listing_count', (select count(*) from public.listings l where l.owner_id = p.id and l.status in ('active', 'reserved')),
    'follower_count', (select count(*) from public.follows f where f.following_id = p.id and f.status = 'accepted'),
    'following_count', (select count(*) from public.follows f where f.follower_id = p.id and f.status = 'accepted'),
    'my_follow', coalesce((select f.status::text from public.follows f where f.follower_id = v_me and f.following_id = p.id), 'none'),
    'follows_me', exists (select 1 from public.follows f where f.follower_id = p.id and f.following_id = v_me and f.status = 'accepted'),
    'blocked', v_me is not null and public.is_blocked_between(v_me, p.id),
    'badges', to_jsonb(public.profile_badges(p.id)),
    'followed_by', case when v_me is null or v_me = p.id then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('nickname', x.nickname, 'id', x.id,
                                          'avatar_id', case when public.can_view_profile(x.id) then x.avatar_id end))
        from (select o.id, o.nickname, o.avatar_id
                from public.follows mine
                join public.follows theirs on theirs.follower_id = mine.following_id
                                          and theirs.following_id = p.id and theirs.status = 'accepted'
                join public.profiles o on o.id = mine.following_id
               where mine.follower_id = v_me and mine.status = 'accepted'
               order by theirs.accepted_at desc nulls last
               limit 3) x), '[]'::jsonb) end,
    'followed_by_count', case when v_me is null or v_me = p.id then 0 else (
      select count(*) from public.follows mine
        join public.follows theirs on theirs.follower_id = mine.following_id
                                  and theirs.following_id = p.id and theirs.status = 'accepted'
       where mine.follower_id = v_me and mine.status = 'accepted') end
  );
end;
$$;

commit;
