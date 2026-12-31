# Messe-Stationen und Weg in die App

## Messe-Stationen (besondere QR-Codes)

- Team: Profilmenü → **Messe-Stationen** (`/team/stationen`). Station anlegen, QR-Code herunterladen, ausdrucken, aufhängen.
- Jede Station hat einen eigenen Link `/qr/<code>`. Jedes Mitglied kann jede Station **einmal** einlösen.
- Wer nicht angemeldet ist, wird zur Anmeldung/Registrierung geschickt. Danach wird die Station automatisch eingelöst (wie beim Event-Check-in).
- Eine Station kann mehreres zugleich sein:
  - **Scan-Bonus:** Extra-Scans aufs Scan-Guthaben (Team/Admins scannen ohnehin ohne Guthaben).
  - **Stempel:** zählt für die Stempel-Rallye. Die Ergebnisseite zeigt die Stempelkarte („3 von 5“). Wer alle hat, zeigt die Seite am Tracacon-Stand. Ein Bonuslos in der Messepass-Ziehung kommt später im Messepass.
  - **Abzeichen:** erscheint im Profil unter „Abzeichen“.
  - **Goldenes Ticket:** nur der Erste bekommt es; nur er sieht den eingetragenen Preis.
- Der Kartenscanner der App (Preis-Check und Karten einscannen) erkennt Stations-QR-Codes im Kamerabild und löst die Station direkt aus. Nur Links dieser App (gleiche Adresse) zählen, fremde QR-Codes werden ignoriert. Erkennung: eingebaut im Browser (Android/Chrome), sonst `jsqr` (iPhone).
- Optional „Gültig ab/bis“ (deutsche Zeit). „Ausschalten“ macht den QR-Code sofort wirkungslos.
- SQL: [20261212090000_messe_stationen.sql](../supabase/migrations/20261212090000_messe_stationen.sql) einmal im Supabase SQL Editor ausführen (darf mehrfach laufen).

## Weg in die App mit Rückweg

- `/weiter/preis`: angemeldet direkt zum Preis-Check; sonst 10 Gratis-Scans ohne Konto (`/scannen/einstieg`). Nach dem Anlegen eines Kontos geht es automatisch zurück zum Preis-Check.
- `/weiter/messepass`: dasselbe zurück zum Messepass.
- Gedacht für den Knopf „Preis checken“ im Messepass für Gäste (baut der Messepass selbst).
- Ist der Messepass eingeschaltet (`EVENT_PASS_ENABLED`), steht „Messepass“ im Profilmenü.
