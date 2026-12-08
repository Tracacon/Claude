-- Tracacon App: Bulk anbieten (Kiste mit vielen, meist doppelten Karten zum Stöbern).
-- Neue Art „Bulk“ mit Set-Name (Spalte card_set), ungefährer Anzahl Karten und „mit/ohne Holos“.
-- Einmal im SQL Editor von Supabase ausführen (nach 20261208120000_scan_testfotos.sql).

alter type public.listing_kind add value if not exists 'bulk' after 'lot';

alter table public.listings
  add column if not exists bulk_count int check (bulk_count is null or bulk_count between 1 and 100000),
  add column if not exists bulk_holo  boolean;

grant update (bulk_count, bulk_holo) on public.listings to authenticated;

-- Details eines eigenen Inserats setzen (nach create_listing bzw. update_listing), jetzt auch für Bulk
create or replace function public.set_listing_details(p_id uuid, p jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  update public.listings set
    card_ref        = nullif(btrim(p ->> 'card_ref'), ''),
    card_name       = public._listing_text(p, 'card_name', 100),
    card_name_en    = public._listing_text(p, 'card_name_en', 100),
    card_set        = public._listing_text(p, 'card_set', 100),
    card_number     = public._listing_text(p, 'card_number', 20),
    card_rarity     = public._listing_text(p, 'card_rarity', 60),
    card_image      = nullif(btrim(p ->> 'card_image'), ''),
    variant         = nullif(p ->> 'variant', ''),
    grading_company = nullif(p ->> 'grading_company', ''),
    grading_grade   = (nullif(p ->> 'grading_grade', ''))::numeric,
    sealed_type     = nullif(p ->> 'sealed_type', ''),
    bulk_count      = (nullif(p ->> 'bulk_count', ''))::int,
    bulk_holo       = (nullif(p ->> 'bulk_holo', ''))::boolean
  where id = p_id and owner_id = auth.uid();

  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function public.set_listing_details(uuid, jsonb) from public, anon;
grant execute on function public.set_listing_details(uuid, jsonb) to authenticated;
