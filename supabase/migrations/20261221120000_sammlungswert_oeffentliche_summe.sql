-- Sammlungswert: Engere Aggregat-Prüfung für öffentliche/Follower-Summen (#231):
-- 1. Öffentliche Summen (`not v_is_owner`) zählen ausschließlich Karten in explizit sichtbaren Bindern
--    (`l.binder_id is not null` + `public.binders`-Sichtbarkeit `public` bzw. `followers` bei akzeptiertem Follow).
-- 2. Keine losen Karten (`binder_id is null`) im fremden Aggregat.
-- 3. Keine privaten Binder und keine privaten Profile für fremde Team-/Admin-Konten (kein `is_team()`-Bypass).
-- 4. Blockierte Nutzer erhalten keinen Einblick in fremde Sammlungswerte.
-- Darf mehrfach laufen (vorwärtskompatibel nach 20261221110000_sammlungswert_sicherheit.sql).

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
  v_is_follower boolean;
  v_items jsonb;
  v_public_summary jsonb;
begin
  select p.id, p.show_collection_value, p.profile_visibility
    into v_profile
    from public.profiles p
   where lower(p.nickname) = lower(p_nickname);

  if v_profile.id is null then
    return jsonb_build_object(
      'allowed', false,
      'is_owner', false,
      'public_enabled', null,
      'items', '[]'::jsonb,
      'public_summary', null
    );
  end if;

  v_is_owner := (v_viewer is not null and v_viewer = v_profile.id);

  if not v_is_owner then
    if not v_profile.show_collection_value then
      return jsonb_build_object(
        'allowed', false,
        'is_owner', false,
        'public_enabled', null,
        'items', '[]'::jsonb,
        'public_summary', null
      );
    end if;

    if v_viewer is not null and public.is_blocked_between(v_viewer, v_profile.id) then
      return jsonb_build_object(
        'allowed', false,
        'is_owner', false,
        'public_enabled', null,
        'items', '[]'::jsonb,
        'public_summary', null
      );
    end if;

    v_is_follower := (
      v_viewer is not null
      and exists (
        select 1 from public.follows f
         where f.follower_id = v_viewer
           and f.following_id = v_profile.id
           and f.status = 'accepted'
      )
    );

    -- Strikte Profilsichtbarkeit ohne Team-Bypass: fremde Konten (auch Team/Admin)
    -- dürfen ein Follower-Profil nur als akzeptierter Follower einsehen.
    if not (
      v_profile.profile_visibility = 'public'
      or (v_profile.profile_visibility = 'followers' and v_is_follower)
    ) then
      return jsonb_build_object(
        'allowed', false,
        'is_owner', false,
        'public_enabled', null,
        'items', '[]'::jsonb,
        'public_summary', null
      );
    end if;

    -- Strikte Binder-Prüfung: nur Karten in explizit für den Besucher sichtbaren Bindern
    -- (keine losen Karten ohne Binder, keine privaten Binder – auch nicht für fremde Team-/Admin-Konten).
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
      inner join public.binders b
         on b.id = l.binder_id
        and b.owner_id = v_profile.id
        and (
          b.visibility = 'public'
          or (b.visibility = 'followers' and v_is_follower)
        )
      left join public.listing_estimated_values ev on ev.listing_id = l.id and ev.owner_id = l.owner_id
      left join public.card_price_cache c on c.card_ref = l.card_ref
      where l.owner_id = v_profile.id
        and l.status::text in ('collection', 'active', 'reserved')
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
     and l.status::text in ('collection', 'active', 'reserved');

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
