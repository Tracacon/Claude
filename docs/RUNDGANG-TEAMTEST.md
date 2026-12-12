# DAS K: abgeschirmter Rundgang-Test

Die öffentliche Verlinkung am Hallenplan bleibt der bisherige Solo-Rundgang. Der neue Link erscheint beim DAS-K-Termin nur für Team/Admin und nur bei aktivem Testschalter. Die Kopie enthält den Stand v20 des Hallenplans mitsamt den öffentlichen, komprimierten Spielgrafiken.

## Testumgebung
- Die Durable-Object-Bindung `RUNDGANG_RAUM` und ihre SQLite-Migration stehen ausschließlich im Wrangler-Abschnitt `staging`. Einen Stage-Build zuerst prüfen; der normale App-Worker hat keine Raum-Bindung. Auf Produktion weder `RUNDGANG_TEST` noch `RUNDGANG_FOTO_TEST` setzen.
- Auf dem Staging-Worker `RUNDGANG_TEST=1` setzen, zwei getrennte Team-Testkonten benutzen. Eine Instanz bis acht Konten pro Raum. Admins können aus demselben Raum gemeldete Nachrichten ansehen. Räume werden nicht öffentlich gelistet.
- `RUNDGANG_FOTO_TEST` standardmäßig aus lassen. Erst nach Freigabe der vorgesehenen Fotoverarbeitung im Teamtest aktivieren; mit freigegebenem Testbild prüfen. Vorgeschlagen werden nur feste Werte für Oberteil, Haarfarbe, Frisur und Brille. Der Farbton der Figur lässt sich manuell ändern. Die App speichert kein Ausgangsfoto; nur bestätigte Figurenauswahl lokal am Gerät. Vorschlag und Änderungen bleiben bis zur Bestätigung privat.
- Cloudflare-Wrangler-Migration ist erforderlich; kein Supabase-SQL. Eine Abschaltung verhindert neue Verbindungen. Bestehende Testverbindungen werden höchstens bis zur erneuten Prüfung nach 30 Minuten weitergeführt.
- Kein Sprachchat, keine öffentliche Freischaltung, kein automatisches Wiederverbinden, keine Kontosynchronisierung der Figur. Vor Veröffentlichung echten Staging-Test mit App-Anmeldung, gesonderten Moderationsablauf, Kapazitäts-/Mobilnetztest sowie Foto- und Aufbewahrungsregeln abschließen.

## Datenschutz und Betrieb
Dasselbe App-Origin entscheidet anhand des angemeldeten Profils. Browser bekommen keine internen Kontoschlüssel anderer Personen. Einladung enthält nur den Raumschlüssel und funktioniert ohne passende App-Anmeldung nicht. Im Raum werden Nachrichten nur bei räumlicher Nähe und freien Sichtwegen an nicht blockierte Konten gesendet. Normale Nachrichten sind flüchtig (begrenzt letzte empfangene Nachrichten für Meldemöglichkeit). Erst gemeldete Nachrichten und Raumsperren werden für bis zu sieben Tage in diesem Testraum gespeichert; ein täglicher Aufräumlauf entfernt abgelaufene Einträge. Keine Änderung an Event-Zusagen, QR-Check-in, Losnummern, Händlerdaten oder Ticketkauf.

## Prüfpfad
1. Als Gast einzeln starten. Ein Gast und ein reguläres Mitglied kommen nicht in den Teamraum.
2. Zwei getrennte Browserprofile mit Teamkonten: zweiten Browser über Einladungslink starten, am Vorplatz aufeinander zugehen, aus der Nähe schreiben.
3. Kamera wechseln; Figur vor dem Start in der 360°-Ansicht drehen und Auswahl übernehmen. Falls Kamera an einer Wand nicht sicher hinter die Figur passt, fällt sie auf Ich-Sicht zurück.
4. Eine Nachricht melden und in derselben Runde als Admin ansehen. Profil blockieren; die Gegenstelle wird ausgeblendet und Nachrichten werden nicht mehr gegenseitig zugestellt.
5. Lokal: `npm run check`. Browserprobe `node tests/walkthrough/integration.cjs` benötigt Playwright, Chromium und Miniflare; `CHROMIUM` und optional `TOUR_MINIFLARE` zeigen auf die installierten Testprogramme. Die Browserprobe nutzt synthetische Sitzungen und einen simulierten Bildvorschlag, keine echten Fotos oder Produktionsdaten.
