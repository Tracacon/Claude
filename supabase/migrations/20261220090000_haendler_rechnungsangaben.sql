-- Rechnungsangaben und Telefon des Händlers (nur der Händler selbst und das Team sehen sie, nie Besucher).
-- Firma oder Name (Privatpersonen tragen ihren Namen ein), Anschrift und Telefon sind Pflicht, USt-IdNr. ist freiwillig.
alter table public.dealer_profiles
  add column if not exists bill_name text,
  add column if not exists bill_street text,
  add column if not exists bill_zip text,
  add column if not exists bill_city text,
  add column if not exists bill_country text,
  add column if not exists phone text,
  add column if not exists vat_id text;

-- Antwort: 'ok', 'not_dealer', 'no_profile' (erst Shop-Name speichern), 'bill_missing' (Pflichtfeld leer), 'bill_long'
create or replace function public.dealer_profile_billing_save(
  p_name text, p_street text, p_zip text, p_city text, p_country text, p_phone text, p_vat text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_street text := nullif(trim(coalesce(p_street, '')), '');
  v_zip text := nullif(trim(coalesce(p_zip, '')), '');
  v_city text := nullif(trim(coalesce(p_city, '')), '');
  v_country text := nullif(trim(coalesce(p_country, '')), '');
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
  v_vat text := nullif(trim(coalesce(p_vat, '')), '');
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public._dealer_events(v_user)) then return 'not_dealer'; end if;
  if v_name is null or v_street is null or v_zip is null or v_city is null or v_country is null or v_phone is null then
    return 'bill_missing';
  end if;
  if length(v_name) > 100 or length(v_street) > 120 or length(v_zip) > 12 or length(v_city) > 60
     or length(v_country) > 60 or length(v_phone) > 30 or length(coalesce(v_vat, '')) > 20 then
    return 'bill_long';
  end if;
  update public.dealer_profiles
     set bill_name = v_name, bill_street = v_street, bill_zip = v_zip, bill_city = v_city,
         bill_country = v_country, phone = v_phone, vat_id = v_vat, updated_at = now()
   where user_id = v_user;
  if not found then return 'no_profile'; end if;
  return 'ok';
end;
$$;

revoke all on function public.dealer_profile_billing_save(text, text, text, text, text, text, text) from public, anon;
grant execute on function public.dealer_profile_billing_save(text, text, text, text, text, text, text) to authenticated;

-- Eigene Angaben fürs Formular
create or replace function public.dealer_profile_billing()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('name', d.bill_name, 'street', d.bill_street, 'zip', d.bill_zip, 'city', d.bill_city,
                            'country', d.bill_country, 'phone', d.phone, 'vat', d.vat_id)
    from public.dealer_profiles d
   where d.user_id = auth.uid();
$$;

revoke all on function public.dealer_profile_billing() from public, anon;
grant execute on function public.dealer_profile_billing() to authenticated;
