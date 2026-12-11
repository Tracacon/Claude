# Messepass: Besucher, Team und Beamer

Status: neuer, separater App-Bereich. Änderungen an Scanner, Scan-Guthaben, Katalog und Bestand sind nicht Bestandteil davon. Der Link „Preis checken“ nutzt die bestehende Freigabe und erscheint nicht für Gäste oder andere Konten ohne Zugriff.

- Besucher: `/de/messepass` (auch `/en/messepass`), Hallenplan und Rundgang ohne Anmeldung. Ein gemeinsamer Flyer-QR öffnet diese Seite. Ein Code am Einlass ordnet das Los der richtigen Runde zu.
- Team: `/de/team/messepass` (nur Team und Admin). Preise je Runde vor der Ziehung eintragen, dann beim passenden Preis „Los ziehen“. „Nicht da · neu ziehen“ überspringt das alte Los und zieht direkt für dasselbe Geschenk neu. Ein übergebener Preis verschwindet aus der Auswahl.
- Beamer: `/de/messepass/buehne`. Das ist nur die Anzeige, ohne Bedienung oder Abholcodes. Im Browser für die Bühne im Vollbild öffnen. Die Nummer wird auf dem Server gezogen und gespeichert; die Animation zeigt sie nur an.
- Abholung: Geöffnete App zeigen, angezeigten Abholcode eingeben und das Eintrittsticket für die richtige Runde am Übergabeplatz prüfen. Die Nummer auf dem Beamer allein reicht nicht. Die Losseite kann aktualisiert werden.

## Vor dem Übernehmen

1. Die SQL-Datei [20261211180000_event_pass.sql](../supabase/migrations/20261211180000_event_pass.sql) in der Testumgebung ausführen. Sie ist rein ergänzend und legt **kein** echtes Gewinnspiel an.
2. In der Testdatenbank zwei Einträge in `public.event_pass_rounds` mit `event_slug = 'das-k'` und `bucket = 'early'` bzw. `'late'` anlegen. Jeweils `opens_at`, `cutoff_at`, `starts_at` und `ends_at` als Zeitstempel mit korrektem Zeitzonen-Offset eintragen. Fenster für die Anmeldung dürfen sich nicht überschneiden, ebenso die Fenster der Ziehungen nicht.
3. Nur in der Testumgebung für die Probe setzen: `EVENT_PASS_ENABLED=true` und zwei unterschiedliche Cloudflare-Secrets `EVENT_PASS_EARLY_CODE` / `EVENT_PASS_LATE_CODE`. Erlaubt sind 6–20 Buchstaben und Ziffern. In Produktion bleibt die Funktion aus, bis Team, Ablauf und Zeiten bestätigt sind.
4. Vor Freigabe: Datenbankprüfung und Gast-/Team-/Beamer-Test mit zwei Handys, auch im WLAN am Einlass. Teilnahme- und Aufbewahrungsregeln, Anmeldeschluss der zweiten Runde, Team-Zugänge, Beamer und organisatorischen Ausfallplan bestätigen. Dann Zeiten und zufällige Codes in der richtigen Umgebung setzen und den echten öffentlichen Link testen. Erst danach QR drucken. Keine Zugangsdaten im GitHub-Kommentar.

## Grenze des gemeinsamen QR-Codes

Ein Code pro Runde und ein Los pro Browser sind keine eindeutige Prüfung je Eintrittsticket. Der Code kann weitergegeben und Browser-Speicher gelöscht werden. Die App speichert bei dieser Variante weder Name noch E-Mail noch Ticketnummer. Das Team prüft das Eintrittsticket und den Abholcode am Übergabeplatz. Das ersetzt keine automatische Teilnahmeprüfung; dafür wäre ein nachweisbarer Ticket-Check-in mit einer eindeutigen Ticketkennung nötig. Wenn verbindlich genau ein Los je Person/Ticket verlangt ist, die gemeinsame Code-Variante nicht dafür bewerben.

Das App-Los lebt im aktuellen Browser. Wer das Los auf einem anderen Gerät öffnet oder die Website-Daten löscht, sieht es dort nicht. Zeitgrenzen sind serverseitig verbindlich, und die Anmelde-/Ziehaktionen sind vom öffentlichen Beamer getrennt. Falls die Anzeige die Verbindung verliert, zeigt sie einen Offline-Hinweis statt eines neuen Ergebnisses.
