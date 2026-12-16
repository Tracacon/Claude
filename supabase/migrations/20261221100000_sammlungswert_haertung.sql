-- Sammlungswert-Härtung (#231, Nachbesserung nach #235):
-- Für Nicht-Eigentümer liefert get_collection_valuation_data ausschließlich die aggregierte
-- Gesamtsumme sichtbarer Binder (public_summary) und items = [] – keinerlei Einzelkarten,
-- keine Einzelwerte (estimated_value_cents), keine privaten Binder und kein Verlauf.
-- Darf mehrfach laufen.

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
          when l.estimated_value_cents is not null and l.estimated_value_cents > 0
            then l.estimated_value_cents::bigint * greatest(coalesce(l.quantity, 1), 1)
          when l.variant = 'reverse_holo'
            then coalesce(c.reverse_trend_cents, c.reverse_avg30_cents, c.reverse_avg7_cents, c.reverse_avg1_cents)::bigint
                 * greatest(coalesce(l.quantity, 1), 1)
          else coalesce(c.normal_trend_cents, c.normal_avg30_cents, c.normal_avg7_cents, c.normal_avg1_cents)::bigint
               * greatest(coalesce(l.quantity, 1), 1)
        end as item_total_cents,
        coalesce(c.source_updated_at, c.fetched_at) as price_updated_at
      from public.listings l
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
    'is_owner', true,
    'public_enabled', v_profile.show_collection_value,
    'items', v_items,
    'public_summary', null
  );
end;
$$;
revoke execute on function public.get_collection_valuation_data(text) from public;
grant execute on function public.get_collection_valuation_data(text) to anon, authenticated;
