-- Scanner-Test: Zu Fotos aus der Kamera-App wird zusätzlich das ganze Foto (verkleinert) gespeichert
-- (Name …_ganz.jpg). So lässt sich prüfen, ob der Scanner die Karte richtig ausgeschnitten hat,
-- z. B. beim Scannen aus dem Binder mit Nachbarkarten im Bild. Nur Team und Verwaltung, nicht öffentlich.
-- Darf auch mehrmals laufen.

drop policy if exists "scan_tests_insert_team" on storage.objects;
create policy "scan_tests_insert_team"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'scan-tests'
    and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ '^[0-9a-f-]{36}/[a-z0-9]{8,16}_(karte|rand|ganz)\.jpg$'
    and exists (select 1 from public.profiles where id = auth.uid() and role::text in ('team', 'admin'))
  );
