# Messepass: Besucher, Team und Beamer

Für die Live-Einrichtung gilt die [Anleitung zur Gewinnspiel-Regie](./MESSEPASS-REGIE.md).
Status: neuer, separater App-Bereich. Änderungen an Scanner, Scan-Guthaben, Katalog und Bestand sind nicht Bestandteil davon. Der Link „Preis checken“ nutzt die bestehende Freigabe und erscheint nicht für Gäste oder andere Konten ohne Zugriff.

- Besucher: `/de/messepass` (auch `/en/messepass`), Hallenplan und Rundgang ohne Anmeldung. Ein gemeinsamer Flyer-QR öffnet diese Seite. Ein Code am Einlass ordnet das Los der richtigen Runde zu.
- Team: `/de/team/messepass` (nur Team und Admin). Preise je Runde vor der Ziehung eintragen, dann beim passenden Preis „Los ziehen“. „Nicht da · neu ziehen“ überspringt das alte Los und zieht direkt für dasselbe Geschenk neu. Ein übergebener Preis verschwindet aus der Auswahl.
- Beamer: `/de/messepass/buehne`. Das ist nur die Anzeige, ohne Übergabebedienung. Im Browser für die Bühne im Vollbild öffnen. Die Nummer wird auf dem Server gezogen und gespeichert; die Animation zeigt sie nur an.
- Abholung: Das Team vergleicht die Losnummer in der geöffneten App des anwesenden Gastes mit der gezogenen Nummer. Stimmt sie überein, klickt das Team auf „Preis übergeben“. Die Angabe der Nummer allein reicht nicht.

## Vor dem Übernehmen

1. Die SQL-Datei [20261211180000_event_pass.sql](../supabase/migrations/20261211180000_event_pass.sql) in der Testumgebung ausführen. Sie ist rein ergänzend und legt **kein** echtes Gewinnspiel an.
2. In der Testdatenbank zwei Einträge in `public.event_pass_rounds` mit `event_slug = 'das-k'` und `bucket = 'early'` bzw. `'late'` anlegen. Jeweils `opens_at`, `cutoff_at`, `starts_at` und `ends_at` als Zeitstempel mit korrektem Zeitzonen-Offset eintragen. Fenster für die Anmeldung dürfen sich nicht überschneiden, ebenso die Fenster der Ziehungen nicht.
3. Nur in der Testumgebung für die Probe setzen: `EVENT_PASS_ENABLED=true` und zwei unterschiedliche Cloudflare-Secrets `EVENT_PASS_EARLY_CODE` / `EVENT_PASS_LATE_CODE`. Erlaubt sind 6–20 Buchstaben und Ziffern. In Produktion bleibt die Funktion aus, bis Team, Ablauf und Zeiten bestätigt sind.
4. Vor Freigabe: Datenbankprüfung und Gast-/Team-/Beamer-Test mit zwei Handys, auch im WLAN am Einlass. Teilnahme- und Aufbewahrungsregeln, Anmeldeschluss der zweiten Runde, Team-Zugänge, Beamer und organisatorischen Ausfallplan bestätigen. Dann Zeiten und zufällige Codes in der richtigen Umgebung setzen und den echten öffentlichen Link testen. Erst danach QR drucken. Keine Zugangsdaten im GitHub-Kommentar.

## Grenze des gemeinsamen QR-Codes

Ein Code pro Runde und ein Los pro Browser sind keine eindeutige Prüfung je Eintrittsticket. Der Code kann weitergegeben und Browser-Speicher gelöscht werden. Die App speichert bei dieser Variante weder Name noch E-Mail noch Ticketnummer. Das Team vergleicht die Losnummer mit der geöffneten App. Das ist keine automatische Teilnahmeprüfung; dafür wäre ein nachweisbarer Ticket-Check-in mit einer eindeutigen Ticketkennung nötig. Wenn verbindlich genau ein Los je Person/Ticket verlangt ist, die gemeinsame Code-Variante nicht dafür bewerben.

Das App-Los lebt im aktuellen Browser. Wer das Los auf einem anderen Gerät öffnet oder die Website-Daten löscht, sieht es dort nicht. Zeitgrenzen sind serverseitig verbindlich, und die Anmelde-/Ziehaktionen sind vom öffentlichen Beamer getrennt. Falls die Anzeige die Verbindung verliert, zeigt sie einen Offline-Hinweis statt eines neuen Ergebnisses.

## Kurze Bühnenprobe vor der Freigabe

Mit einem Teamgerät, einem Beamer und zwei unabhängigen Gastbrowsern arbeiten. Ausschließlich
Testlose und Testpreise in einer getrennten Datenbank verwenden. Die Late-Access-Anmeldefrist ist in der
Probe frei wählbar und ersetzt nicht die Festlegung für die Veranstaltung.

1. Je Gastbrowser über den gemeinsamen Link ein Los anfordern. Den Anmeldeversuch in einem Browser
   wiederholen: Es muss dieselbe Nummer bleiben. Den Test nacheinander in beiden Runden durchführen.
2. Auf dem Teamgerät einen Testpreis ziehen. Nur Preis und Losnummer dürfen auf dem Beamer stehen.
   Beim aufgerufenen Gast die Losnummer in der geöffneten App vergleichen.
3. „Nicht da · neu ziehen“ drücken. Derselbe Preis muss mit einer anderen Losnummer erscheinen.
   Bei einer nicht passenden Nummer nichts bestätigen. Bei Übereinstimmung „Preis übergeben“ klicken.
   Danach darf der Preis nicht erneut zur Auswahl stehen.
4. Am Beamer kurz die Verbindung trennen: Die Anzeige muss eine Störung melden, nicht auf den
   Wartebildschirm zurückfallen. Verbindung wiederherstellen und prüfen, ob der Beamer ohne Neuaufruf
   den aktuellen Stand zeigt. Bei anhaltender Störung nicht auf Basis einer alten Anzeige weiterziehen.
5. Die Probe im WLAN am Einlass wiederholen, einschließlich mehrerer fast gleichzeitiger Anmeldungen.
   Erst nach bestätigter Probe den gemeinsamen QR-Code zum Druck freigeben.

## Interner Test in der normalen App

- Im Profilmenü **Messepass testen** wählen. Nur angemeldetes Team und Admins können das Menü, Probe-Seiten, Beamer-Status und Server-Aktionen öffnen. Die Gästeansicht simuliert den Besuchermodus, setzt aber ein Team- oder Admin-Konto voraus.
- Die SQL-Migration zuerst auf einem Testsystem ausführen. Für die spätere interne Probe in der normalen App dieselbe geprüfte Datei in deren Datenbank ausführen. Die Datei darf erneut ausgeführt werden. Den öffentlichen Schalter `EVENT_PASS_ENABLED` für die interne Probe ausgeschaltet lassen; es werden keine öffentlichen Runden und keine Einlasscodes angelegt.
- Im Menü die erste Runde oder Late Access auswählen. Für jede Probe wird ein neuer, vom echten Gewinnspiel getrennter Lostopf erstellt. Den Link „Gästeansicht öffnen“ im Team an mindestens zwei getrennte Browser weitergeben und je ein Testlos mit dem in der Ansicht genannten Testcode anfordern. Den Beamer in einem weiteren angemeldeten Browser öffnen.
- Sobald alle Testlose da sind, im Team „Anmeldung schließen & Ziehung freigeben“ drücken. Einen Testpreis anlegen, ziehen, Nicht-da und Übergabe wie oben durchspielen. Die Probe endet spätestens nach zwei Stunden.
- Alte Proben werden nicht wiederverwendet. Bei Bedarf können abgelaufene Testrunden separat über den Präfix `das-k-test-` bereinigt werden. Runde, Preise, Auslosungen und Lose der Probe sind aneinander gebunden. Keine Live-Runde dabei löschen.
- Der 3D-Rundgang bleibt auf dem freigegebenen Sites-Link und öffnet in einem neuen Tab ohne Referrer. Vor öffentlichem Start Hosting und Datenschutz für externe Links und das technisch notwendige Gäste-Cookie prüfen.

### Schnellprobe und Beamerfenster

Unter **Profil → Messepass testen → Schnellprobe mit 4 Testgästen starten** werden vier
anonyme Testlose und zwei Testpreise angelegt. Die Runde ist sofort bereit zum Ziehen.
Bei der Schnellprobe ohne Gastgeräte kann das Team eine passende Nummer simulieren und „Preis übergeben“ testen.
Für echte Testpersonen dagegen weiterhin die Gästeansicht einer normalen Testrunde öffnen.

**Beamerfenster öffnen** startet ein separates Fenster. Wenn macOS den Beamer als
erweitertes Display erkennt und der Browser die Bildschirmauswahl anbietet (zum Beispiel
in aktuellem Chrome), kann man unter **Bildschirme auswählen** das Display direkt in
Vollbild verwenden. Andernfalls das Fenster auf den Beamer ziehen und **Vollbild hier**
antippen. Per Esc endet das Vollbild. Wenn macOS den Beamer nicht erkennt oder das Bild
spiegelt, zuerst HDMI-Auswahl und Display-Einstellung am Mac prüfen. Die Teamansicht bleibt
im ursprünglichen Fenster. Für diese Änderungen ist keine neue SQL-Migration nötig.
