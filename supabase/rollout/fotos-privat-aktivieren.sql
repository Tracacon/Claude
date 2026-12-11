-- Erst nach Ausrollen und Prüfung der neuen App-Version ausführen.
-- Betrifft nur die beiden Bild-Buckets, nicht die vorhandenen Dateien oder Scanner-Daten.
begin;
update storage.buckets
set public = false
where id in ('listing-photos', 'post-photos');
commit;
