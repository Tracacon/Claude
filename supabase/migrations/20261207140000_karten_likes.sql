-- Karten liken: Wer durch einen Binder (oder den Marktplatz) blättert, kann einzelnen Karten
-- ein Herz geben. Die Besitzerin sieht, wie viele Herzen eine Karte hat, und bekommt eine
-- Benachrichtigung. Darf auch mehrmals laufen.

create table if not exists public.listing_likes (
  listing_id uuid not null references public.listings (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (listing_id, user_id)
);
create index if not exists listing_likes_user_idx on public.listing_likes (user_id, created_at desc);

-- Zugriff nur über die Funktionen unten
alter table public.listing_likes enable row level security;
revoke all on public.listing_likes from anon, authenticated;

alter type public.notification_kind add value if not exists 'card_like';

-- Darf die angemeldete Person diese Karte sehen? (wie die Regel für Inserate)
create or replace function public.can_view_listing(p_listing uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.listings l
     where l.id = p_listing
       and l.status::text in ('collection', 'active', 'reserved')
       and (l.owner_id = auth.uid()
            or (l.status::text in ('active', 'reserved') and not public.is_blocked_between(auth.uid(), l.owner_id))
            or (l.status::text = 'collection' and public.can_view_profile(l.owner_id) and public.binder_visible(l.binder_id)))
  );
$$;
revoke execute on function public.can_view_listing(uuid) from public, anon, authenticated;

-- Herz an- oder abschalten. Gibt den neuen Zustand zurück: {liked, count}.
create or replace function public.toggle_listing_like(p_listing uuid)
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
  select owner_id into v_owner from public.listings where id = p_listing;
  if v_owner is null or not public.can_view_listing(p_listing) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_owner = v_me then
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  if public.is_blocked_between(v_me, v_owner) then
    raise exception 'blocked' using errcode = '42501';
  end if;

  if exists (select 1 from public.listing_likes where listing_id = p_listing and user_id = v_me) then
    delete from public.listing_likes where listing_id = p_listing and user_id = v_me;
    -- Noch ungelesene Benachrichtigung wieder einsammeln
    delete from public.notifications
     where user_id = v_owner and actor_id = v_me and listing_id = p_listing
       and kind::text = 'card_like' and read_at is null;
    v_liked := false;
  else
    if (select count(*) from public.listing_likes where user_id = v_me and created_at > now() - interval '1 hour') >= 300 then
      raise exception 'rate_limited' using errcode = '54000';
    end if;
    insert into public.listing_likes (listing_id, user_id) values (p_listing, v_me);
    -- Pro Person und Karte nur eine Benachrichtigung, auch nach Weg- und Wiederklicken
    if not exists (select 1 from public.notifications
                    where user_id = v_owner and actor_id = v_me and listing_id = p_listing and kind::text = 'card_like') then
      insert into public.notifications (user_id, actor_id, kind, listing_id)
      values (v_owner, v_me, 'card_like', p_listing);
    end if;
    v_liked := true;
  end if;

  return jsonb_build_object(
    'liked', v_liked,
    'count', (select count(*) from public.listing_likes k where k.listing_id = p_listing)
  );
end;
$$;
revoke execute on function public.toggle_listing_like(uuid) from public, anon;
grant execute on function public.toggle_listing_like(uuid) to authenticated;

-- Herzen für mehrere Karten auf einmal (eine Binderseite oder ein ganzer Binder).
-- Gezählt werden nur Herzen von Personen, die nicht blockiert sind.
create or replace function public.listing_like_state(p_listings uuid[])
returns table (listing_id uuid, like_count bigint, liked boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id,
         (select count(*) from public.listing_likes k
           where k.listing_id = l.id and not public.is_blocked_between(k.user_id, l.owner_id)),
         exists (select 1 from public.listing_likes k where k.listing_id = l.id and k.user_id = auth.uid())
    from public.listings l
   where l.id = any ((coalesce(p_listings, '{}'::uuid[]))[1:1000])
     and public.can_view_listing(l.id);
$$;
revoke execute on function public.listing_like_state(uuid[]) from public;
grant execute on function public.listing_like_state(uuid[]) to anon, authenticated;
