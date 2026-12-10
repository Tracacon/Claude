-- Binder liken: Wer den Binder eines anderen Mitglieds ansieht, kann ihm als Ganzes ein Herz geben
-- (einzelne Karten im Binder lassen sich schon seit 20261207140000_karten_likes.sql liken).
-- Die Besitzerin sieht die Anzahl und bekommt eine Benachrichtigung. Darf auch mehrmals laufen.

create table if not exists public.binder_likes (
  binder_id  uuid not null references public.binders (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (binder_id, user_id)
);
create index if not exists binder_likes_user_idx on public.binder_likes (user_id, created_at desc);
alter table public.binder_likes enable row level security;
revoke all on public.binder_likes from anon, authenticated;

alter type public.notification_kind add value if not exists 'binder_like';
alter table public.notifications add column if not exists binder_id uuid references public.binders (id) on delete cascade;

-- Herz für einen Binder an- oder abschalten. Gibt {liked, count} zurück.
create or replace function public.toggle_binder_like(p_binder uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me    uuid := auth.uid();
  v_owner uuid;
  v_liked boolean;
begin
  if v_me is null or not exists (select 1 from public.profiles where id = v_me and nickname is not null) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select owner_id into v_owner from public.binders where id = p_binder;
  if v_owner is null or not public.binder_visible(p_binder) or not public.can_view_profile(v_owner) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_owner = v_me then
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  if public.is_blocked_between(v_me, v_owner) then
    raise exception 'blocked' using errcode = '42501';
  end if;

  if exists (select 1 from public.binder_likes where binder_id = p_binder and user_id = v_me) then
    delete from public.binder_likes where binder_id = p_binder and user_id = v_me;
    delete from public.notifications
     where user_id = v_owner and actor_id = v_me and binder_id = p_binder
       and kind::text = 'binder_like' and read_at is null;
    v_liked := false;
  else
    if (select count(*) from public.binder_likes where user_id = v_me and created_at > now() - interval '1 hour') >= 100 then
      raise exception 'rate_limited' using errcode = '54000';
    end if;
    insert into public.binder_likes (binder_id, user_id) values (p_binder, v_me);
    -- Pro Person und Binder nur eine Benachrichtigung, auch nach Weg- und Wiederklicken
    if not exists (select 1 from public.notifications
                    where user_id = v_owner and actor_id = v_me and binder_id = p_binder and kind::text = 'binder_like') then
      insert into public.notifications (user_id, actor_id, kind, binder_id)
      values (v_owner, v_me, 'binder_like', p_binder);
    end if;
    v_liked := true;
  end if;

  return jsonb_build_object(
    'liked', v_liked,
    'count', (select count(*) from public.binder_likes k where k.binder_id = p_binder)
  );
end;
$$;
revoke execute on function public.toggle_binder_like(uuid) from public, anon;
grant execute on function public.toggle_binder_like(uuid) to authenticated;

-- Herzen für mehrere Binder (Regal im Profil, Binderseite). Blockierte zählen nicht mit.
create or replace function public.binder_like_state(p_binders uuid[])
returns table (binder_id uuid, like_count bigint, liked boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id,
         (select count(*) from public.binder_likes k
           where k.binder_id = b.id and not public.is_blocked_between(k.user_id, b.owner_id)),
         exists (select 1 from public.binder_likes k where k.binder_id = b.id and k.user_id = auth.uid())
    from public.binders b
   where b.id = any ((coalesce(p_binders, '{}'::uuid[]))[1:200])
     and public.binder_visible(b.id)
     and public.can_view_profile(b.owner_id);
$$;
revoke execute on function public.binder_like_state(uuid[]) from public;
grant execute on function public.binder_like_state(uuid[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Benachrichtigungen und Handy-Mitteilungen: Binder mitgeben
-- (sonst unverändert gegenüber 20261206130000_suchauftrag.sql)
-- ---------------------------------------------------------------------------
create or replace function public.my_notifications(p_limit int default 50)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x.item order by x.created_at desc), '[]'::jsonb)
    from (
      select n.created_at,
             jsonb_build_object(
               'id', n.id,
               'kind', n.kind,
               'created_at', n.created_at,
               'read', n.read_at is not null,
               'actor', jsonb_build_object(
                 'id', a.id,
                 'nickname', a.nickname,
                 'avatar_id', case when public.can_view_profile(a.id) then a.avatar_id end),
               'post_id', n.post_id,
               'post_author_id', p.author_id,
               'post_cover_id', (select ph.id from public.post_photos ph where ph.post_id = n.post_id order by ph.position limit 1),
               'comment', left(c.body, 120),
               'listing_id', n.listing_id,
               'listing_title', l.title,
               'listing_owner_id', l.owner_id,
               'listing_cover_id', (select lp.id from public.listing_photos lp where lp.listing_id = n.listing_id order by lp.position limit 1),
               'search_query', ss.query,
               'binder_id', n.binder_id,
               'binder_name', bd.name,
               'binder_owner_nickname', bo.nickname,
               'my_follow', (select f.status::text from public.follows f where f.follower_id = auth.uid() and f.following_id = a.id),
               'request_open', n.kind = 'follow_request'
                 and exists (select 1 from public.follows f where f.follower_id = a.id and f.following_id = auth.uid() and f.status = 'pending')
             ) as item
        from public.notifications n
        join public.profiles a on a.id = n.actor_id and a.nickname is not null
        left join public.posts p on p.id = n.post_id
        left join public.post_comments c on c.id = n.comment_id
        left join public.listings l on l.id = n.listing_id
        left join public.saved_searches ss on ss.id = n.saved_search_id
        left join public.binders bd on bd.id = n.binder_id
        left join public.profiles bo on bo.id = bd.owner_id
       where n.user_id = auth.uid()
         and not public.is_blocked_between(auth.uid(), n.actor_id)
       order by n.created_at desc
       limit least(greatest(coalesce(p_limit, 50), 1), 100)
    ) x;
$$;

create or replace function public.claim_push(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_items jsonb;
begin
  with claimed as (
    update public.notifications n
       set pushed_at = now()
     where n.user_id = p_user
       and n.pushed_at is null
       and n.read_at is null
       and n.created_at > now() - interval '15 minutes'
    returning n.id, n.kind, n.actor_id, n.post_id, n.comment_id, n.listing_id, n.saved_search_id, n.binder_id, n.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', c.kind,
           'actor', a.nickname,
           'post_id', c.post_id,
           'listing_id', c.listing_id,
           'listing_title', left(l.title, 60),
           'search_query', left(ss.query, 40),
           'binder_id', c.binder_id,
           'binder_name', left(bd.name, 40),
           'binder_owner_nickname', bo.nickname,
           'comment', left(pc.body, 100)) order by c.created_at), '[]'::jsonb)
    into v_items
    from claimed c
    join public.profiles a on a.id = c.actor_id
    left join public.post_comments pc on pc.id = c.comment_id
    left join public.listings l on l.id = c.listing_id
    left join public.saved_searches ss on ss.id = c.saved_search_id
    left join public.binders bd on bd.id = c.binder_id
    left join public.profiles bo on bo.id = bd.owner_id;

  return jsonb_build_object(
    'items', v_items,
    'locale', (select locale from public.profiles where id = p_user),
    'subscriptions', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                                 from public.push_subscriptions s where s.user_id = p_user), '[]'::jsonb));
end;
$$;

revoke execute on function public.claim_push(uuid) from public, anon, authenticated;
revoke execute on function public.my_notifications(int) from public, anon;
grant execute on function public.my_notifications(int) to authenticated;
grant execute on function public.claim_push(uuid) to service_role;
