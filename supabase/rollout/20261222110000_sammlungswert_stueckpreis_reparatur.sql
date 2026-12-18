-- Nur Reparatur nach Ausführung der kombinierten SQL aus PR #285.
-- Stellt die beiden Bewertungsfunktionen auf die vorherige Preisberechnung zurück.
-- Keine Updates an Inseraten, Scan-Guthaben oder bereits gespeicherten Tageswerten.
begin;

do $repair$
declare
  signatures constant text[] := array[
    'public.get_collection_valuation_data(text)',
    'public.capture_my_collection_value_snapshot()'
  ];
  snapshot constant text := 'public.capture_my_collection_value_snapshot()';
  old_price constant text := 'then l.price_cents::bigint' || chr(10);
  bad_price constant text := 'then l.price_cents::bigint * greatest(coalesce(l.quantity, 1), 1)' || chr(10);
  old_basis constant text := $s$md5(coalesce(string_agg(basis_entry, E'\n' order by id), ''))$s$;
  bad_basis constant text := $s$md5('preis-pro-stueck-v1' || E'\n' || coalesce(string_agg(basis_entry, E'\n' order by id), ''))$s$;
  sig text;
  fn regprocedure;
  before_def text;
  restored text;
begin
  foreach sig in array signatures loop
    fn := to_regprocedure(sig);
    if fn is null then
      raise exception 'Reparatur abgebrochen: % fehlt.', sig;
    end if;
    before_def := pg_get_functiondef(fn);
    restored := replace(before_def, bad_price, old_price);
    if (length(restored) - length(replace(restored, old_price, ''))) <> length(old_price) then
      raise exception 'Reparatur abgebrochen: unerwartete Preisberechnung in %.', sig;
    end if;
    if sig = snapshot then
      restored := replace(restored, bad_basis, old_basis);
      if (length(restored) - length(replace(restored, old_basis, ''))) <> length(old_basis)
         or strpos(restored, 'preis-pro-stueck-v1') > 0 then
        raise exception 'Reparatur abgebrochen: unerwartete Vergleichsbasis in %.', sig;
      end if;
    end if;
    if restored is distinct from before_def then
      execute restored;
    end if;
  end loop;
end
$repair$;

commit;

-- Kontrollzeilen: 2 Funktionen mit preis_pro_stueck = false,
-- und haendlerbonus_erhalten = true. Liest keine Nutzerdaten.
select f.label as funktion,
       strpos(pg_get_functiondef(f.signature::regprocedure),
              'then l.price_cents::bigint * greatest(coalesce(l.quantity, 1), 1)') > 0
       or strpos(pg_get_functiondef(f.signature::regprocedure), 'preis-pro-stueck-v1') > 0
         as preis_pro_stueck,
       strpos(pg_get_functiondef('public._scan_credit_refresh(uuid)'::regprocedure),
              '''dealer_event''') > 0 as haendlerbonus_erhalten
from (values
  ('Sammlungswert', 'public.get_collection_valuation_data(text)'),
  ('Tageswert', 'public.capture_my_collection_value_snapshot()')
) as f(label, signature);
