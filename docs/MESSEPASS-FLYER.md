# Ein gemeinsamer Flyer-QR für den Messepass

Zeitfenster und Freigabe stellst du in der [Gewinnspiel-Regie](./MESSEPASS-REGIE.md) ein.
Der QR öffnet `/de/messepass`. Er enthält kein Los, keinen Einlasscode und keine
Ticketkennung. EVENTIM und der physische Einlass werden weder verknüpft noch verändert.
Erst ein Tippen auf **Los holen** speichert ein Los. Die Bestätigung zeigt Nummer und
Ziehungszeit; der kurze Ton ist optional. Das technische Cookie lässt denselben Browser
sein schon gespeichertes Los wiederfinden, auch wenn dieser eine Fehlermeldung oder keine
Antwort erhalten hat. Mit dem gemeinsamen Flyer ist eine Teilnahme pro Browser, nicht
pro Ticket oder Person, umsetzbar. Ein weitergeleiteter Link kann von anderen geöffnet
werden. Bei der Preisabholung vor Ort vergleicht das Team ausschließlich die gezogene Losnummer mit der Nummer in der geöffneten App und klickt dann „Preis übergeben“.

## Team und Druck

1. Zu der bereits verwendeten Basis-Migration `20261211180000_event_pass.sql` kommt
   `20261211200000_event_pass_flyer.sql` für die optionale Preisvorschau. Beide zuerst in
   der Testdatenbank prüfen. Keine Migration erzeugt echte Lose oder ändert die öffentliche Freigabe.
2. In **Profil → Messepass testen** eine normale Testrunde starten, dann **Gästeansicht öffnen**.
   Der Probe-Flyer benutzt die gleiche Oberfläche ohne Zugangscode und das getrennte
   Test-Cookie. Das echte Gewinnspiel dafür nicht freischalten. Die in der älteren Anleitung
   genannten Einlasscodes sind im neuen Flyer-Ablauf nicht mehr nötig.
3. Wenn die öffentliche Runde später ausdrücklich freigegeben ist, zeigt **Profil →
   Gewinnspiel verwalten** die Zahl der gespeicherten Lose je Runde. Die Ansicht aktualisiert
   sich bei geöffnetem Fenster regelmäßig. Preisnamen sind intern, bis das Team einzelne
   Preise unter **Gewinne auf dem Messepass** einblendet.
4. Über **Flyer-QR als SVG herunterladen** den gemeinsamen QR im tatsächlich veröffentlichten
   App-Browser erzeugen, damit er auf deren Adresse zeigt. Vor dem Druck mit einem Handy
   testen. Kein Druck auf Grundlage eines Vorschau- oder Lokal-Links.
5. Zeitfenster und Uhrzeiten beider Runden aus der bestätigten Organisation bei
   der Einrichtung in die Datenbank eintragen. Im Code steht keine öffentliche Runde.
   Beim Wiederöffnen bleibt ein bereits gespeichertes Los über die Runden hinweg dasselbe.

Hallenplan, Trade Area und App-Einstieg bleiben für Gäste verfügbar. Der Preisscanner merkt
sich sein festes Ziel bis zur Anmeldung bzw. Registrierung; er bleibt von den normalen
App-Rollen und Scanner-Einstellungen abhängig. Auf echten iPhones und Android-Geräten
mit und ohne Ton sowie schwachem WLAN vor dem Druck prüfen.

## Meldung auf dem Handy

Während der eigenen Ziehung aktualisiert sich der geöffnete Messepass automatisch.
Nur das vollständig passende Los zeigt die goldene Gewinnmeldung, auch wenn der
Gast gerade weiter unten auf der Seite liest. Die kurze Vibration ist optional und
hängt vom Gerät, Browser und der vorherigen Interaktion ab. Ohne Vibration oder bei
reduzierter Bewegung bleibt die Meldung lesbar. Das ist keine Hintergrund- oder
Push-Mitteilung. Zur Abholung die Losnummer in der geöffneten App zeigen.
