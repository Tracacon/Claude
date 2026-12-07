-- Tracacon App: Scan-Modus (Kartenrutsche, Binder-Seiten) und neue Pflichtangaben.
-- Im SQL Editor von Supabase ausführen (nach 20261206140000_kartenscanner.sql). Darf auch mehrmals laufen.
--
-- 1. Eigene Fotos sind nicht mehr Pflicht – auch nicht für Tausch und Verkauf.
--    Wichtig ist, dass die Karte erkannt oder richtig eingetragen ist:
--    Im Marktplatz braucht ein Stück einen echten Titel ODER eine erkannte Karte aus der Kartendatenbank.
-- 2. Neue Einzelkarten brauchen einen Zustand (Mint bis Poor, wie bei Cardmarket). Das prüfen die App
--    und das gemeinsame Speichern unten. Bereits gespeicherte Karten ohne Zustand bleiben, wie sie sind.
-- 3. Scanner: 200 Scans pro Mitglied und Tag, 2000 Scans pro Tag für alle zusammen.
-- 4. Viele gescannte Karten auf einmal in die Sammlung bzw. in einen Binder legen.

-- 1. Prüfung beim Speichern eines Stücks ------------------------------------------
create or replace function public.listings_check_photos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Im Marktplatz zum Tauschen oder Verkaufen: echter Titel oder erkannte Karte
  if exists (
    select 1 from public.listings l
     where l.id = new.id and l.title_auto and l.card_ref is null
       and l.status::text in ('active', 'reserved') and l.offer::text in ('sell', 'trade', 'sell_or_trade')
  ) then
    raise exception 'title_required' using errcode = '23514';
  end if;
  return null;
end;
$$;

-- Fotos dürfen jederzeit gelöscht werden
create or replace function public.listing_photos_check_remaining()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  return null;
end;
$$;

-- 3. Scanner: neue Tagesgrenzen ---------------------------------------------------------
create or replace function public.claim_card_scan()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_day  date := (now() at time zone 'Europe/Berlin')::date;
  v_used integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  -- Alte Zählerstände braucht niemand mehr
  delete from public.card_scans where day < v_day - 7;

  select coalesce(sum(scans), 0) into v_used from public.card_scans where day = v_day;
  if v_used >= 2000 then
    raise exception 'scan_busy' using errcode = 'P0001';
  end if;

  v_used := null;
  insert into public.card_scans as c (user_id, day, scans)
  values (v_user, v_day, 1)
  on conflict (user_id, day) do update set scans = c.scans + 1
    where c.scans < 200
  returning c.scans into v_used;

  if v_used is null then
    raise exception 'scan_limit_reached' using errcode = 'P0001';
  end if;
  return 200 - v_used;
end;
$$;

create or replace function public.my_card_scans_left()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, 200 - coalesce((
    select scans from public.card_scans
     where user_id = auth.uid() and day = (now() at time zone 'Europe/Berlin')::date
  ), 0));
$$;

-- 4. Gescannte Karten auf einmal speichern ----------------------------------------------
-- p_cards: Liste von bis zu 100 Karten, je
--   { card_ref, card_name, card_name_en, card_set, card_number, card_rarity, card_image,
--     card_language, variant, condition, quantity, pocket }
-- Alle Karten kommen in die Sammlung (Pokémon, Einzelkarte), auf Wunsch in einen eigenen Binder.
-- "pocket" (Fach im Binder) ist freiwillig; ist das Fach belegt, kommt die Karte ins nächste freie.
-- Gibt die Kennungen der neuen Stücke zurück.
create or replace function public.add_scanned_cards(p_binder uuid, p_cards jsonb)
returns uuid[]
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_card jsonb;
  v_id uuid;
  v_ids uuid[] := '{}';
  v_title text;
  v_pocket int;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if jsonb_typeof(p_cards) <> 'array' or jsonb_array_length(p_cards) = 0 or jsonb_array_length(p_cards) > 100 then
    raise exception 'invalid_action' using errcode = '22023';
  end if;
  if p_binder is not null and not exists (select 1 from public.binders where id = p_binder and owner_id = auth.uid()) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  for v_card in select * from jsonb_array_elements(p_cards) loop
    if nullif(v_card ->> 'condition', '') is null then
      raise exception 'condition_required' using errcode = '23514';
    end if;
    v_title := left(concat_ws(' ', public._listing_text(v_card, 'card_name', 100), public._listing_text(v_card, 'card_number', 20)), 100);
    if coalesce(length(v_title), 0) < 3 then
      raise exception 'invalid_action' using errcode = '22023';
    end if;

    perform set_config('tracacon.collection', 'on', true);
    insert into public.listings (title, tcg, kind, offer, negotiable, condition, card_language,
                                 handover_event, handover_pickup, handover_shipping, quantity)
    values (
      v_title, 'pokemon', 'single', 'trade', false,
      (v_card ->> 'condition')::public.card_condition,
      nullif(v_card ->> 'card_language', ''),
      true, false, false,
      least(greatest(coalesce((v_card ->> 'quantity')::int, 1), 1), 999)::smallint
    )
    returning id into v_id;
    perform set_config('tracacon.collection', 'off', true);

    update public.listings set
      title_auto   = true,
      card_ref     = nullif(btrim(v_card ->> 'card_ref'), ''),
      card_name    = public._listing_text(v_card, 'card_name', 100),
      card_name_en = public._listing_text(v_card, 'card_name_en', 100),
      card_set     = public._listing_text(v_card, 'card_set', 100),
      card_number  = public._listing_text(v_card, 'card_number', 20),
      card_rarity  = public._listing_text(v_card, 'card_rarity', 60),
      card_image   = nullif(btrim(v_card ->> 'card_image'), ''),
      variant      = nullif(v_card ->> 'variant', '')
    where id = v_id;

    if p_binder is not null then
      v_pocket := case when v_card ->> 'pocket' ~ '^\d{1,4}$' then (v_card ->> 'pocket')::int end;
      if v_pocket is not null and exists (select 1 from public.listings where binder_id = p_binder and pocket = v_pocket) then
        v_pocket := null;
      end if;
      perform public.set_listing_binder(v_id, p_binder, v_pocket);
    end if;
    v_ids := v_ids || v_id;
  end loop;
  return v_ids;
end;
$$;

revoke all on function public.add_scanned_cards(uuid, jsonb) from public, anon;
grant execute on function public.add_scanned_cards(uuid, jsonb) to authenticated;
