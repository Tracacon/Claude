# Navigation: Wege der TRACACON-App
Stand: 23.12.2026. Ziel: gleichbleibende Reihenfolge, übersichtliche Einstiege und kontexttreues Zurück. Keine neuen fachlichen Freigaben, keine SQL-Migration.

## Fünf Hauptbereiche
**Start → Termine → Scannen → Marktplatz → Profil.** Dieselbe Abfolge für Wischen und sichtbare Navigation, im Desktop-Header von Logo bis Avatar. Wischen zur Scan-Seite öffnet den Einstieg, nicht die Kamera. Tippen auf „Scannen“ öffnet bei Mitgliedern sofort die Kamera. Ein Scan aus der Sammlung ist ein Unterweg, kein Hauptreiter. Hauptbereiche haben keinen Zurück-Pfeil.

| Einstieg | Nutzerweg / Rückweg |
|---|---|
| Start | Feed, Event-Vorschau, Suche, Aktivität, Nachrichten, Erstellen. Details gehen zum tatsächlichen Einstieg zurück. |
| Termine | Event → Hallenplan/3D, Mitbringen, Händler-Challenge, Messepass, Station/Einlass; Event-Unterseiten zurück zum Event/entsprechenden Abschnitt, Event selbst zum tatsächlichen Einstieg bzw. Termine bei Direktlink. |
| Scannen | Preis-Check (Gast: transparenter Einstieg, Anmeldung optional für Suche); aus Binder/Erstellen: Sammlungsscan/Binderseite, danach zurück in den Ursprung. |
| Marktplatz | Filter → Inserat → Anbieterprofil/Kontakt; Filter/Quelle beim Rückweg erhalten. Bearbeitung zurück zum Inserat, Sammlungskarte zum zugehörigen Binder. |
| Profil | Sammlung → Inserate → Beiträge → Abzeichen; Händler haben zusätzlich Shop zuerst. Reiterwischen bleibt im Profil, auch am Rand. Profilmenü: eigene Inserate, Suchaufträge, Messepass, Einstellungen, Feedback, am Handy dunkle Ansicht und Sprache, ggf. Team, Ansicht wechseln, Abmelden. |
| Sammlung | Binder → Karte → Bearbeiten bzw. neuer Binder. Bei direktem Binderlink Rückfall Sammlung; bei Einstieg aus Beitrag/anderem Bereich tatsächlicher Ursprung. |
| Andere Profile | Folgen/Folgt → jeweiliges Profil; bei 3D-Einstieg ausdrücklich zurück zum Rundgang; Gastanmeldung behält das Profilziel. |
| Händler | Event-/Buchungsübersicht chronologisch, Shop, Händlerprofil, ggf. Standwerkzeuge entsprechend freigegebener Rolle; Gastregistrierung aus Händler-Einstieg behält Messeauswahl. |
| Team | Profilmenü → Teamübersicht → Termine & Check-in, Tageskasse/Einlass, Messepass/Tests, Stationen, Händler, Challenge, Rollen, Zahlen, Feedback/Moderation, Generator. Detail/Anzeige → zugehörige Teamaufgabe → Teamübersicht → Profil. |
| Admin | Nur echte Administratoren: Nutzer-/Rollenverwaltung als eigener Weg. Händler-/Besuchervorschau ändert keine Berechtigungen. Ansichtwechsel ersetzt alte Ansicht statt sie als normales Back-Ziel stehen zu lassen. |
| Anmeldung | Anmelden/Registrieren als Alternativen. Passwort vergessen → Anmelden. Gültige interne Zielcodes (Event, Profil, Karte, Beitrag) erhalten Ziel nach Login/Registrierung; keine automatische Interaktion. QR-/Messepass-Wege bleiben erhalten. |
| Rechtliches/App | Impressum, Datenschutz, Regeln, App-Installation bleiben per Footer bzw. vorgesehenem Einstieg erreichbar. Kein Eingriff in native Browser-/Installationsmechanik. |

## Konkrete Korrekturen
- Hauptbereiche und Rückfallhierarchie unabhängig von der aktuellen Sprache; aktive Reiter auch auf Unterseiten; einzelner Rückweg für Header-Pfeil, Rücklink und Randgeste.
- Reiter/Filter/Anker werden beim Rückweg zur früheren Seite berücksichtigt. Keine unnötigen Formular-Zwischenschritte. Interne Rücksprungziele werden validiert; externe und Traversal-Ziele verworfen.
- Wischbereiche für horizontal scrollende Inhalte, Profilreiter, 3D/Canvas, native Dialoge und Profilmenüs voneinander getrennt. Randgeste und Hauptwischen haben dieselbe 28-px-Grenze.
- Desktop-Profilavatar führt direkt zum Profil; Menü daneben. Auf Mobilgeräten ist das Menü im eigenen Profil. Zwischen 640 und 767 px bleiben Fußzeilen-Sprache, Theme und Abstände sichtbar. Sprachwechsel bewahrt Reiter, Filter und Anker.
- Nur selbsterklärende Hinweise in der Teamübersicht entfernt, wichtige Sicherheits-, Rechte-, Login- und Bedienhinweise bleiben. Rollenwahl nicht noch einmal bei bereits zugeordneten Händler- oder Teamkonten.
- Händlertermine: kommend aufsteigend, vergangen absteigend. Keine Änderung der fachlichen Ereignisdaten.

## Prüfgrenze
Statische Prüfung der App-Routen, Linkziele, Zugangsprüfungen, Rücknavigation und Gesten. Regressionen durch Unit- und lokale Playwright-Tests, ausschließlich mit synthetischen Konten und Mock-Supabase. Kein echtes Ticket, QR-Check-in, Einlass, Zahlung, Odoo-Buchung, Admin-Echtkonto, Live-Karten-KI oder Veröffentlichung ausgelöst. Native iOS-/Android-Gesten, Safari/PWA-Installation, Kamera, Supabase-RLS und reale 3D-Rückkehrposition brauchen weiterhin einen tatsächlichen Geräte-/Live-Test; ein lokaler Chromium-Test beweist diese nicht.
