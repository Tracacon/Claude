-- Sammlungswert (Paket B, #231):
-- - Standardmäßig privater Gesamtwert (profiles.show_collection_value = false)
-- - Optionaler eigener Schätzwert pro Stück (listings.estimated_value_cents)
-- - Zentraler Tagespreis-Cache je card_ref (card_price_cache)
-- - Echte tägliche Verlaufswerte, strikt nur für den Eigentümer (collection_value_history)
-- Darf mehrfach laufen.

alter table public.profiles
  add column if not exists show_collection_value boolean not null default false;

alter table public.listings
  add column if not exists estimated_value_cents integer
    check (estimated_value_cents is null or estimated_value_cents between 1 and 10000000);

create table if not exists public.card_price_cache (
  card_ref text primary key check (card_ref ~ '^(tcgdex:[A-Za-z0-9._-]{1,60}|pokemon-ja:[0-9]{1,8})$'),
  id_product integer check (id_product is null or id_product > 0),
  normal_trend_cents integer check (normal_trend_cents is null or normal_trend_cents between 1 and 10000000),
  normal_avg30_cents integer check (normal_avg30_cents is null or normal_avg30_cents between 1 and 10000000),
  normal_avg7_cents integer check (normal_avg7_cents is null or normal_avg7_cents between 1 and 10000000),
  normal_avg1_cents integer check (normal_avg1_cents is null or normal_avg1_cents between 1 and 10000000),
  normal_low_cents integer check (normal_low_cents is null or normal_low_cents between 1 and 10000000),
  reverse_trend_cents integer check (reverse_trend_cents is null or reverse_trend_cents between 1 and 10000000),
  reverse_avg30_cents integer check (reverse_avg30_cents is null or reverse_avg30_cents between 1 and 10000000),
  reverse_avg7_cents integer check (reverse_avg7_cents is null or reverse_avg7_cents between 1 and 10000000),
  reverse_avg1_cents integer check (reverse_avg1_cents is null or reverse_avg1_cents between 1 and 10000000),
  reverse_low_cents integer check (reverse_low_cents is null or reverse_low_cents between 1 and 10000000),
  source_updated_at timestamptz,
  fetched_at timestamptz not null default now()
);
alter table public.card_price_cache enable row level security;
revoke all on table public.card_price_cache from public, anon, authenticated;

create table if not exists public.collection_value_history (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  total_cents bigint not null check (total_cents >= 0),
  valued_count integer not null check (valued_count >= 0),
  card_count integer not null check (card_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);
alter table public.collection_value_history enable row level security;
revoke all on table public.collection_value_history from public, anon, authenticated;

-- 1. Sichtbarkeit des eigenen Sammlungswerts umschalten (Standard: aus)
create or replace function public.set_collection_value_visibility(p_show boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  update public.profiles
     set show_collection_value = coalesce(p_show, false)
   where id = v_user;
end;
$$;
revoke execute on function public.set_collection_value_visibility(boolean) from public, anon;
grant execute on function public.set_collection_value_visibility(boolean) to authenticated;

-- 2. Eigenen Schätzwert pro Stück (in Cent) für ein eigenes Sammlungsstück setzen oder löschen (null)
create or replace function public.set_listing_estimated_value(p_listing_id uuid, p_estimated_value_cents integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_found integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_estimated_value_cents is not null and (p_estimated_value_cents < 1 or p_estimated_value_cents > 10000000) then
    raise exception 'invalid_price' using errcode = '22023';
  end if;
  update public.listings
     set estimated_value_cents = p_estimated_value_cents
   where id = p_listing_id
     and owner_id = v_user
     and status::text in ('collection', 'active', 'reserved');
  get diagnostics v_found = row_count;
  if v_found = 0 then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function public.set_listing_estimated_value(uuid, integer) from public, anon;
grant execute on function public.set_listing_estimated_value(uuid, integer) to authenticated;

-- 3. Tagespreis im Cache speichern (nur für Karten-Referenzen, die das eigene Konto tatsächlich besitzt)
create or replace function public.upsert_card_price_cache(
  p_card_ref text,
  p_id_product integer,
  p_normal_trend_cents integer,
  p_normal_avg30_cents integer,
  p_normal_avg7_cents integer,
  p_normal_avg1_cents integer,
  p_normal_low_cents integer,
  p_reverse_trend_cents integer,
  p_reverse_avg30_cents integer,
  p_reverse_avg7_cents integer,
  p_reverse_avg1_cents integer,
  p_reverse_low_cents integer,
  p_source_updated_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_card_ref is null or p_card_ref !~ '^(tcgdex:[A-Za-z0-9._-]{1,60}|pokemon-ja:[0-9]{1,8})$' then
    raise exception 'invalid_card_ref' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.listings l
     where l.owner_id = v_user
       and l.card_ref = p_card_ref
       and l.status::text in ('collection', 'active', 'reserved')
  ) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into public.card_price_cache (
    card_ref, id_product,
    normal_trend_cents, normal_avg30_cents, normal_avg7_cents, normal_avg1_cents, normal_low_cents,
    reverse_trend_cents, reverse_avg30_cents, reverse_avg7_cents, reverse_avg1_cents, reverse_low_cents,
    source_updated_at, fetched_at
  )
  values (
    p_card_ref, p_id_product,
    p_normal_trend_cents, p_normal_avg30_cents, p_normal_avg7_cents, p_normal_avg1_cents, p_normal_low_cents,
    p_reverse_trend_cents, p_reverse_avg30_cents, p_reverse_avg7_cents, p_reverse_avg1_cents, p_reverse_low_cents,
    p_source_updated_at, now()
  )
  on conflict (card_ref) do update set
    id_product = excluded.id_product,
    normal_trend_cents = excluded.normal_trend_cents,
    normal_avg30_cents = excluded.normal_avg30_cents,
    normal_avg7_cents = excluded.normal_avg7_cents,
    normal_avg1_cents = excluded.normal_avg1_cents,
    normal_low_cents = excluded.normal_low_cents,
    reverse_trend_cents = excluded.reverse_trend_cents,
    reverse_avg30_cents = excluded.reverse_avg30_cents,
    reverse_avg7_cents = excluded.reverse_avg7_cents,
    reverse_avg1_cents = excluded.reverse_avg1_cents,
    reverse_low_cents = excluded.reverse_low_cents,
    source_updated_at = excluded.source_updated_at,
    fetched_at = now();
end;
$$;
revoke execute on function public.upsert_card_price_cache(text, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, timestamptz) from public, anon;
grant execute on function public.upsert_card_price_cache(text, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, timestamptz) to authenticated;

-- 4. Bewertungsdaten einer Sammlung mit strikter Privatsphäre- und Binder-Prüfung
create or replace function public.get_collection_valuation_data(p_nickname text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile record;
  v_viewer uuid := auth.uid();
  v_is_owner boolean;
  v_items jsonb;
begin
  select p.id, p.show_collection_value
    into v_profile
    from public.profiles p
   where lower(p.nickname) = lower(p_nickname);

  if v_profile.id is null or not public.can_view_profile(v_profile.id) then
    return jsonb_build_object('allowed', false, 'is_owner', false, 'public_enabled', null, 'items', '[]'::jsonb);
  end if;

  v_is_owner := (v_viewer is not null and v_viewer = v_profile.id);
  if not v_is_owner and not v_profile.show_collection_value then
    return jsonb_build_object('allowed', false, 'is_owner', false, 'public_enabled', null, 'items', '[]'::jsonb);
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', l.id,
        'title', l.title,
        'tcg', l.tcg::text,
        'kind', l.kind::text,
        'offer', l.offer::text,
        'status', l.status::text,
        'quantity', l.quantity,
        'price_cents', l.price_cents,
        'estimated_value_cents', l.estimated_value_cents,
        'card_ref', l.card_ref,
        'variant', l.variant,
        'binder_id', l.binder_id,
        'owner_id', l.owner_id,
        'card_image', l.card_image,
        'cover_photo_id', (select ph.id from public.listing_photos ph where ph.listing_id = l.id order by ph.position limit 1),
        'cache', case when c.card_ref is null then null else jsonb_build_object(
          'id_product', c.id_product,
          'normal_trend_cents', c.normal_trend_cents,
          'normal_avg30_cents', c.normal_avg30_cents,
          'normal_avg7_cents', c.normal_avg7_cents,
          'normal_avg1_cents', c.normal_avg1_cents,
          'normal_low_cents', c.normal_low_cents,
          'reverse_trend_cents', c.reverse_trend_cents,
          'reverse_avg30_cents', c.reverse_avg30_cents,
          'reverse_avg7_cents', c.reverse_avg7_cents,
          'reverse_avg1_cents', c.reverse_avg1_cents,
          'reverse_low_cents', c.reverse_low_cents,
          'source_updated_at', c.source_updated_at,
          'fetched_at', c.fetched_at
        ) end
      )
      order by l.binder_id nulls last, l.pocket, l.created_at desc
    ),
    '[]'::jsonb
  )
    into v_items
    from public.listings l
    left join public.card_price_cache c on c.card_ref = l.card_ref
   where l.owner_id = v_profile.id
     and l.status::text in ('collection', 'active', 'reserved')
     and public.binder_visible(l.binder_id);

  return jsonb_build_object(
    'allowed', true,
    'is_owner', v_is_owner,
    'public_enabled', case when v_is_owner then v_profile.show_collection_value else null end,
    'items', v_items
  );
end;
$$;
revoke execute on function public.get_collection_valuation_data(text) from public;
grant execute on function public.get_collection_valuation_data(text) to anon, authenticated;

-- 5. Echten täglichen Sammlungswert-Snapshot für das eigene Konto speichern (pro Tag Europe/Berlin)
create or replace function public.record_collection_value_snapshot(
  p_total_cents bigint,
  p_valued_count integer,
  p_card_count integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_day date := (now() at time zone 'Europe/Berlin')::date;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_total_cents is null or p_total_cents < 0
     or p_valued_count is null or p_valued_count < 0
     or p_card_count is null or p_card_count < 0 then
    raise exception 'invalid_snapshot' using errcode = '22023';
  end if;
  insert into public.collection_value_history (user_id, day, total_cents, valued_count, card_count, updated_at)
  values (v_user, v_day, p_total_cents, p_valued_count, p_card_count, now())
  on conflict (user_id, day) do update set
    total_cents = excluded.total_cents,
    valued_count = excluded.valued_count,
    card_count = excluded.card_count,
    updated_at = now();
end;
$$;
revoke execute on function public.record_collection_value_snapshot(bigint, integer, integer) from public, anon;
grant execute on function public.record_collection_value_snapshot(bigint, integer, integer) to authenticated;

-- 6. Eigener Verlauf (strikt privat – fremde Nutzer können ihn niemals lesen)
create or replace function public.my_collection_value_history(p_days integer default 365)
returns table (
  day date,
  total_cents bigint,
  valued_count integer,
  card_count integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select h.day, h.total_cents, h.valued_count, h.card_count
    from public.collection_value_history h
   where h.user_id = auth.uid()
     and h.day >= ((now() at time zone 'Europe/Berlin')::date - least(greatest(coalesce(p_days, 365), 1), 1825))
   order by h.day asc;
$$;
revoke execute on function public.my_collection_value_history(integer) from public, anon;
grant execute on function public.my_collection_value_history(integer) to authenticated;
