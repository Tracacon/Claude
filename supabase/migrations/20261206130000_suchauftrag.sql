-- Suchauftrag: Mitglieder speichern eine Marktplatz-Suche (z. B. „Glurak“, optional mit Spiel, Art,
-- Angebot und Höchstpreis). Sobald ein passendes Inserat aktiv wird – neu eingestellt, aus der Sammlung
-- freigegeben oder so geändert, dass es jetzt passt –, bekommt die Person eine Benachrichtigung
-- (und über die App eine Mitteilung aufs Handy). Jedes Inserat meldet sich pro Suchauftrag nur einmal.

-- ---------------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------------
create table public.saved_searches (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  query      text not null check (char_length(btrim(query)) between 2 and 100),
  tcg        public.tcg,
  kind       public.listing_kind,
  offer      public.listing_offer,
  max_cents  integer check (max_cents is null or max_cents between 0 and 10000000),
  created_at timestamptz not null default now()
);
create index saved_searches_user_idx on public.saved_searches (user_id, created_at desc);
-- Dieselbe Suche nicht doppelt
create unique index saved_searches_once on public.saved_searches
  (user_id, lower(btrim(query)), tcg, kind, offer, max_cents) nulls not distinct;

-- Welche Inserate zu einem Suchauftrag schon gemeldet (oder beim Anlegen schon da) waren
create table public.saved_search_hits (
  search_id  uuid not null references public.saved_searches (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (search_id, listing_id)
);
create index saved_search_hits_listing_idx on public.saved_search_hits (listing_id);

alter table public.saved_searches enable row level security;
alter table public.saved_search_hits enable row level security;
-- Nur über die Funktionen unten lesbar und änderbar
revoke all on public.saved_searches from anon, authenticated;
revoke all on public.saved_search_hits from anon, authenticated;

-- Benachrichtigung „Neu für deinen Suchauftrag …“
alter type public.notification_kind add value if not exists 'search_match';
alter table public.notifications
  add column saved_search_id uuid references public.saved_searches (id) on delete cascade;

-- ---------------------------------------------------------------------------
-- Passt ein Inserat zu einem Suchauftrag? Dieselben Regeln wie die Suche im Marktplatz.
-- ---------------------------------------------------------------------------
create function public._search_matches(l public.listings, s public.saved_searches)
returns boolean
language sql
stable
set search_path = ''
as $$
  select (s.tcg is null or l.tcg = s.tcg)
     and (s.kind is null or l.kind = s.kind)
     and (s.offer is null
          or l.offer = s.offer
          or (s.offer in ('sell', 'trade') and l.offer = 'sell_or_trade'))
     and (s.max_cents is null or l.price_cents <= s.max_cents)
     and (l.search @@ websearch_to_tsquery('german', btrim(s.query))
          or l.title ilike '%' || replace(replace(replace(btrim(s.query), '\', '\\'), '%', '\%'), '_', '\_') || '%');
$$;

-- ---------------------------------------------------------------------------
-- Abgleich: läuft, sobald ein Inserat aktiv ist und sich etwas Suchbares ändert
-- ---------------------------------------------------------------------------
create function public.notify_search_matches()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  with candidates as (
    select s.id, s.user_id
      from public.saved_searches s
     where s.user_id <> new.owner_id
       and public._search_matches(new, s)
       and not public.is_blocked_between(s.user_id, new.owner_id)
       and not exists (select 1 from public.saved_search_hits h where h.search_id = s.id and h.listing_id = new.id)
  ),
  hits as (
    insert into public.saved_search_hits (search_id, listing_id)
    select c.id, new.id from candidates c
    on conflict do nothing
    returning search_id
  ),
  -- Pro Person höchstens eine Benachrichtigung je Inserat, auch wenn mehrere Aufträge passen
  per_user as (
    select distinct on (c.user_id) c.user_id, c.id as search_id
      from candidates c join hits h on h.search_id = c.id
     order by c.user_id, c.id
  )
  insert into public.notifications (user_id, actor_id, kind, listing_id, saved_search_id)
  select p.user_id, new.owner_id, 'search_match', new.id, p.search_id
    from per_user p
   -- Bremse gegen Flut: höchstens 30 solcher Benachrichtigungen pro Person und Stunde
   where (select count(*) from public.notifications n
           where n.user_id = p.user_id and n.kind::text = 'search_match'
             and n.created_at > now() - interval '1 hour') < 30
     and not exists (select 1 from public.notifications n
                      where n.user_id = p.user_id and n.listing_id = new.id and n.kind::text = 'search_match');
  return null;
end;
$$;

create trigger listings_search_match
  after insert or update of status, title, description, tcg, kind, offer, price_cents, grading,
                            card_name, card_name_en, card_set, card_number
  on public.listings
  for each row
  when (new.status = 'active')
  execute function public.notify_search_matches();

-- ---------------------------------------------------------------------------
-- Funktionen für die App
-- ---------------------------------------------------------------------------

-- Suchauftrag anlegen. Inserate, die jetzt schon passen, zählen als bekannt (die sieht man ja gerade).
create function public.create_saved_search(
  p_query     text,
  p_tcg       public.tcg default null,
  p_kind      public.listing_kind default null,
  p_offer     public.listing_offer default null,
  p_max_cents int default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
  v_q  text := btrim(coalesce(p_query, ''));
begin
  if v_me is null or not exists (select 1 from public.profiles where id = v_me and nickname is not null) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if char_length(v_q) < 2 or char_length(v_q) > 100 then
    raise exception 'search_query_invalid' using errcode = '22023';
  end if;

  select s.id into v_id from public.saved_searches s
   where s.user_id = v_me and lower(btrim(s.query)) = lower(v_q)
     and s.tcg is not distinct from p_tcg and s.kind is not distinct from p_kind
     and s.offer is not distinct from p_offer and s.max_cents is not distinct from p_max_cents;
  if v_id is not null then
    return v_id;
  end if;

  if (select count(*) from public.saved_searches where user_id = v_me) >= 10 then
    raise exception 'too_many_searches' using errcode = '54000';
  end if;

  insert into public.saved_searches (user_id, query, tcg, kind, offer, max_cents)
  values (v_me, v_q, p_tcg, p_kind, p_offer, p_max_cents)
  returning id into v_id;

  insert into public.saved_search_hits (search_id, listing_id)
  select v_id, l.id
    from public.listings l, public.saved_searches s
   where s.id = v_id and l.status in ('active', 'reserved') and public._search_matches(l, s)
   limit 1000;

  return v_id;
end;
$$;

create function public.delete_saved_search(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  delete from public.saved_searches where id = p_id and user_id = auth.uid();
end;
$$;

-- Eigene Suchaufträge, mit der Zahl der Inserate, die gerade passen
create function public.my_saved_searches()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id,
           'query', s.query,
           'tcg', s.tcg,
           'kind', s.kind,
           'offer', s.offer,
           'max_cents', s.max_cents,
           'created_at', s.created_at,
           'match_count', (select count(*) from public.listings l
                            join public.profiles pr on pr.id = l.owner_id and pr.nickname is not null
                           where l.status in ('active', 'reserved') and l.owner_id <> s.user_id
                             and public._search_matches(l, s))
         ) order by s.created_at desc), '[]'::jsonb)
    from public.saved_searches s
   where s.user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Benachrichtigungen und Handy-Mitteilungen: Suchbegriff mitgeben
-- (sonst unverändert gegenüber 20261126120000_tauschinteresse.sql)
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
    returning n.id, n.kind, n.actor_id, n.post_id, n.comment_id, n.listing_id, n.saved_search_id, n.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', c.kind,
           'actor', a.nickname,
           'post_id', c.post_id,
           'listing_id', c.listing_id,
           'listing_title', left(l.title, 60),
           'search_query', left(ss.query, 40),
           'comment', left(pc.body, 100)) order by c.created_at), '[]'::jsonb)
    into v_items
    from claimed c
    join public.profiles a on a.id = c.actor_id
    left join public.post_comments pc on pc.id = c.comment_id
    left join public.listings l on l.id = c.listing_id
    left join public.saved_searches ss on ss.id = c.saved_search_id;

  return jsonb_build_object(
    'items', v_items,
    'locale', (select locale from public.profiles where id = p_user),
    'subscriptions', coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
                                 from public.push_subscriptions s where s.user_id = p_user), '[]'::jsonb));
end;
$$;

-- Für die Handy-Mitteilung nach dem Speichern eines Inserats: wer hat gerade einen neuen Treffer?
create function public.search_match_recipients(p_listing uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct n.user_id), '{}')
    from public.notifications n
   where n.listing_id = p_listing and n.kind::text = 'search_match' and n.pushed_at is null
     and n.created_at > now() - interval '15 minutes';
$$;

-- ---------------------------------------------------------------------------
-- Rechte
-- ---------------------------------------------------------------------------
revoke execute on function public._search_matches(public.listings, public.saved_searches) from public, anon, authenticated;
revoke execute on function public.notify_search_matches() from public, anon, authenticated;
revoke execute on function public.create_saved_search(text, public.tcg, public.listing_kind, public.listing_offer, int) from public, anon;
revoke execute on function public.delete_saved_search(uuid) from public, anon;
revoke execute on function public.my_saved_searches() from public, anon;
revoke execute on function public.search_match_recipients(uuid) from public, anon, authenticated;
revoke execute on function public.claim_push(uuid) from public, anon, authenticated;
revoke execute on function public.my_notifications(int) from public, anon;

grant execute on function public.create_saved_search(text, public.tcg, public.listing_kind, public.listing_offer, int) to authenticated;
grant execute on function public.delete_saved_search(uuid) to authenticated;
grant execute on function public.my_saved_searches() to authenticated;
grant execute on function public.my_notifications(int) to authenticated;
grant execute on function public.claim_push(uuid) to service_role;
grant execute on function public.search_match_recipients(uuid) to service_role;
