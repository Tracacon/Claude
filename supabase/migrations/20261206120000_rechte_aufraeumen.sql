-- Rechte aufräumen: Supabase gibt jeder neuen Tabelle automatisch volle Rechte für
-- Besucher (anon) und angemeldete Nutzer (authenticated). Bei diesen Tabellen hat bisher nur
-- Row Level Security den Zugriff verhindert. Hier nehmen wir alle Rechte weg, für die es keine
-- Regel gibt. An der App ändert sich nichts: Sie greift auf diese Tabellen nur über geprüfte
-- Funktionen oder mit dem Server-Schlüssel zu.
--
-- Darf mehrfach ausgeführt werden.

-- Nur für den Server: Abgleich, Instagram-Schlüssel, Check-in-Codes
revoke all on public.event_sync from anon, authenticated;
revoke all on public.instagram_sync from anon, authenticated;
revoke all on public.checkin_codes from anon, authenticated;

-- Beiträge, Fotos, Likes, Kommentare: Lesen und Schreiben nur über Funktionen
revoke all on public.posts from anon, authenticated;
revoke all on public.post_photos from anon, authenticated;
revoke all on public.post_likes from anon, authenticated;
revoke all on public.post_comments from anon, authenticated;

-- Termine und "bringe ich mit": Lesen bleibt erlaubt (eigene Regel), Schreiben nur über Funktionen
revoke all on public.events from anon, authenticated;
grant select on public.events to anon, authenticated;
revoke all on public.listing_events from anon, authenticated;
grant select on public.listing_events to anon, authenticated;

-- Check-ins: angemeldete Nutzer sehen ihre eigenen, Einchecken nur über Funktion
revoke all on public.checkins from anon, authenticated;
grant select on public.checkins to authenticated;

-- Sicherheitsnetz für alle Tabellen: Leeren (truncate) und Ähnliches darf niemand von außen
do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke truncate, references, trigger on public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;
