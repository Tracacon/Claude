-- NACH 20261229090000_messe_preischeck.sql UND 20261229110000_messe_preischeck_50.sql und erfolgreichem Test ausführen.
-- Zeitbeschränkt auf NYCS 03.01.2027, 10–18 Uhr MEZ; tatsächlicher Event-Zeitraum muss ebenfalls aktiv sein.
-- Der QR-Code selbst steht nicht in dieser Datei, nur sein SHA-256-Prüfwert.
-- Kein Zurücksetzen verbrauchter Zähler bei erneutem Ausführen.
do $$ begin
  if to_regprocedure('public.claim_messe_scan_with_left(uuid,text,uuid)') is null then
    raise exception '50-Scan-Limit-Migration fehlt: Messe-Modus nicht freigeschaltet.';
  end if;
  if not exists (select 1 from public.events e where e.id='c770cd6b-d38a-4269-ab29-d157e2c71f03' and e.published
    and e.starts_at < '2027-01-03T18:00:00+01:00'::timestamptz
    and e.ends_at > '2027-01-03T10:00:00+01:00'::timestamptz) then
    raise exception 'New Year Cardshow fehlt, ist unveröffentlicht oder hat kein passendes Zeitfenster.';
  end if;
  insert into public.messe_scan_events as m(event_id,code_hash,opens_at,closes_at,enabled,scan_max,ai_max)
  values ('c770cd6b-d38a-4269-ab29-d157e2c71f03','2356b27b8004413a4a82f9dd8057b28050f99e6b406aa3afe3df8ba9b6ee2067',
    '2027-01-03T10:00:00+01:00'::timestamptz,'2027-01-03T18:00:00+01:00'::timestamptz,true,25000,20000)
  on conflict(event_id) do update set enabled=true where m.code_hash=excluded.code_hash
    and m.opens_at=excluded.opens_at and m.closes_at=excluded.closes_at;
  if not found then raise exception 'Abweichender Messe-QR oder Zeitraum bereits konfiguriert; nichts überschrieben.'; end if;
end $$;
select event_id,enabled,opens_at,closes_at,scan_max,ai_max,scans,ai_calls
from public.messe_scan_events where event_id='c770cd6b-d38a-4269-ab29-d157e2c71f03';
-- Not-Aus (nur bei Bedarf, einzeln ausführen):
-- update public.messe_scan_events set enabled=false where event_id='c770cd6b-d38a-4269-ab29-d157e2c71f03';
