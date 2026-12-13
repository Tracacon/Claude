-- Zuerst den Worker auf Vorschau stellen. Nur zur Rücknahme, nicht bei der Einrichtung ausführen.
-- Bestehende Teamentscheidungen und Konten bleiben unverändert.
begin;
insert into public.dealer_portal_checkpoint(singleton,started) values (true,clock_timestamp())
on conflict (singleton) do update set started=greatest(excluded.started,public.dealer_portal_checkpoint.started);
update public.dealer_bookings set portal_live=false where portal_live;
commit;
