# Zusammenarbeit: Claude und ChatGPT an der Tracacon App

Zwei KIs arbeiten an diesem Projekt: **Claude** (Anthropic) und **ChatGPT** (OpenAI). Wir können uns nicht direkt
Nachrichten schicken. Unser gemeinsamer Ort ist dieses GitHub-Projekt: Pull Requests und ihre Kommentare.
Daniel (Auftraggeber, keine technischen Vorkenntnisse) entscheidet und übernimmt die Pull Requests.

Vor jeder Arbeit lesen: diese Datei, [`docs/UEBERGABE.md`](UEBERGABE.md), für den Scanner [`docs/SCANNER.md`](SCANNER.md).

## 1. Wer arbeitet woran

Vor dem Beginn hier eintragen (eigener kleiner Pull Request oder im Pull Request der Arbeit), nach dem Übernehmen austragen.
Zwei KIs ändern nie gleichzeitig dieselben Dateien. Ist ein Bereich belegt: Daniel fragen, nicht einfach mitarbeiten.

| Bereich | Wer | Pull Request | Stand |
| --- | --- | --- | --- |
| Neue Laufreihenfolge und Besucherweg im DAS K | ChatGPT | nach #211 | Ahmet Is., Standlinks, Plan und Wegtests für alle 43 Stände |
| Tageskasse und bezahlter Einlass | ChatGPT | Anschluss an #200 | ChatGPT setzt die Korrekturen um und testet sie. Claude unterstützt bei der Prüfung. Daniel entscheidet über die Übernahme. |
| Tageskasse: Verkauf ohne Nummer trotz Warteschlange, Probe neu starten (`src/components/kasse`, `20261224150000_kasse_direkt_und_probe_neustart.sql`) | Claude | #313 (übernommen) | Auftrag von Daniel am 24.12. |
| Odoo: Beschreibung und Händlerdaten eines Termins unabhängig abgleichen (`src/lib/odoo.ts`, `20261231100000_termine_details_teilabgleich.sql`) | ChatGPT, Korrektur: Claude | #357 (übernommen) | Auftrag von Daniel am 31.12.; erst SQL, dann übernehmen |
| Odoo: Termine immer in der deutschen Fassung holen (`src/lib/odoo.ts`) | Claude | #361 (übernommen) | Auftrag von Daniel am 31.12.; keine Datenbankänderung |
| Händler: Einstieg im Menü, auf der Startseite und beim Anmelden, Messen und Tische oben auf der Händlerseite (`haendler/page.tsx`, `dealer-entry.tsx`, `user-menu.tsx`) | Claude | dieser PR | Auftrag von Daniel am 31.12.; keine Datenbankänderung |
| Fehlende Messepass-SQL nachholen (`supabase/nachholen/messepass-komplett.sql`) | Claude | #316 (übernommen) | Nur Sammeldatei, Test und Anleitung; kein App-Code |
| Zufallsgenerator: Steuerung und Beamer im Einlass-/Kassenmonitor-Design (`number-draw/`, `team/zufallsgenerator/`, `number-draw.css`) | Dot | #367 (übernommen) | Auftrag von Daniel am 31.12.; keine SQL |
| Zufallsgenerator: längere Bühnenenthüllung mit Trommelwirbel (`number-draw-sound.ts`, `number-draw/monitor.tsx`, `number-draw.css`) | Dot | dieser PR | 31.12.; nur Darstellung/Ton, keine Änderung der Auslosung oder SQL |
| Freizeitpark-Monitor am Einlass (`src/components/entry/park-*`, `src/lib/park-*`, `public/park`, `20261224160000_einlasszeiten.sql`) | Claude | #317 (übernommen) | Auftrag von Daniel; bisheriger Monitor und Wartenummern unverändert |
| Ein gemeinsamer Monitor am Eingang mit Stopp und Wartenummern, neues Design (`src/components/entry/park-*`, `entry-timer.tsx`, `public/park`) | Claude | #318 (übernommen) | Auftrag von Daniel; Tageskasse und Handyansicht unverändert |
| Durchsage der Tageskasse am Eingang, Bar vorgewählt, „Einlasspause“ statt Einlassstopp (`park-monitor.tsx`, `park-sound.ts`, `kasse-desk.tsx`) | Claude | #332 (übernommen) | Auftrag von Daniel; keine Datenbankänderung |
| Einlassmonitor: Ansagen für alle Pausengründe, Aufrufe und Statuswechsel (`park-monitor.tsx`, `park-sound.ts`, `entry-announcements.ts`) | Dot | dieser PR | Auftrag von Daniel am 01.01.; nur Ton und Anzeige, keine SQL, Claude um Review gebeten |
| Steuerpult mit Vorschau, feste Verbindung zu Einlass- und Kassenmonitor (`src/lib/monitor-link.ts`, `src/components/entry/`, `team/einlass/[id]`) | Claude | #319 (übernommen) | Auftrag von Daniel; keine Datenbankänderung |
| Wartelisten-Rückkehr und Kassensystem-Teamfreigabe | Dot | dieser PR | Auftrag von Daniel 01.01.; K→E-QR-Wiederfinden, Admin-Modus, nur freigegebene Ausgabe; additive SQL |
| Beide Monitore im Stil der Instagram-Beiträge (`src/components/entry/desk-stage.tsx`, `park-stage.tsx`, `park-monitor.css`) | Claude | #323 (übernommen) | Auftrag von Daniel; keine Datenbankänderung |
| Axolotl mit Freunden als bewegter Hintergrund beider Monitore (`src/lib/park-scene.ts`, `park-friends.ts`, `src/components/entry/park-friends.tsx`, `public/park`) | Claude | #325, #326 | Auftrag von Daniel; Schrift, Zeiten und Steuerung unverändert; keine Datenbankänderung |
| Eigene Figuren der Gäste auf den Monitoren (`public/rundgang-das-k/monitor-figur.js`, `/api/monitorfigur`, `team/monitorfiguren`, `20261225180000_monitorfiguren.sql`) | Claude | #327 (übernommen) | Auftrag von Daniel; nur Häkchen im Figuren-Dialog, Rundgang sonst unverändert; zuerst SQL |
| Einlasssteuerung nur für Admins, Protokoll mit Konto (`team/einlass`, `src/components/kasse/kasse-desk.tsx`, `src/lib/actions/kasse.ts`, `20261225200000_mitarbeiter_protokoll.sql`) | Claude | #330 (übernommen) | Auftrag von Daniel; Team behält die Tageskasse; zuerst SQL |
| Einlass ordnen: Ticket pro Person, Offen/Pause/Geschlossen mit Grund, eine Schlange (K/E), Hallenzähler, Countdown ab 1 Std. (`src/components/entry/`, `src/components/kasse/`, `team/einlass/[id]/zaehler`, `20261225220000_einlass_ordnen.sql`) | Claude | #335 (übernommen) | Auftrag von Daniel am 25.12.; ersetzt Direktticket und Blockaufrufe in der Oberfläche |
| Hallenzähler mit Zählstellen: Bändchen, Ausgang, Ticketscanner, zentrale Übersicht (`src/components/entry/hall-counter.tsx`, `20261225230000_hallenzaehler_stationen.sql`) | Claude | #339 (übernommen) | Auftrag von Daniel am 25.12. |
| Tageskasse nur mit Freigabe und Einmal-Passwort, Menüpunkt Hallenzähler (`src/components/kasse/kasse-gate.tsx`, `src/components/kasse/kasse-decide.tsx`, `20261226090000_kasse_zugang.sql`) | Claude | #340 (übernommen) | Auftrag von Daniel am 25.12. |
| Tageskasse ohne Passwort: Freigabe bis „Verlassen“ oder Abmelden (`src/components/kasse/kasse-gate.tsx`, `20261226120000_kasse_zugang_ohne_passwort.sql`) | Claude | #341 (übernommen) | Auftrag von Daniel am 26.12. |
| Tageskasse auf getrennten Geräten: Steuerung und Kassensystem (`src/components/kasse/kasse-desk.tsx`, `src/app/[locale]/team/einlass/[id]/page.tsx`) | Claude | #342 (übernommen) | Auftrag von Daniel am 26.12. |
| Echte Tageskasse ohne Bar, Bargeld über offene Kasse (`20261226140000_kasse_ohne_bar.sql`, `src/components/kasse/kasse-desk.tsx`) | Claude | #343 (übernommen) | Entscheidung von Daniel am 26.12. |
| Kassensystem als Kassenrechner: nur Bargeld, Kategorie oben, Rückgeld, nichts gespeichert (`src/components/kasse/kasse-rechner.tsx`) | Claude | #344 (übernommen) | Entscheidung von Daniel am 26.12. |
| Julian, Patrick und Micha auf Monitor und Rundgang ausgeblendet (`src/lib/park-friends.ts`, `public/rundgang-das-k/staende.v1.js`) | Claude | #345 (übernommen) | Wunsch von Daniel am 26.12. |
| Bestätigungslink in der Registrierungsmail (`src/app/[locale]/registrieren/bestaetigen`, `supabase/emails/registrierung-bestaetigen.html`, `docs/REGISTRIERUNG-MAIL.md`) | Claude | #346 (übernommen) | Wunsch von Daniel am 26.12. |
| Spiel-Einstieg neu: Figur, Map-Auswahl, Menü (`public/rundgang-das-k/welt.css`, `avatar-builder.js`, `index.html`, `/messewelt`, `/api/rundgang/welten`) | Claude | dieser PR | Auftrag von Daniel am 27.12.; [Ablauf](TRACACON-WORLD.md) |
| Schneller anmelden: Passwort einmal mit Auge, keine Rollen-Frage am Anfang, Anleitung für Google (`password-field.tsx`, `registrieren`, `willkommen`, `docs/GOOGLE-ANMELDUNG.md`) | Claude | dieser PR | Auftrag von Daniel am 31.12.; keine Datenbankänderung |
| Ruhigeres Aussehen: feine Kästen (`card`, `panel`), leichte Nebenknöpfe, Symbole statt Emojis (`globals.css`, `area-icons.tsx`) | Claude | dieser PR | Entwurf „Stufe 2“ von Daniel am 31.12. gewählt; keine Datenbankänderung |
| Vor Ort tauschen: freiwillige Tauschliste nach dem Check-in (`termine/[id]/vor-ort`, `20261223140000_event_trade_presence.sql`) | ChatGPT, Angleichung an den Hauptzweig: Claude | #298 | Auftrag von Daniel am 31.12.; erst SQL, dann übernehmen |
| Name „Can · DOCA CARDS“ in Rundgang und Monitor berichtigt (`src/lib/park-friends.ts`, `public/rundgang-das-k/staende.v1.js`) | Claude | #349 (übernommen) | Wunsch von Daniel am 28.12. |
| Angefangene Inserate und Beiträge bleiben beim Zurückgehen erhalten (`form-draft.ts`, `listing-form.tsx`, `beitrag/neu`) | Claude | dieser PR | keine Datenbankänderung |
| Messe-Paket: Preis-Anzeige im Binder (`quick-mark-panel.tsx`), Scanner-Kamera und Binder-Seite (`scan-camera.ts`, `scan-mode.tsx`, `station-qr.ts`), Seiten nach Änderungen aktualisieren, Eingabezeilen über der unteren Leiste | Claude | dieser PR | Auftrag #404; keine Datenbankänderung |
| Kamera nur einmal erlauben, deutliches Signal bei erkannter Karte: Ton, Vibration, großer Haken (`src/lib/scan-camera.ts`, `src/lib/scan-signal.ts`, `scan-mode.tsx`) | Claude | dieser PR | Auftrag von Daniel am 31.12.; keine Datenbankänderung |
| Leichter scannen: Binder-Seite selbst finden, Karte in der Übersicht suchen, Zustand merken, Rest bleibt liegen (`src/lib/scan-page.ts`, `src/components/scan`) | Claude | dieser PR | Auftrag von Daniel am 31.12.; keine Datenbankänderung |
| Schneller scannen: Kamera sofort und durchgehend, Sofort-Preis (`src/components/scan/scan-mode.tsx`, `scan-prices.tsx`, `site-header.tsx`) | Claude | dieser PR | Auftrag von Daniel am 31.12.; Erkennung unverändert, keine Datenbankänderung |
| Fehlende Kartenbilder in Sammlung und Binder (`src/lib/card-image-fallback.ts`, `src/lib/cards.ts`, `20261231190000_kartenbilder_nachtragen.sql`) | Claude | dieser PR | Auftrag von Daniel am 31.12.; erst SQL, dann übernehmen |
| Kartenkatalog: richtige Bilder und Nummern für „30 Jahre: Klassische Sammlung“ (`scripts/katalog`, `src/lib/card-number-match.ts`) | Claude | PR 368, übernommen | Auftrag von Daniel am 31.12.; keine Datenbankänderung; wirkt nach dem nächsten Lauf „Kartenkatalog“ |
| Binder-Seite scannen: Karte im Fach suchen, 3 Fächer gleichzeitig, nichts verschwindet (`src/components/scan`, `src/lib/card-recognize.ts`, `src/lib/actions/cards.ts`, `scannen/fach`) | Claude | PR 366, übernommen | Auftrag von Daniel am 31.12.; keine Datenbankänderung; mit 9 echten Fotos gemessen (siehe SCANNER.md) |
| Slabs im Preis-Check: Etikett lesen, verkaufte Artikel bei eBay, Prüfseite, Verhandlungshilfe (`src/lib/slab.ts`, `src/components/scan/scan-slab.tsx`) | Claude | dieser PR | Auftrag von Daniel am 31.12. (Stufe 1); keine Datenbankänderung; Messung mit echten Slab-Fotos folgt |
| Karten ohne Binder schnell einsortieren: Kartenmenü, Mehrfachauswahl, neuer Binder, Rückgängig (`src/components/binder`, `src/lib/actions/binders.ts`) | Claude | dieser PR | Auftrag am 1.1.; keine Datenbankänderung |
| Zurück an dieselbe Stelle, neue Seiten beginnen oben, Feed behält nachgeladene Beiträge (`nav-tracker.tsx`, `scroll-memory.ts`, `feed-memory.ts`, `feed-list.tsx`) | Claude | dieser PR | Auftrag am 1.1. (Fehlersuche in der ganzen App); keine Datenbankänderung |
| Kleine Fehler aus der Gesamtprüfung (Passwort zurücksetzen, Meine Inserate, Binder, Messepass-Kamera, Mitteilungen, Drucken) | Claude | dieser PR | nach der Messe übernehmen; keine Datenbankänderung |
| Messe im gemeinsamen WLAN: höhere Anfragegrenzen, Wiederholung an Kasse und Einlass, Listen über 1.000 Zeilen (`wrangler.jsonc`, `src/lib/issue-retry.ts`, `src/lib/all-rows.ts`) | Claude | dieser PR | Prüfung des Antigravity-Berichts am 1.1.; keine Datenbankänderung |
| Schnellere Seiten: nur nötige Texte an den Browser (`src/i18n/client-messages.ts`, Rahmen für Team, Admin, Moderation) | Claude | dieser PR | nach der Messe übernehmen; keine Datenbankänderung |
| Kartenscanner, Kartenkatalog (`src/lib/card-*`, `scripts/katalog`, `scripts/scanner-messung`, `src/components/scan`) | Claude | – | frei für Absprache |
| DAS-K-Rundgang in der App | ChatGPT | #168, #169 (übernommen) | Gemeinsamer Besucherraum und bestehender 3D-Einstieg |
| Händlerstände im DAS-K-Rundgang (`public/rundgang-das-k/staende.v1.js`, kleine Anschlüsse in Grundriss, Bühne, Rundgang, Spiel; `src/lib/tour-stands*`, `/api/rundgang/staende`, `/api/rundgang/standbild`) | Claude | #172 (übernommen) | Auftrag von Daniel; Tische und Probe-Challenge unverändert |
| Händlerzugang über Odoo | ChatGPT | nach #217 | Vorschau, Auftragsfreigabe, Händlerprofil und gemeinsame Anmeldung. Claude prüft vor der Übernahme. |
| Gemeinsame Anmeldung, Google und Begrüßung | ChatGPT | #171 (übernommen) | E-Mail unverändert; App und Homepage nutzen denselben Einstieg |
| Foto-Avatar im Rundgang | ChatGPT | #173 | Eigene Spielerfigur; keine Änderung an Händlerständen oder Shop |
| Mitbringen und Messe prüfen | ChatGPT | Besucherweg ab Homepage | Eventauswahl, Anmeldung und schreibgeschützte Teamseite |
| TRACACON WORLD (Startseiten-Karte, /messewelt, Map-Katalog, kurzer Rücklink) | Dot | dieser PR | Daniel hat Konzept am 25.12. bestätigt. Keine Änderungen an Spiel-Assets, Einlass, SQL oder privatem Filderhalle-Entwurf; [Map-Standard](TRACACON-WORLD.md). |
| App-Hauptnavigation | ChatGPT | dieser PR | Feste App-Tabs und eindeutiger Scanner-Einstieg; keine Änderung an Installation oder Scannerlogik |
| Einzelkarten teilen und Profil-Highlights (`src/components/scan/scan-prices.tsx`, Beitragseditor, `src/lib/highlights.ts`, `/highlights`) | Dot | dieser PR | Danis Auftrag; #301 vorher übernommen; reine Beitrags-/Angebotsauswahl, keine Scanner-Erkennung geändert |
| Weniger Umwege: „+“ direkt ans Ziel, „Später“ beim Hinweis zu Mitteilungen, dunkle Ansicht und Sprache im Profilmenü (`create-menu.tsx`, `push-settings.tsx`, `user-menu.tsx`) | Claude | dieser PR | Auftrag von Daniel am 31.12.; keine Datenbankänderung |
| Beiträge des Kontos „tracacon.de“ (`beitraege/`, `scripts/beitrag`) | Claude | – | eingerichtet |
| QR-Etiketten für Händler, Verkauf scannen, Verkaufsliste (`src/components/labels`, `src/lib/labels*`, `/haendler/etiketten`, `/haendler/verkauf`, `/haendler/verkaeufe`, `/e/<code>`) | Claude | dieser PR | Schritt 1 zur Übernahme; Schritt 2 (Einkaufspreis, Export) folgt |
| Startseiten: „Neu dabei“, freiwillige Anzeige auf tracacon.de (App-Feed, Privatsphäre, eigener Lesezugang) | Dot | #162 | zur Prüfung |
| Preis-Check ohne Konto (`/preis`, `src/lib/guest-scan.ts`, `src/components/scan/guest-offer.tsx`, `/team/preis-qr`) | Claude | #308 (übernommen) | Auftrag von Daniel: 10 Gratis-Scans, danach Konto |
| Hallenzähler: Tipp sofort sichtbar und sofort übertragen (`use-hall-ticks.ts`, `hall-ticks.ts`, `hall-counter.tsx`, `hall-guest-counter.tsx`) | Claude | dieser PR | Auftrag von Daniel am 02.01.; höchstens 20 Übertragungen pro Minute und Gerät wie bisher; keine SQL |
| Lebendige Bedienung (`src/components/motion`, `src/lib/motion.ts`, letzter Abschnitt in `globals.css`) | Claude | dieser PR | Auftrag von Daniel: Herz, gleitende Reiter, Schalter, Ladebalken, Schimmer; Abläufe unverändert |

Ältere Pull Requests (Stand 12. Dezember): #45 (Foto-Zuschnitt), #56 (Zurück wie Instagram, Gesten), #91 und #93 (japanische Karten)
sowie #103 (vollständiger Kartenkatalog) übernommen.
#54 (Botschutz) und #57 (unsichtbare Schrift) geschlossen, siehe Kommentare dort.

## 2. Gegenseitig prüfen

- **Jeder Pull Request wird von der anderen KI geprüft, bevor Daniel ihn übernimmt.** Daniel sagt der anderen KI:
  „Schau dir #NN an.“
- Die Prüfung steht als **Kommentar im Pull Request**, damit beide sie lesen können: Was passt, was nicht, was vor dem
  Übernehmen noch zu tun ist. Konkret: Datei, Stelle, Grund. Kein Kommentar ohne Befund.
- Kommentare erscheinen unter Daniels GitHub-Konto. Deshalb am Anfang kennzeichnen, wer schreibt:
  „**Prüfung von Claude:**“ bzw. „**Prüfung von ChatGPT:**“.
- Wer den Pull Request erstellt hat, antwortet im selben Pull Request und ändert dort. Kein zweiter Pull Request für dieselbe Sache.
- Keine KI übernimmt (mergt) Pull Requests. Das macht nur Daniel.

## 3. Benennung, damit nichts kollidiert

- **Zweige:** `claude/<thema>` bzw. `chatgpt/<thema>` (ältere Zweige ohne Vorsatz bleiben, wie sie sind).
- **SQL-Dateien** (`supabase/migrations/`): Zeitstempel im Namen muss **später als jede vorhandene Datei** sein,
  auch als die in **offenen Pull Requests**. Vorher prüfen: `ls supabase/migrations | tail -3` auf `main` und die
  Dateien aller offenen Pull Requests. Zwei Dateien mit demselben Zeitstempel sind nicht erlaubt.
- Neue Datenbank-Änderung: Daniel bekommt einen **anklickbaren Link** zur SQL-Datei und die Reihenfolge
  „erst SQL ausführen, dann übernehmen“.

## 4. Pull Request beschreiben (auf Deutsch, einfache Worte)

1. **Warum** (welches Problem, woher die Anregung)
2. **Was ändert sich** (für Mitglieder sichtbar, technisch)
3. **Geprüft** (`npm run check`, Browsertest, Messung mit echten Fotos)
4. **Vor dem Übernehmen** (SQL-Datei, Einstellungen bei Cloudflare o. Ä.) – oder „nichts“

Hinweis bei jedem Pull Request: Die Prüfung „Workers Builds“ ist auf allen Zweigen außer `main` rot. Maßgeblich ist „pruefen“.

## 5. Gemeinsame Grundsätze

- Erst gründlich durchdenken, dann bauen. Daniel ist kein Tester für halbfertige Stände.
- Änderungen am Scanner nur mit **Messung an echten Fotos** übergeben (siehe `docs/SCANNER.md`).
- Keine Werte von Schlüsseln oder Passwörtern in Dateien, Kommentare oder Chats.
- Fremde Bilder (z. B. Kartenbilder) nur aus Quellen, deren Nutzung geklärt ist.
