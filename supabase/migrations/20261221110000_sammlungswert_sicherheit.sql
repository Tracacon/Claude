-- Sammlungswert-Sicherheitsreparatur (#231, vorwärtskompatibel nach #235/#236):
-- 1. Eigene Schätzwerte in eigene, nicht direkt lesbare Tabelle listing_estimated_values auslagern
--    (und Spalte listings.estimated_value_cents vorwärtskompatibel migrieren & entfernen).
-- 2. Gemeinsamen card_price_cache strikt server-only beschreiben (upsert_card_price_cache für anon/authenticated gesperrt).
-- 3. Tages-Snapshots serverseitig aus den echten Bestands-/Cache-Daten berechnen (capture_my_collection_value_snapshot)
--    inkl. basis_hash zur Unterscheidung von Bestands-/Bewertungsänderungen ggü. reinen Marktbewegungen;
--    kein 0-€-Punkt bei fehlender Bewertungsabdeckung; alte frei parametrisierbare Snapshot-RPC entfernen.
-- Darf mehrfach laufen.

create table if not exists public.listing_estimated_values (
  listing_id uuid primary key references public.listings(id) on delete cascade,
  owner_id uuid not null references public.profiles(id) on delete cascade,
  estimated_value_cents integer not null check (estimated_value_cents between 1 and 10000000),
  updated_at timestamptz not null default now()
);
alter table public.listing_estimated_values enable row level security;
revoke all on table public.listing_estimated_values from public, anon, authenticated;

-- Vorwärtskompatible Übernahme, falls 20261221090000 bereits ausgeführt wurde und Werte enthält
do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'listings'
       and column_name = 'estimated_value_cents'
  ) then
    insert into public.listing_estimated_values (listing_id, owner_id, estimated_value_cents)
    select l.id, l.owner_id, l.estimated_value_cents
      from public.listings l
     where l.estimated_value_cents is not null
       and l.estimated_value_cents between 1 and 10000000
    on conflict (listing_id) do update set
      estimated_value_cents = excluded.estimated_value_cents,
      updated_at = now();

    alter table public.listings drop column estimated_value_cents;
  end if;
end;
$$;

alter table public.collection_value_history
  add column if not exists basis_hash text;

-- 1. Eigenen Schätzwert pro Stück (owner-only Tabelle) setzen oder löschen
create or replace function public.set_listing_estimated_value(p_listing_id uuid, p_estimated_value_cents integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_exists boolean;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_estimated_value_cents is not null and (p_estimated_value_cents < 1 or p_estimated_value_cents > 10000000) then
    raise exception 'invalid_price' using errcode = '22023';
  end if;
  select exists (
    select 1 from public.listings l
     where l.id = p_listing_id
       and l.owner_id = v_user
       and l.status::text in ('collection', 'active', 'reserved')
  ) into v_exists;
  if not v_exists then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if p_estimated_value_cents is null then
    delete from public.listing_estimated_values
     where listing_id = p_listing_id
       and owner_id = v_user;
  else
    insert into public.listing_estimated_values (listing_id, owner_id, estimated_value_cents, updated_at)
    values (p_listing_id, v_user, p_estimated_value_cents, now())
    on conflict (listing_id) do update set
      owner_id = excluded.owner_id,
      estimated_value_cents = excluded.estimated_value_cents,
      updated_at = now();
  end if;
end;
$$;
revoke execute on function public.set_listing_estimated_value(uuid, integer) from public, anon;
grant execute on function public.set_listing_estimated_value(uuid, integer) to authenticated;

-- 2. Preis-Cache strikt auf den vertrauenswürdigen Server (service_role) beschränken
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
begin
  if p_card_ref is null or p_card_ref !~ '^(tcgdex:[A-Za-z0-9._-]{1,60}|pokemon-ja:[0-9]{1,8})$' then
    raise exception 'invalid_card_ref' using errcode = '22023';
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
revoke execute on function public.upsert_card_price_cache(text, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.upsert_card_price_cache(text, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, integer, timestamptz) to service_role;

-- 3. Bewertungs-RPC liest private Schätzwerte ausschließlich über listing_estimated_values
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
  v_public_summary jsonb;
begin
  select p.id, p.show_collection_value
    into v_profile
    from public.profiles p
   where lower(p.nickname) = lower(p_nickname);

  if v_profile.id is null or not public.can_view_profile(v_profile.id) then
    return jsonb_build_object(
      'allowed', false,
      'is_owner', false,
      'public_enabled', null,
      'items', '[]'::jsonb,
      'public_summary', null
    );
  end if;

  v_is_owner := (v_viewer is not null and v_viewer = v_profile.id);
  if not v_is_owner and not v_profile.show_collection_value then
    return jsonb_build_object(
      'allowed', false,
      'is_owner', false,
      'public_enabled', null,
      'items', '[]'::jsonb,
      'public_summary', null
    );
  end if;

  if not v_is_owner then
    with visible_items as (
      select
        l.binder_id,
        greatest(coalesce(l.quantity, 1), 1)::integer as qty,
        case
          when l.status::text in ('active', 'reserved')
               and l.offer::text in ('sell', 'sell_or_trade')
               and l.price_cents is not null
               and l.price_cents > 0
            then l.price_cents::bigint
          when ev.estimated_value_cents is not null and ev.estimated_value_cents > 0
            then ev.estimated_value_cents::bigint * greatest(coalesce(l.quantity, 1), 1)
          when l.variant = 'reverse_holo'
            then coalesce(c.reverse_trend_cents, c.reverse_avg30_cents, c.reverse_avg7_cents, c.reverse_avg1_cents)::bigint
                 * greatest(coalesce(l.quantity, 1), 1)
          else coalesce(c.normal_trend_cents, c.normal_avg30_cents, c.normal_avg7_cents, c.normal_avg1_cents)::bigint
               * greatest(coalesce(l.quantity, 1), 1)
        end as item_total_cents,
        coalesce(c.source_updated_at, c.fetched_at) as price_updated_at
      from public.listings l
      left join public.listing_estimated_values ev on ev.listing_id = l.id and ev.owner_id = l.owner_id
      left join public.card_price_cache c on c.card_ref = l.card_ref
      where l.owner_id = v_profile.id
        and l.status::text in ('collection', 'active', 'reserved')
        and public.binder_visible(l.binder_id)
    ),
    binder_totals as (
      select
        binder_id,
        coalesce(sum(item_total_cents), 0)::bigint as total_cents,
        coalesce(sum(qty), 0)::integer as card_count,
        coalesce(sum(case when item_total_cents is not null then qty else 0 end), 0)::integer as valued_cards
      from visible_items
      group by binder_id
    )
    select jsonb_build_object(
      'total_cents', coalesce((select sum(item_total_cents) from visible_items), 0)::bigint,
      'total_cards', coalesce((select sum(qty) from visible_items), 0)::integer,
      'valued_cards', coalesce((select sum(case when item_total_cents is not null then qty else 0 end) from visible_items), 0)::integer,
      'unvalued_cards', coalesce((select sum(case when item_total_cents is null then qty else 0 end) from visible_items), 0)::integer,
      'unvalued_items', coalesce((select count(*) filter (where item_total_cents is null) from visible_items), 0)::integer,
      'last_updated_at', (select max(price_updated_at) from visible_items),
      'by_binder', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'binder_id', b.binder_id,
              'total_cents', b.total_cents,
              'card_count', b.card_count,
              'valued_cards', b.valued_cards
            )
            order by b.total_cents desc, b.card_count desc
          )
          from binder_totals b
        ),
        '[]'::jsonb
      )
    )
    into v_public_summary;

    return jsonb_build_object(
      'allowed', true,
      'is_owner', false,
      'public_enabled', null,
      'items', '[]'::jsonb,
      'public_summary', v_public_summary
    );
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
        'estimated_value_cents', ev.estimated_value_cents,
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
    left join public.listing_estimated_values ev on ev.listing_id = l.id and ev.owner_id = l.owner_id
    left join public.card_price_cache c on c.card_ref = l.card_ref
   where l.owner_id = v_profile.id
     and l.status::text in ('collection', 'active', 'reserved')
     and public.binder_visible(l.binder_id);

  return jsonb_build_object(
    'allowed', true,
    'is_owner', true,
    'public_enabled', v_profile.show_collection_value,
    'items', v_items,
    'public_summary', null
  );
end;
$$;
revoke execute on function public.get_collection_valuation_data(text) from public;
grant execute on function public.get_collection_valuation_data(text) to anon, authenticated;

-- 4. Alte frei parametrisierbare Snapshot-RPC entfernen und durch serverseitige Berechnung ersetzen
drop function if exists public.record_collection_value_snapshot(bigint, integer, integer);

create or replace function public.capture_my_collection_value_snapshot()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_day date := (now() at time zone 'Europe/Berlin')::date;
  v_total bigint;
  v_valued integer;
  v_cards integer;
  v_basis_hash text;
  v_stale_market integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  with own_items as (
    select
      l.id,
      greatest(coalesce(l.quantity, 1), 1)::integer as qty,
      (
        not (
          l.status::text in ('active', 'reserved')
          and l.offer::text in ('sell', 'sell_or_trade')
          and l.price_cents is not null
          and l.price_cents > 0
        )
        and not (ev.estimated_value_cents is not null and ev.estimated_value_cents > 0)
        and l.card_ref is not null
        and l.card_ref ~ '^tcgdex:[A-Za-z0-9._-]{1,60}$'
        and (c.card_ref is null or c.fetched_at < now() - interval '24 hours')
      ) as needs_fresh_market,
      case
        when l.status::text in ('active', 'reserved')
             and l.offer::text in ('sell', 'sell_or_trade')
             and l.price_cents is not null
             and l.price_cents > 0
          then l.price_cents::bigint
        when ev.estimated_value_cents is not null and ev.estimated_value_cents > 0
          then ev.estimated_value_cents::bigint * greatest(coalesce(l.quantity, 1), 1)
        when l.variant = 'reverse_holo'
          then coalesce(c.reverse_trend_cents, c.reverse_avg30_cents, c.reverse_avg7_cents, c.reverse_avg1_cents)::bigint
               * greatest(coalesce(l.quantity, 1), 1)
        else coalesce(c.normal_trend_cents, c.normal_avg30_cents, c.normal_avg7_cents, c.normal_avg1_cents)::bigint
             * greatest(coalesce(l.quantity, 1), 1)
      end as item_total_cents,
      concat_ws(
        '|',
        l.id::text,
        greatest(coalesce(l.quantity, 1), 1)::text,
        l.status::text,
        l.offer::text,
        coalesce(l.price_cents::text, ''),
        coalesce(ev.estimated_value_cents::text, ''),
        coalesce(l.card_ref, ''),
        coalesce(l.variant, '')
      ) as basis_entry
    from public.listings l
    left join public.listing_estimated_values ev on ev.listing_id = l.id and ev.owner_id = l.owner_id
    left join public.card_price_cache c on c.card_ref = l.card_ref
    where l.owner_id = v_user
      and l.status::text in ('collection', 'active', 'reserved')
  )
  select
    coalesce(sum(item_total_cents), 0)::bigint,
    coalesce(sum(case when item_total_cents is not null then qty else 0 end), 0)::integer,
    coalesce(sum(qty), 0)::integer,
    md5(coalesce(string_agg(basis_entry, E'\n' order by id), '')),
    coalesce(count(*) filter (where needs_fresh_market), 0)::integer
  into v_total, v_valued, v_cards, v_basis_hash, v_stale_market
  from own_items;

  -- Fehlende oder veraltete Marktpreis-Cache-Zeilen (> 24h) blockieren den Snapshot direkt in SQL
  if v_stale_market > 0 then
    return false;
  end if;

  -- Wenn Karten vorhanden sind, aber keine einzige bewertet ist, keinen irreführenden 0-€-Punkt schreiben
  if v_cards > 0 and v_valued = 0 then
    return false;
  end if;

  insert into public.collection_value_history (user_id, day, total_cents, valued_count, card_count, basis_hash, updated_at)
  values (v_user, v_day, v_total, v_valued, v_cards, v_basis_hash, now())
  on conflict (user_id, day) do update set
    total_cents = excluded.total_cents,
    valued_count = excluded.valued_count,
    card_count = excluded.card_count,
    basis_hash = excluded.basis_hash,
    updated_at = now();

  return true;
end;
$$;
revoke execute on function public.capture_my_collection_value_snapshot() from public, anon;
grant execute on function public.capture_my_collection_value_snapshot() to authenticated;

drop function if exists public.my_collection_value_history(integer);
create function public.my_collection_value_history(p_days integer default 365)
returns table (
  day date,
  total_cents bigint,
  valued_count integer,
  card_count integer,
  basis_hash text
)
language sql
stable
security definer
set search_path = ''
as $$
  select h.day, h.total_cents, h.valued_count, h.card_count, h.basis_hash
    from public.collection_value_history h
   where h.user_id = auth.uid()
     and h.day >= ((now() at time zone 'Europe/Berlin')::date - least(greatest(coalesce(p_days, 365), 1), 1825))
   order by h.day asc;
$$;
revoke execute on function public.my_collection_value_history(integer) from public, anon;
grant execute on function public.my_collection_value_history(integer) to authenticated;
