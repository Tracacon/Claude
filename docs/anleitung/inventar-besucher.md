# Tracacon App: Inventar aller Funktionen für Besucher und normale Mitglieder

Stand: aus dem Code gelesen (Repo `/home/user/claude`, Dokumente vom 12./13.12.2026, Migrationen bis `20261221120000`). Nichts geändert, nichts ausgeführt, nur gelesen.
Die Teamfunktionen stehen nicht in der Hauptliste, nur kurz am Ende (Abschnitt 16).

Kürzel: **Gast** = nicht angemeldet. **Mitglied** = angemeldet mit Nickname (Rolle `member`). "Konto nötig" heißt immer: angemeldet und Begrüßung (Nickname) abgeschlossen (`requireProfile`).
Alle Seitenadressen gibt es mit Sprachkürzel (`/de/…`, `/en/…`). Die App gibt es auf Deutsch und Englisch (`messages/de.json`, `messages/en.json`).

---

## 0. Schalter (Umgebungsvariablen) im Überblick

Im Code lesbar sind die Namen und was sie tun. Welche Werte in der Live-Umgebung gesetzt sind, steht nur zum Teil im Repo. In `wrangler.jsonc` stehen `RUNDGANG_TEST=1` und `ROOM_CHAT=1`. Alles andere liegt im Cloudflare-Dashboard und ist aus dem Code **unklar**.

| Schalter | Wirkung | Standard ohne Eintrag | Quelle |
| --- | --- | --- | --- |
| `SCANNER_FUER_ALLE` | `0` = Kartenscanner und Preis-Check nur für Team/Admin. Sonst für alle Mitglieder (mit Scan-Guthaben). | an für alle Mitglieder | `src/lib/auth.ts` (`canUseScanner`) |
| `TRACACON_GOOGLE_AUTH` | `1` = Knopf "Mit Google fortfahren" bei Anmelden/Registrieren | aus (`.env.example`: `0`) | `src/lib/google-auth.ts`, `docs/GOOGLE-ANMELDUNG.md` |
| `EVENT_PASS_ENABLED` | `true` (plus Servergeheimnis `SUPABASE_SECRET_KEY`) = Messepass-Bereich technisch freigegeben. Zusätzlich muss das Team in der "Regie" den Messepass auf "live" stellen, damit `passPublic()` stimmt. | aus | `src/lib/event-pass/data.ts` |
| `EVENT_PASS_EARLY_CODE`, `EVENT_PASS_LATE_CODE` | Einlasscodes je Runde (6 bis 20 Zeichen). Gehören zum älteren Ablauf; laut `docs/MESSEPASS-FLYER.md` im neuen Flyer-Ablauf "nicht mehr nötig". | leer | `src/lib/event-pass/data.ts` (`validOnSiteCode`) |
| `RUNDGANG_TEST` | `1` = gemeinsamer 3D-Rundgang (Seite, Knöpfe, Schnittstellen). In `wrangler.jsonc` für Produktion gesetzt (`"1"`). `0` schaltet ihn ab. Für Staging nicht gesetzt, daher dort **unklar**. | aus | `wrangler.jsonc`, `termine/[id]/rundgang/page.tsx`, `api/rundgang/*` |
| `ROOM_CHAT` | `1` = Raumchat im Rundgang reicht durch den ganzen Raum (sonst nur zu Gästen in der Nähe). In `wrangler.jsonc` auf `1`. | aus | `wrangler.jsonc`, `workers/rundgang-room.js` |
| `RUNDGANG_FOTO_TEST` | `1` = "Meine Figur" per Foto/KI im Rundgang. Braucht zusätzlich `RUNDGANG_TEST=1`, Cloudflare-KI und Zähler. Ohne `GEMINI_API_KEY` nur Vorschlag ohne Bild-KI. | aus | `api/rundgang/figur/route.ts`, `docs/FOTO-AVATAR.md` |
| `GEMINI_API_KEY`, `GEMINI_BILD_MODELL` | Bildfigur per Google Gemini (bezahlt). | leer | `docs/FOTO-AVATAR.md` |
| `STAND_WERKZEUGE_FUER_ALLE` | `1` = Etiketten drucken, Verkauf scannen, Verkaufsliste für alle Händler. Sonst nur Team/Admin. | aus | `src/lib/auth.ts` (`canUseStandTools`) |
| `TRACACON_DEALER_PORTAL` | `off` / `preview` / `active`. `active` = Händlerzugang per E-Mail-Code (`/haendler/start`, `/haendler/zugang`) und Händlerbereich mit verbundenem Odoo-Konto. `preview` = nur Vorschau im Team. | `off` | `src/lib/dealer-portal.ts` |
| `TRACACON_DEALER_PROVIDER`, `TRACACON_AUTH_ORIGIN` | gemeinsamer Anmeldeanbieter für den Händlerwechsel von der Homepage (und Rückweg der Google-Anmeldung). | leer | `src/lib/dealer-portal.ts`, `google-auth.ts` |
| `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (+ `SUPABASE_SECRET_KEY`) | Mitteilungen aufs Handy (Web Push). Ohne sie zeigt die App "wird gerade eingerichtet". | leer | `src/lib/push.ts` (`isPushConfigured`) |
| `ODOO_API_KEY`, `ODOO_LOGIN`, `ODOO_DB`, `ODOO_URL`, `ODOO_PUBLIC_URL` | Termine, Händlerlisten und Tischzahlen kommen aus Odoo. Ohne Zugang gibt es keinen Abgleich. | `ODOO_URL`/`ODOO_PUBLIC_URL` stehen in `wrangler.jsonc` | `src/lib/odoo.ts`, `wrangler.jsonc` |
| `INSTAGRAM_TOKEN`, `INSTAGRAM_USER_ID`, `INSTAGRAM_AUTHOR` | Bildbeiträge des Instagram-Kontos erscheinen im Feed (Beiträge des Kontos tracacon.de). Höchstens alle 30 Minuten. | `INSTAGRAM_USER_ID` in `wrangler.jsonc` | `src/lib/instagram.ts` |
| `OPERATOR_*` | Betreiberangaben im Impressum. | leer ("werden vor dem Start ergänzt") | `impressum/page.tsx` |
| `TRACACON_EVENT_INDEX` | `1` = veröffentlichte deutsche Terminseiten auf dem Host `app.tracacon.de` dürfen in Suchmaschinen (sonst überall `noindex`). Kein Besucherfeature. | aus | `src/lib/event-search.ts`, `docs/APP-FIRST.md` |
| `CARD_SCAN_MODEL`, `CARD_SCAN_TEST_*`, `OPTCG_API_URL`, `TCGDEX_API_URL` | technische Einstellungen des Scanners und der Preisquelle. | Standardmodelle | `docs/SCANNER.md` |

Alle Seiten sind per Standard `noindex` (bis zum offiziellen Start): `src/app/[locale]/layout.tsx`.

---

## 1. Was ein Gast ohne Konto tun kann (Kurzliste)

Ohne Anmeldung nutzbar (aus den Seiten und den Datenbankrechten für `anon` abgeleitet):

- Feed ansehen: Beiträge, neue Inserate, "Neu dabei", Terminleiste (Abschnitt 3).
- Suche nach Mitgliedern, Terminen und Marktplatz-Stichwort (Abschnitt 5).
- Marktplatz durchsuchen, filtern, sortieren und Inserate samt Cardmarket-Preisen ansehen (Abschnitt 6).
- Öffentliche Profile, Binder, Sammlung, Beiträge, Follower-Listen ansehen, wenn das Profil öffentlich ist (Abschnitt 8 und 9).
- Termine, Terminseite, Hallenplan, Händlerliste, Händler-Challenge-Fortschritt (ohne Haken), mitgebrachte Karten, Kalender-Download, Teilen (Abschnitt 11).
- Einlass-Live-Anzeige zum Termin (Abschnitt 12).
- Messepass mit Los holen, Hallenplan und Stationsscan, falls eingeschaltet (Abschnitt 13).
- Gemeinsamer 3D-Rundgang als Gast mit Zufallsnamen, falls `RUNDGANG_TEST=1` (Abschnitt 14).
- Seite "App aufs Handy holen" und Installationshinweis (Abschnitt 15).
- Impressum, Datenschutz, Community-Regeln, Sprachwechsel, Tag-/Nachtmodus.
- Registrieren, Anmelden, Passwort vergessen (Abschnitt 2).

Alles andere führt zur Anmeldung (Marktplatz-Kontakt, Likes, Folgen, Kommentieren, Scanner, Nachrichten, Sammlung, Binder, Einstellungen, Kummerkasten, Suchaufträge, Check-in, Station einlösen).

---

## 2. Konto: Registrieren, Anmelden, Google, Passwort, Begrüßung, Rolle

### 2.1 Registrieren (E-Mail und Passwort mit Bestätigungscode)
- **Wo:** `/registrieren`. Menüweg: Kopfzeile "Registrieren" (nur Computer) oder Knopf "Registrieren" im Start-Kasten für Gäste im Feed.
- **Schritte:** Schritt 1: E-Mail, Nickname, Passwort (einmal, mit Auge zum Ansehen), Haken "Ich bin mindestens 16 Jahre alt", Haken "Community-Regeln und Datenschutz akzeptiert", Wahl "Andere dürfen sehen, dass ich neu dabei bin". Schritt 2: Code aus der E-Mail eingeben, "Konto aktivieren". "Code erneut senden" möglich. Danach geht es zum Profil.
- **Grenzen:** Mindestalter 16 (nur Bestätigung, kein Nachweis). Passwort mindestens 8, höchstens 72 Zeichen. Nickname 3 bis 24 Zeichen (Buchstaben, Ziffern, Punkt, Unterstrich, Bindestrich), einmalig. Fehler bei zu vielen Versuchen ("rate_limited"). Der eingebaute E-Mail-Versand von Supabase hat laut README nur ein kleines Stundenlimit, ein eigener E-Mail-Dienst steht laut README noch aus.
- **Quelle:** `src/app/[locale]/registrieren/page.tsx`, `register-form.tsx`, `src/lib/actions/auth.ts`.

### 2.2 Anmelden mit E-Mail und Passwort
- **Wo:** `/anmelden`. Menüweg: Knopf "Anmelden" oben rechts, Profil-Eintrag in der unteren Leiste (Gast), viele Gast-Hinweise.
- **Schritte:** E-Mail und Passwort, "Anmelden". Man bleibt auf dem Gerät angemeldet, bis man sich abmeldet.
- **Besonderheit:** Kommt man von einer Messe-Station, vom Check-in-QR, vom Messepass oder vom Preis-Check, merkt sich die App das Ziel in einem Cookie und leitet nach der Anmeldung automatisch dorthin weiter (Check-in, Station einlösen, Preis-Check, Messepass, Händlerbereich, "Karte mitbringen").
- **Grenzen:** noch nicht bestätigte E-Mail meldet "email_not_confirmed". Bei bereits angemeldetem Konto wird auf `/profil` bzw. `/willkommen` umgeleitet.
- **Quelle:** `anmelden/page.tsx`, `login-form.tsx`, `src/lib/actions/auth.ts`, `src/lib/post-login.ts`.

### 2.3 Mit Google fortfahren
- **Wo:** Knopf auf `/anmelden` und `/registrieren`; Weg über `/anmelden/google` und `/anmelden/google/antwort`.
- **Schritte:** "Mit Google fortfahren", bei Google bestätigen, zurück in die App; dann Nickname und Regeln wählen (kein zusätzliches Passwort).
- **Bedingung:** nur sichtbar, wenn `TRACACON_GOOGLE_AUTH=1` und Supabase eingerichtet. Am 31.12.2026 live noch aus (App und Supabase geprüft); Einschalten siehe `docs/GOOGLE-ANMELDUNG.md`. Bei Fehlschlag Hinweis "Google-Anmeldung nicht abgeschlossen" und E-Mail-Weg bleibt.
- **Quelle:** `src/lib/google-auth.ts`, `anmelden/google/route.ts`, `google-auth-button.tsx` (unter `anmelden/`), `docs/GOOGLE-ANMELDUNG.md`.

### 2.4 Passwort vergessen
- **Wo:** `/passwort-vergessen` (Link auf der Anmeldeseite).
- **Schritte:** E-Mail eingeben, Code per E-Mail (eine Stunde gültig), Code eingeben, neues Passwort festlegen, danach sofort angemeldet. "Code erneut senden" und "Andere E-Mail-Adresse" möglich.
- **Grenzen:** gleiche Antwort für bekannte und unbekannte Adressen; legt keine neuen Konten an.
- **Quelle:** `passwort-vergessen/page.tsx`, `reset-form.tsx`, `src/lib/actions/auth.ts`.

### 2.5 Begrüßung (Nickname, Alter, Regeln)
- **Wo:** `/willkommen`. Erscheint nach Google-Anmeldung oder wenn bei der Registrierung der Nickname nicht übernommen werden konnte; Hinweisleiste "Zu meinem Profil" im Feed.
- **Schritte:** Nickname wählen, Alter und Regeln bestätigen, "Los geht's". Bei Konten ohne Google zusätzlich Passwort festlegen (einmal, mit Auge). Danach geht es zum vorgemerkten Ziel oder ins Profil.
- **Bedingung:** Ohne abgeschlossene Begrüßung (kein Nickname) sind fast alle Mitgliedsfunktionen gesperrt (`requireProfile`, Fehler `profile_incomplete`).
- **Quelle:** `willkommen/page.tsx`, `onboarding-form.tsx`, `src/lib/actions/profile.ts`.

### 2.6 Rolle wählen (Besucher, Händler, Sponsor, Creator)
- **Wo:** `/rolle`. Banner "Rolle wählen" oben im eigenen Profil, solange noch nichts gewählt ist. Am Anfang wird nicht danach gefragt.
- **Schritte:** Eine der vier Rollen wählen, "Rolle speichern".
- **Regeln:** Besucher gilt sofort. Händler, Sponsor, Creator bestätigt das Team; bis dahin bleibt man Besucher. Anzeige "wartet auf Bestätigung" oder "nicht bestätigt". Eine vom Team entschiedene Rolle kann man nicht selbst ändern (Hinweis "bitte melde dich bei uns"). Sponsor und Creator erscheinen später als Abzeichen im Profil.
- **Quelle:** `rolle/page.tsx`, `src/lib/actions/roles.ts`, `src/lib/roles.ts`, Migration `20261219090000_rollenwahl.sql`.

### 2.7 Abmelden
- **Wo:** Profilmenü (Computer: Klick auf Profilbild/Name oben rechts; Handy: Menü-Knopf ☰ oben rechts auf dem eigenen Profil) → "Abmelden".
- **Quelle:** `src/components/user-menu.tsx`, `signOut` in `src/lib/actions/auth.ts`.

---

## 3. Navigation und Grundgerüst

### 3.1 Untere Leiste (Handy, bis Breite `md`)
- **Fünf Plätze:** Startseite (Feed) · Termine · Preis-Check/Scannen · Marktplatz · Profil (Profilbild, bei Gast "Profil" mit Kreis, führt zur Anmeldung).
- **Scan-Platz:** Mitglieder mit Scanner → `/scannen?modus=preis`. Gäste → `/scannen/einstieg`: 10 Gratis-Scans im Preis-Check ohne Konto, danach "Kostenloses Konto anlegen" (kurze Adresse für QR-Codes: `/preis`). Konto ohne Scanner → dieselbe Adresse mit Erklärseite und "Karten suchen".
- **Quelle:** `src/components/bottom-nav.tsx`, `site-header.tsx`.

### 3.2 Kopfzeile
- **Handy:** Logo (Link zum Feed), Zurück-Pfeil (je nach Seite), Lupe (Suche), "+" (nur auf Feed, Marktplatz, Profil), Herz (Aktivität, mit Zähler), Nachrichten-Symbol (mit Zähler). Gast: "Anmelden"-Knopf.
- **Computer:** zusätzlich Texte "Termine", "Marktplatz", "Suchen", "Scannen", "Nachrichten", Profilmenü mit Namen, "Registrieren" (Gast), Tag-/Nachtmodus-Schalter und Sprachwahl. Auf dem Handy stehen Tag-/Nachtmodus und Sprachwahl in der Fußzeile und für Mitglieder im Profilmenü.
- **Quelle:** `src/components/site-header.tsx`, `back-button.tsx`, `theme-toggle.tsx`, `language-switch.tsx`, `site-footer.tsx`.

### 3.3 "+"-Menü (Erstellen)
- **Wo:** Plus-Symbol oben (Handy nur auf Feed, Marktplatz, Profil; Computer immer). Nur für Mitglieder (`onboarded`).
- **Einträge:** "Beitrag" (`/beitrag/neu`: Fotos und Text teilen), "Inserat" (`/marktplatz/neu?hand=1`: Karten verkaufen oder tauschen), "Karte von Hand eintragen" (`/marktplatz/neu?sammlung=1&hand=1`). Alle führen direkt ans Ziel, ohne zweite Auswahlseite. Mit Scanner zusätzlich "Karten einscannen" (`/scannen`) und "Binderseite scannen" (`/scannen?modus=seite`).
- **Quelle:** `src/components/create-menu.tsx`.

### 3.4 Profilmenü (angemeldet)
- **Einträge:** Mein Profil, Meine Inserate (`/meine-inserate`), Meine Suchaufträge (`/suchauftraege`), Messepass (nur wenn Messepass live), Einstellungen (`/einstellungen`), Kummerkasten (`/kummerkasten`), am Handy "Dunkle Ansicht" und "Sprache", Abmelden. Die Einträge "Ansicht wechseln", "Team", "Admin" sehen nur Team/Admin.
- **Quelle:** `src/components/user-menu.tsx`, `src/lib/user-menu-data.ts`.

### 3.5 Wisch- und Zurück-Gesten
- Wischen zwischen den Hauptbereichen: Start, Marktplatz, Nachrichten, Profil (für Mitglieder; Gast nur Start und Marktplatz). Wischen vom linken Rand = Zurück, Herunterziehen = Seite neu laden (Texte "Wird neu geladen …"). Im Binder, beim Zuschneiden, in Eingabefeldern und offenen Fenstern aus. Auf iPhone im normalen Safari-Tab ist die Rand-Geste aus.
- **Quelle:** `src/components/nav-gestures.tsx`, `swipe/main-swipe.tsx`, `swipe/tab-swipe.tsx`.

### 3.6 Tag-/Nachtmodus und Sprache
- Schalter für hell/dunkel (Cookie), Sprachwahl Deutsch/Englisch (Auswahlfeld). Mitglieder haben zusätzlich die gespeicherte "Sprache der App" in den Kontoeinstellungen.
- **Quelle:** `theme-toggle.tsx`, `src/lib/theme.ts`, `language-switch.tsx`, `src/i18n/routing.ts`.

### 3.7 Rechtliches
- **Wo:** Fußzeile: `/impressum`, `/datenschutz`, `/regeln` (Community-Regeln, vier Punkte). Alle drei sind laut Texten und README **Platzhalter bzw. Entwurf** und noch nicht juristisch geprüft. Betreiberangaben nur, wenn `OPERATOR_*` gesetzt ist.
- **Quelle:** `impressum/page.tsx`, `datenschutz/page.tsx`, `regeln/page.tsx`, `messages/de.json` (Legal, Privacy).

---

## 4. Feed (Startseite)

### 4.1 Feed ansehen
- **Wo:** `/` (Startseite, Tab "Start").
- **Was man sieht:** Gast zuerst ein Begrüßungs-Kästchen ("Trading · Dealing · Connecting", Knöpfe "Registrieren", "Jetzt anmelden"). Darunter Leiste "Neu dabei", Mitteilungs-Hinweis (nur Mitglieder), Terminleiste, "Gerade online" (nur Mitglieder), dann der Feed: Beiträge (Fotos, Text, mehrere Fotos zum Wischen) und "Neues Inserat"-Karten von Mitgliedern. 8 Einträge je Seite, endloses Nachladen, am Ende "Das waren alle Beiträge". Leer: Hinweise "Leute finden", "Ersten Beitrag teilen".
- **Bedingungen:** Gast sieht öffentliche Beiträge. Beiträge mit Sichtbarkeit "Nur Follower" sehen nur Follower. Bei Konfigurationsfehler (Supabase) erscheint ein Hinweiskasten.
- **Quelle:** `src/app/[locale]/page.tsx`, `src/components/feed/*`, `src/lib/feed.ts`.

### 4.2 Beitrag liken, kommentieren, teilen, melden
- **Wo:** unter jedem Beitrag und auf `/p/<id>`.
- **Schritte:** Herz antippen oder doppelt auf das Foto tippen = "Gefällt mir" (nochmal = zurücknehmen). Sprechblase öffnet Kommentare. Teilen (System-Teilen oder Link kopieren). Dreipunkt-Menü: "Link kopieren", "Melden" (Grund und Hinweis), eigener Beitrag "Löschen" (löscht Fotos, Likes, Kommentare endgültig).
- **Bedingungen:** Liken, Kommentieren, Melden nur mit Konto (Gast wird zur Anmeldung geschickt, Hinweis "Anmelden zum Kommentieren"). Kommentar 1 bis 500 Zeichen. Eigene Kommentare löschen, fremde Kommentare melden. Grenzen: 300 Likes pro Stunde, 30 Kommentare je 10 Minuten, 20 Meldungen pro Stunde.
- **Quelle:** `post-card.tsx`, `post-menu.tsx`, `p/[id]/page.tsx`, `p/[id]/comments.tsx`, `src/lib/actions/posts.ts`, Migration `20261127120000_sicherheit_grenzen.sql`, `20261125130000_feed_beitraege.sql`.

### 4.3 Beitrag erstellen
- **Wo:** `/beitrag/neu`. Menüweg: "+" → "Beitrag", oder im Profil Knopf "+ Beitrag", oder "Ersten Beitrag teilen".
- **Schritte:** Fotos wählen (Kamera oder Galerie, im Hochformat zuschneiden), Text, "Wer sieht den Beitrag?" (Alle oder Nur Follower), "Teilen". Danach öffnet sich der Beitrag.
- **Grenzen:** mindestens 1, höchstens 10 Fotos, Text höchstens 2.200 Zeichen. Höchstens 10 Beiträge pro Stunde. Bei privatem Profil sind Beiträge automatisch nur für Follower. Konto nötig.
- **Quelle:** `beitrag/neu/page.tsx`, `composer.tsx`, `src/lib/actions/posts.ts`, `src/lib/feed-shared.ts`.

### 4.4 Streifen im Feed
- **Neu dabei:** zeigt Mitglieder der letzten 14 Tage (nur wer es erlaubt hat); Knopf führt Gäste zu "Registrieren", Mitglieder zur Suche. **Gerade online:** grüne Punkte für Follower/Gefolgte (nur Mitglieder, nur mit eingeschaltetem Online-Status). **Termine:** runde Karten kommender Termine mit Link auf die Terminseite und auf "Alle Termine".
- **Instagram-Beiträge:** Bildbeiträge des offiziellen Instagram-Kontos erscheinen automatisch als Beiträge des Kontos "tracacon.de" (Videos nicht). Nur wenn `INSTAGRAM_TOKEN` gesetzt ist. Das Team kann Beiträge "für alle hervorheben".
- **Quelle:** `new-members-bar.tsx`, `online-strip.tsx`, `event-strip.tsx`, `src/lib/instagram.ts`, `src/lib/notifications.ts`.

### 4.5 Mitteilungen aufs Handy einschalten (Hinweis im Feed)
- Siehe Abschnitt 10.4.

---

## 5. Suche

### 5.1 Suche und Entdecken
- **Wo:** `/suche`. Menüweg: Lupe in der Kopfzeile (Handy und Computer).
- **Schritte:** Tippen sucht sofort (kein Enter nötig). Ergebnisse: Mitglieder (auch mit "@name"), Termine (Name/Stadt), Knopf "Im Marktplatz nach … suchen". Ohne Suchbegriff: Knöpfe "Termine" und "Marktplatz", "Preis-Check" (nur wenn Scanner nutzbar) und ein Raster "Entdecken" mit 30 Beiträgen der Community.
- **Grenzen:** Suchbegriff höchstens 60 Zeichen, höchstens 20 Mitglieder. Gast darf suchen. Am Computer ist die Suche auch der Weg zum Preis-Check.
- **Quelle:** `suche/page.tsx`, `src/components/search/search-box.tsx`, `src/lib/feed.ts`.

---

## 6. Marktplatz

### 6.1 Inserate durchsuchen und filtern
- **Wo:** `/marktplatz`. Menüweg: Tab "Markt" unten, "Marktplatz" oben, Suche → "Marktplatz".
- **Schritte:** Suchwort (Karte, Set, "Booster Display"), Schnellfilter zum Antippen: Spiele (Pokémon, One Piece, Yu-Gi-Oh!, Magic, Sportkarten, Riftbound, Dragon Ball, Lorcana; "Sonstiges" nur über Art/Suche), Angebot (Verkauf, Tausch, Verschenken), "bis 10/50/100 €". "Mehr Filter": Art (Einzelkarte, Slab, Sealed, Konvolut, Bulk, Zubehör, Sonstiges), Preis ab/bis, Sortierung (Neueste, Preis auf-/absteigend). Zurücksetzen. Seitenaufteilung (24 je Seite).
- **Bedingungen:** auch für Gäste. Nur aktive und reservierte Inserate (Sammlungs-Karten erscheinen hier nicht).
- **Quelle:** `marktplatz/page.tsx`, `src/lib/marketplace.ts`, Migration `20261124160000_phase2_marktplatz.sql` (`search_listings`, Recht für `anon`).

### 6.2 Suchauftrag speichern
- **Wo:** Kasten unter der Marktplatz-Suche (erscheint ab 2 Zeichen Suchwort); Verwaltung unter `/suchauftraege`, Profilmenü → "Meine Suchaufträge".
- **Schritte:** Suche eingeben, "Suchauftrag speichern". Die App meldet sich, sobald ein passendes neues Inserat erscheint (unter Aktivität und, wenn eingeschaltet, per Handy-Mitteilung). In der Liste: Treffer-Anzahl, Öffnen im Marktplatz, Löschen.
- **Grenzen:** Konto nötig (Gast sieht Hinweis "Melde dich an"). Höchstens 10 Suchaufträge.
- **Quelle:** `saved-search-button.tsx`, `suchauftraege/page.tsx`, `src/lib/saved-searches.ts`, `src/lib/actions/saved-searches.ts`, Migration `20261206130000_suchauftrag.sql`. (Hinweis in `docs/UEBERGABE.md`: am 10.12. fehlte die Datei in der Datenbank. Ob heute eingespielt, ist **unklar**.)

### 6.3 Inserat ansehen
- **Wo:** `/marktplatz/<id>`. Klick auf eine Inseratskarte, aus Feed, Profil, Termin ("Das bringt die Community mit"), Aktivität, Nachricht.
- **Was man sieht:** Fotos (Vorder-/Rückseite, antippbar), Titel, Preis/Tausch/Verschenken/VB, Details (Spiel, Art, Set, Zustand, Sprache, Variante, Grading, Anzahl, Ort, Übergabe: auf einer Tracacon / Abholung / Versand), Termine, zu denen die Karte mitgebracht wird (Links), Binder-Link, Anbieter mit Profil und "Dabei seit", Herz auf der Karte (Anzahl), Cardmarket-Preis-Kasten (Trend, Durchschnitte, Link zu Cardmarket) bei erkannten Karten, Hinweis zur Sicherheit.
- **Bedingungen:** Gast kann ansehen, aber "Nachricht schreiben", Herz, Tauschinteresse und Melden verlangen Konto. Entfernte Inserate zeigt nur Besitzer und Team (mit Begründung). Karten "Nur Sammlung" sieht man nur bei sichtbarem Profil/Binder.
- **Quelle:** `marktplatz/[id]/page.tsx`, `listing-actions.tsx`, `src/components/card-price-box.tsx`, `src/lib/card-prices.ts`, `src/lib/marketplace.ts`.

### 6.4 Anbieter anschreiben
- **Wo:** Inseratsseite, Kasten "Kontakt".
- **Schritte:** "Nachricht schreiben" startet eine Unterhaltung je Inserat und Interessent (oder "Zur Unterhaltung", falls schon vorhanden). Weiter in Abschnitt 10.1.
- **Grenzen:** Konto nötig, nicht an sich selbst, nicht bei Blockierung. Höchstens 20 neue Unterhaltungen pro Stunde.
- **Quelle:** `listing-actions.tsx` (`StartConversation`), `src/lib/actions/chat.ts`, Migration `20261124180000_phase3_chat.sql`.

### 6.5 Tauschinteresse zeigen
- **Wo:** Knopf "Tauschinteresse" auf Inseraten mit Angebot Tausch (auch "Verkauf oder Tausch"), schwebend auf der Inseratsseite.
- **Schritte:** antippen = Interesse zeigen, nochmal = zurückziehen. Der Anbieter sieht dein Profil und deine Tauschkarten, bekommt eine Benachrichtigung und sieht die Liste der Interessenten.
- **Grenzen:** Konto nötig (Gast: Link zur Anmeldung). Nicht beim eigenen Inserat. Mengenlimit im Code **unklar**.
- **Quelle:** `interest-button.tsx`, `src/lib/actions/interests.ts`, Migration `20261126120000_tauschinteresse.sql`.

### 6.6 Herz auf Karten und Bindern
- **Wo:** Herz auf Inseraten und Karten in fremden Bindern sowie auf dem Binder selbst.
- **Schritte:** antippen. Der Besitzer bekommt eine Benachrichtigung ("gefällt deine Karte/dein Binder").
- **Grenzen:** Konto nötig; am eigenen Binder nur Anzeige der Herzen.
- **Quelle:** `card-like-button.tsx`, `src/lib/actions/card-likes.ts`, `src/lib/card-likes.ts`, Migrationen `20261207140000_karten_likes.sql`, `20261210090000_binder_likes.sql`.

### 6.7 Inserat melden
- **Wo:** am Ende der Inseratsseite ("Inserat melden").
- **Schritte:** Grund (Betrugsverdacht, Fälschung, Beleidigend/unangemessen, Spam/Werbung, Falsche Angaben, Sonstiges), optionaler Text, "Meldung senden".
- **Grenzen:** Konto nötig, eigene Inserate nicht meldbar, ein Inhalt nur einmal je Person, höchstens 20 Meldungen pro Stunde.
- **Quelle:** `listing-actions.tsx` (`ReportForm`), `src/lib/actions/listings.ts` (`reportContent`).

### 6.8 Inserat erstellen
- **Wo:** `/marktplatz/neu`. Menüweg: Marktplatz "+ Inserieren" (Computer), "+" → "Inserat", Meine Inserate → "Neues Inserat".
- **Schritte:** Mit Scanner zuerst Auswahl: Karten scannen / Binder-Seite scannen / Preis-Check / "Von Hand eintragen". Von Hand: Spiel, Art, Angebot (Sammlung, Verkauf, Tausch, Verkauf oder Tausch, Verschenken), Titel, Beschreibung, Preis (Format 12,50), "Verhandlungsbasis", Zustand (Mint bis Poor, bei Einzelkarten Pflicht), Kartensprache, Variante (Normal, Holo, Reverse Holo, 1. Edition, Promo, Full Art, Alternate Art), Grading, Ort, Übergabe (Messe/Abholung/Versand, mindestens eine), Anzahl (1 bis 999), Binder und Fach, Set-Kürzel und Kartennummer (die App sucht die Karte und schlägt den Titel vor), "Zum Event mitbringen" (Termine ankreuzen), privater "eigener Schätzwert pro Stück". Bei Bulk: Kartenzahl (bis 100.000), Set, Holo ja/nein.
- **Fotos:** bis 6 Fotos (Kamera oder Galerie, Zuschnitt und Anpassen: Helligkeit, Kontrast, Sättigung, Wärme, Drehen, Geraderichten). Bei Einzelkarten und Slabs sind Vorder- und Rückseite Pflicht. Der Browser verkleinert Fotos (längste Seite 1600 Pixel, unter 2 MB) und entfernt Metadaten wie den Aufnahmeort.
- **Grenzen:** Konto nötig. Höchstens 30 Marktplatz-Inserate pro 24 Stunden (Sammlungs-Karten: 500 pro 24 Stunden). Höchstens 10 Termine je Inserat. Foto-Upload insgesamt 120 pro Stunde, 600 pro Tag. Das Hand-Eintragen funktioniert auch ohne Scanner. Inserate mit Angebot Sammlung erscheinen nicht im Marktplatz.
- **Quelle:** `marktplatz/neu/page.tsx`, `src/components/listing-form.tsx`, `photo-uploader.tsx`, `image-cropper.tsx`, `src/lib/image.ts`, `src/lib/actions/listings.ts`, Migrationen `20261124160000`, `20261124170000_pflichtfotos_slab.sql`, `20261127200000_sammlung.sql`, `20261209090000_bulk.sql`.

### 6.9 Eigenes Inserat bearbeiten, Status, löschen
- **Wo:** `/marktplatz/<id>/bearbeiten` (Kasten "Dein Inserat" auf der Inseratsseite), `/meine-inserate` (Liste mit Status).
- **Schritte:** "Bearbeiten", Status ändern (Aktiv, Reserviert, Erledigt), "Löschen" (mit Bestätigung, endgültig). Bei Karten aus der Sammlung: "Entfernen" mit Grund (Getauscht, Verkauft, Verschenkt, Sonstiges), das fließt in die Zahlen ein. Tauschinteressenten werden angezeigt.
- **Grenzen:** vom Team entfernte Inserate lassen sich nicht ändern ("listing_removed").
- **Quelle:** `marktplatz/[id]/bearbeiten/page.tsx`, `meine-inserate/page.tsx`, `listing-actions.tsx`, `src/lib/actions/listings.ts`.

---

## 7. Kartenscanner und Preis-Check (mit Scan-Guthaben)

Für Gäste gesperrt. Gast und Konto ohne Scanner sehen `/scannen/einstieg` (Erklärung, Anmeldeweg, "Karten suchen ohne Konto" = Suche).

### 7.1 Preis-Check (eine Karte scannen, Preis ansehen)
- **Wo:** `/scannen?modus=preis`. Menüweg: mittlerer Tab der unteren Leiste ("Scannen"), Computer: Kopfzeile "Scannen" bzw. Suche → "Preis-Check", "Karten hinzufügen"-Wahl → "Preis-Check", Messepass-Knopf "Preis checken", Weg `/weiter/preis` und `/messepass/preis` (Anmeldung, dann automatisch hierher).
- **Schritte:** Kamera erlauben, eine Karte in den Rahmen halten (löst automatisch aus, sobald ein Kartenumriss ruhig im Rahmen liegt; runder Auslöser fotografiert sofort; "Kamera-App" öffnet die Handy-Kamera für schärfere Fotos; Licht an/aus). Nach der Erkennung wird die Kamera angehalten und der Preis steht sofort da, mit Hinweis, für welche Ausgabe er gilt. Variante (Normal, Holo, Reverse Holo, 1. Edition; bei One Piece Normal oder Alternate Art), Zustand und Sprache (aus Erkennung vorausgewählt) lassen sich danach antippen. Ergebnis: Cardmarket-Preise (Richtwert/Trend, niedrigstes Angebot ungefiltert, Durchschnitt 1/7/30 Tage; Reverse Holo eigene Preise) und Link zu Cardmarket mit Sprache, Mindestzustand und Variante als Filter. "Nächste Karte", "In die Sammlung".
- **Besonderheiten:** Erkennt Pokémon (de/en/ja) und One Piece (en/ja). Für One Piece und viele japanische Karten gibt es keinen Preis in der App, nur den Cardmarket-Suchlink. One Piece kann nicht in die Sammlung. Es wird nichts gespeichert, außer man fügt die Karte hinzu. Preise von TCGdex/Cardmarket, einmal am Tag aktualisiert, "nur zur Orientierung".
- **Scan-Guthaben:** siehe 7.4.
- **Stations-QR im Kamerabild:** Scannt man dabei einen QR-Code einer Messe-Station dieser App, wird die Station direkt eingelöst (Hinweis "Messe-Station erkannt …"). Fremde QR-Codes zählen nicht.
- **Quelle:** `scannen/page.tsx`, `src/components/scan/scan-mode.tsx`, `scan-prices.tsx`, `station-qr.ts`, `src/lib/actions/cards.ts`, `src/lib/card-prices.ts`, `src/lib/cardmarket.ts`, `docs/SCANNER.md`.

### 7.2 Karten einscannen (laufender Scan-Modus)
- **Wo:** `/scannen`. Menüweg: "+" → "Karten einscannen", im Profil/Binder "Karten hinzufügen" → "Karten scannen".
- **Schritte:** Optional Binder (und Seite) wählen oder "Keinen Binder". "Scannen starten", Karten nacheinander in den Rahmen halten (Kartenrutsche oder Ständer machen es schneller). Zähler, Liste "Zuletzt gescannt", "Pause/Weiter", "Letzte Karte entfernen", "Variante für die nächsten Karten", Klick, Vibration und Aufblitzen beim Foto. Bis zu 3 Karten werden gleichzeitig im Hintergrund erkannt. "Fertig · n prüfen".
- **Prüfen-Liste:** je Karte: Auswahl der richtigen Karte mit Bildern, Zustand (Pflicht), Sprache, Variante, Anzahl; "Zustand/Sprache/Variante für alle"; nicht erkannte Karten wählen oder entfernen oder von Hand eintragen; Gesamtwert laut Cardmarket-Trend; bei Binder-Ziel "Als Stapel in ein Fach" oder "Einzeln auf freie Fächer verteilen" (höchstens eine feste Zahl auf einmal); "Weiter scannen"; "n Karten speichern" legt sie in die Sammlung (Status "Nur Sammlung") und, falls gewählt, in den Binder.
- **Zustimmung "Scanner verbessern":** beim ersten Mal fragt die App, ob unsichere Kartenfotos (nur der Kartenausschnitt, höchstens 14 Tage) zum Lernen gespeichert werden dürfen. Ja/Nein, später änderbar unter Einstellungen → Privatsphäre ("Scanner verbessern"); Ausschalten löscht die Fotos.
- **Quelle:** `src/components/scan/scan-mode.tsx`, `scan-review.tsx`, `src/lib/actions/cards.ts`, `scan-save.ts`, `scan-learning.ts`, `docs/SCANNER.md`.

### 7.3 Binderseite scannen (9 Karten auf einmal)
- **Wo:** `/scannen?modus=seite`. Menüweg: "+" → "Binderseite scannen", "Karten hinzufügen" → "Binder-Seite scannen".
- **Schritte:** Binder und Seite wählen, ganze Seite fotografieren (Kamera oder Galerie), 4 Ecken zurechtziehen ("Ecken anpassen"), "9 Fächer erkennen". Leere Fächer werden übersprungen. Danach dieselbe Prüfen-Liste wie 7.2 (Fach je Karte).
- **Quelle:** `scan-mode.tsx`, `src/lib/scan-binder-placement.ts`.

### 7.4 Scan-Guthaben
- **Mitglieder** (Rolle `member`) zahlen je Scan 1 Scan vom Guthaben. Team/Admin scannen ohne Guthaben. Start: 50 Scans, danach 30 jeden Monat (ab dem Folgemonat), 100 für jeden Event-Check-in, 1 für je 5 gespeicherte gescannte Karten. Angezeigt als "Dein Scan-Guthaben: n Scans" mit Erklärung der Wege, mehr zu bekommen. Ist es leer: Meldung "Scan-Guthaben aufgebraucht", Karten können von Hand eingetragen werden. Zusätzlich Notbremse: 200 Scans pro Mitglied und Tag, 2.000 pro Tag für alle zusammen ("Scanner gerade nicht verfügbar"/"sehr viel gescannt"). Stationen können Extra-Scans vergeben.
- **Nicht gebaut:** Scans kaufen, Freunde einladen.
- **Quelle:** Migration `20261211120000_scan_guthaben.sql`, `20261206150000_scanmodus.sql`, `src/lib/auth.ts` (`usesScanCredit`), `docs/SCANNER.md` Abschnitt 6.

### 7.5 Wenn der Scanner geschlossen ist (`SCANNER_FUER_ALLE=0`)
- Mitglieder können nicht scannen. `/scannen` leitet auf die Hand-Eingabe (`/marktplatz/neu?hand=1&sammlung=1`), der Preis-Check auf die Suche. "Scannen"-Tab führt zur Erklärseite "Der Scanner ist gerade nicht verfügbar". Team/Admin scannen weiter.
- **Quelle:** `scannen/page.tsx`, `scannen/einstieg/page.tsx`, `add-choices.tsx`.

### 7.6 Karten von Hand eintragen / "Karten hinzufügen"
- **Wo:** Auswahlseite `/marktplatz/neu` (mit Scanner), im Profil-Reiter Sammlung "Karten hinzufügen", im Binder "Karten hinzufügen" und Plus in leeren Fächern.
- **Wege:** Scannen, Binder-Seite scannen, Preis-Check, "Von Hand eintragen" (auch für Slabs, Sealed, Konvolute, Bulk).
- **Quelle:** `src/components/add-choices.tsx`, `marktplatz/neu/page.tsx`.

---

## 8. Sammlung, Binder, Highlights, Sammlungswert

### 8.1 Sammlung (Profil-Reiter "Sammlung")
- **Wo:** Eigenes Profil `/profil?tab=sammlung`, fremde `/u/<nickname>?tab=sammlung`.
- **Was:** Regal mit Bindern (Einband mit Farbe, Effekt, Titelbild), "Ohne Binder", Filter nach Markierung (Alle, Nur Sammlung, Tauschen, Verkaufen, Verschenken) und nach Binder. Karten mit Anzahl. Eigene Sammlung: "Neuer Binder", "Karten hinzufügen", Wert-Kasten.
- **Regeln:** "Nur Sammlung"-Karten erscheinen nur im Profil, nicht im Marktplatz. Zum Tauschen/Verkaufen/Verschenken markiert werden sie Inserate. Vorder- und Rückseite sind bei Einzelkarten und Slabs Pflicht; in Sammlung und Binder wird die Vorderseite gezeigt.
- **Quelle:** `src/components/binder/binder-shelf.tsx`, `profile-view.tsx`, `src/lib/profiles.ts`, README.

### 8.2 Binder anlegen und bearbeiten
- **Wo:** `/binder/neu`, `/binder/<id>/bearbeiten`. Menüweg: Sammlung → "Neuer Binder"/"Ersten Binder anlegen", im Binder "Binder bearbeiten".
- **Schritte:** Name (höchstens 40 Zeichen), Farbe des Einbands (Nachtblau, Bernstein, Rot, Blau, Grün, Lila, Schwarz, Creme), Effekt (Ohne, Sternenstaub, Goldfolie, Schimmer, Perlmutt, Galaxie), eigenes Titelbild (Foto, "Zuletzt verwendet" oder eigene Karte zuschneiden), Sichtbarkeit (Alle, Nur Follower, Nur ich). Änderungen werden automatisch gespeichert ("Automatisch gespeichert"). "Binder löschen" (Karten bleiben unter "Ohne Binder").
- **Grenzen:** Konto nötig. Höchstens 50 Binder. Private Binder sieht niemand außer dir; markierte Karten stehen trotzdem im Marktplatz.
- **Quelle:** `binder/neu/page.tsx`, `binder/[id]/bearbeiten/page.tsx`, `src/components/binder/binder-form.tsx`, `src/lib/actions/binders.ts`, Migration `20261127230000_binder.sql`, `20261128000000_binder_effekte.sql`.

### 8.3 Binder durchblättern
- **Wo:** `/u/<nickname>/binder/<id>` (auch `…/ohne` für Karten ohne Binder).
- **Schritte:** Seiten mit 3 × 3 Fächern (Handy: eine Seite, breit: Doppelseite), Blättern per Pfeil/Wischen/Seitenwahl, leere Fächer bleiben sichtbar, "Karten hervorheben" (nach Markierung abdunkeln), Karte antippen = Kartenmenü.
- **Eigener Binder zusätzlich:** Umsortieren: Karte gedrückt halten und in ein anderes Fach ziehen (belegtes Fach: tauschen; am Rand halten blättert um), Plus in leerem Fach (Karten hinzufügen oder vorhandene Karte einsortieren), "Karten hinzufügen", Binder-Einstellungen.
- **Bedingungen:** Fremde Binder nur sichtbar, wenn Binder und Profil es erlauben (öffentlich/Follower).
- **Quelle:** `u/[nickname]/binder/[id]/page.tsx`, `src/components/binder/binder-view.tsx`, `add-to-binder-sheet.tsx`, `src/lib/binders.ts`.

### 8.4 Kartenmenü, Schnell-Markieren (eigene Karten)
- **Wo:** Karte im Binder antippen (eigener Binder).
- **Schritte:** "Ansehen" (Inseratsseite), "Bearbeiten", "Markieren als": Tauschen, Verkaufen, Verschenken (Tauschen und Verkaufen kombinierbar, Verschenken schließt beides aus, alles aus = nur Sammlung), "Übernehmen". Preis-Kachel zeigt Verkaufspreis, eigenen Wert oder Cardmarket-Richtwert (gesamt bei mehreren Exemplaren).
- **Quelle:** `src/components/binder/quick-mark-sheet.tsx`, `src/lib/quick-mark-logic.ts`, `src/components/quick-mark-panel.tsx`, Migration `20261128050000_schnell_markieren.sql`.

### 8.5 Highlights im Profil
- **Wo:** Runde Kreise oben im Profil; Verwaltung `/highlights`.
- **Schritte:** Binder auswählen ("Als Highlight"), Beschriftung bis 20 Zeichen, "Speichern", "Highlight entfernen". Bild ist das Titelbild des Binders oder die Vorderseite der ersten Karte.
- **Konto nötig** (Verwaltung). Anzeigen kann jeder, der das Profil sehen darf.
- **Quelle:** `highlights/page.tsx`, `src/components/profile-highlights.tsx`, `src/lib/actions/highlights.ts`, Migration `20261128030000_profil_highlights.sql`.

### 8.6 Geschätzter Sammlungswert
- **Wo:** Kasten im Profil-Reiter "Sammlung" (eigenes Profil); Schalter unter Einstellungen → Privatsphäre ("Sammlungswert").
- **Was:** Geschätzter Gesamtwert der Sammlung, "n von m Karten bewertet", Stand-Datum; Aufteilung nach Bindern, wertvollste Karten, privater Verlauf (30 Tage, 90 Tage, 1 Jahr, Alle) mit Kurve, eigene Schätzwerte für Sonderfälle (PSA, One Piece, japanisch, 1. Edition) pro Karte. Reihenfolge der Bewertung: aktiver Verkaufspreis, eigener Schätzwert, Cardmarket-Richtwert (Trend, sonst Durchschnitte, nie das niedrigste Angebot). Keine Rendite-Anzeige bei geändertem Bestand.
- **Sichtbarkeit:** Standard nur für dich. Mit Schalter "Geschätzten Sammlungswert im Profil zeigen" sehen andere nur die Gesamtsumme der für sie sichtbaren Binder (nie private Binder, Einzelwerte oder Verlauf).
- **Bedingung:** Die Oberfläche ist still ausgeblendet, solange die Datenbank-Erweiterung fehlt (`docs/SAMMLUNGSWERT.md`). Ob live eingespielt, ist **unklar**.
- **Quelle:** `src/components/collection/collection-value-card.tsx`, `src/lib/collection-value.ts`, `src/lib/actions/collection-value.ts`, `docs/SAMMLUNGSWERT.md`, Migrationen `20261221*`.

---

## 9. Profil, Folgen, Abzeichen

### 9.1 Eigenes Profil
- **Wo:** `/profil`. Menüweg: Profilbild unten rechts (Handy) bzw. Name oben rechts (Computer).
- **Was:** Profilbild, Zahlen (Beiträge, Follower, Folgt), Ort, Beschreibung, Links (Website, zweiter Link, Instagram), "Gefolgt von …", "Profil bearbeiten", "+ Beitrag". Reiter: Beiträge (Standard), Sammlung, Inserate (mit Filter Alle/Zum Tausch/Zum Verkauf/Zu verschenken), Abzeichen (Liste plus besuchte Events). Händler-Profile haben zusätzlich den Reiter "Shop" (nächste Messe, Stand, Angebote, Standort im Hallenplan). Wischen wechselt die Reiter.
- **Quelle:** `profil/page.tsx`, `src/components/profile-view.tsx`, `dealer-profile.tsx`, `profile-highlights.tsx`.

### 9.2 Fremdes Profil
- **Wo:** `/u/<nickname>`. Menüweg: Antippen von Namen/Avataren überall, Suche, Feed.
- **Was:** wie oben. Knöpfe: "Folgen" (bzw. "Folge ich" / "Angefragt"), "Nachricht" (Direktnachricht), Dreipunkt-Menü ("Link kopieren", "Profil melden"). Privates Profil ("Nur meine Follower"): Gäste und Nicht-Follower sehen nur Nickname, Zahlen und Abzeichen, Text "Folge @name, um … zu sehen".
- **Bedingung:** Folgen, Nachricht, Melden nur mit Konto (Gast: Knöpfe führen zur Anmeldung).
- **Quelle:** `u/[nickname]/page.tsx`, `follow-button.tsx`, `message-button.tsx`, `profile-more-menu.tsx`, `src/lib/actions/social.ts`.

### 9.3 Folgen, Folgeanfragen, Follower- und Gefolgt-Listen
- **Wo:** Knopf auf dem Profil; Listen `/u/<nickname>/follower` und `/u/<nickname>/folgt`; Anfragen `/anfragen` und in der Aktivität.
- **Schritte:** "Folgen" (nochmal tippen = entfolgen/zurückziehen). Bei Profilen mit "Follower bestätigen" geht eine Anfrage raus ("Angefragt"). Eigene Follower lassen sich entfernen. Anfragen "Annehmen/Ablehnen".
- **Grenzen:** Konto nötig, höchstens 100 neue Folgen pro Stunde.
- **Quelle:** `u/[nickname]/folgt/page.tsx`, `follower/page.tsx`, `anfragen/page.tsx`, `follow-list.tsx`, `social-buttons.tsx`, Migration `20261124190000_social_profile.sql`.

### 9.4 Abzeichen
- **Wo:** Profil-Reiter "Abzeichen", Hinweise bei Check-in und Station.
- **Liste:** Team, Gründungsmitglied, Erstes Inserat, 10 Inserate, Beliebt (mindestens 10 Follower), Stammgast (3 Events), Stammgast Silber (10), Stammgast Gold (25), Händler-Challenge, Händler, Sponsor, Creator; dazu Event-Abzeichen von Stationen und besuchte Events.
- **Quelle:** `messages/de.json` (Badges), Migrationen `20261124190000`, `20261125100000_phase4_termine.sql`, `20261213090000_haendler_challenge.sql`.

---

## 10. Nachrichten, Aktivität, Mitteilungen, Kummerkasten

### 10.1 Nachrichten (Chat)
- **Wo:** `/nachrichten` (Liste), `/nachrichten/<id>`. Menüweg: Nachrichten-Symbol oben (mit Zähler ungelesener), auf Inseraten und Profilen.
- **Schritte:** Unterhaltungen je Inserat und Interessent, plus Direktnachrichten ("Direktnachricht" vom Profil). Text bis 1.000 Zeichen, Foto anhängen (Vorschau, Text zum Foto, Vollbild öffnen). Echtzeit über Supabase Realtime, Liste lädt von selbst nach. Gelesen-Markierung beim Öffnen. Dreipunkt-Menü: "Unterhaltung melden" (das Team kann dann nur die gemeldete Unterhaltung lesen), "Blockieren"/"Blockierung aufheben", "Unterhaltung ausblenden" (kommt bei neuer Nachricht zurück). Sicherheitshinweis über Zahlung/Versand.
- **Grenzen:** Konto nötig. Höchstens 20 Nachrichten pro Minute, 500 pro Tag. Höchstens 20 neue Unterhaltungen pro Stunde. Keine Nachrichten bei Blockierung. E-Mail-Benachrichtigung bei neuen Nachrichten fehlt (README, UEBERGABE), nur Zähler in der App.
- **Quelle:** `nachrichten/page.tsx`, `nachrichten/[id]/page.tsx`, `chat-thread.tsx`, `src/lib/actions/chat.ts`, `src/lib/chat.ts`, Migration `20261124180000_phase3_chat.sql`.

### 10.2 Aktivität (Herz-Symbol)
- **Wo:** `/aktivitaet`. Menüweg: Herz in der Kopfzeile (Zähler neu).
- **Was:** Liste: neue Follower, Folgeanfragen (Annehmen/Ablehnen direkt in der Liste), angenommene Anfragen, Likes und Kommentare zu Beiträgen, Tauschinteresse, Treffer zu Suchaufträgen, Herzen auf Karten/Binder. Beim Öffnen gilt alles als gelesen. Antippen führt zum Inserat/Beitrag/Profil.
- **Quelle:** `aktivitaet/page.tsx`, `src/lib/notifications.ts`.

### 10.3 Online-Status
- **Was:** Wer die App nutzt, erscheint bei Followern/Gefolgten mit grünem Punkt (aktiv in den letzten 5 Minuten, Speicherung höchstens einmal pro Minute). Schalter unter Einstellungen → Privatsphäre; ausgeschaltet sieht man auch den Status der anderen nicht.
- **Quelle:** `src/components/presence-ping.tsx`, `online-avatar.tsx`, `src/lib/actions/presence.ts`, `einstellungen/presence-form.tsx`.

### 10.4 Mitteilungen aufs Handy (Push)
- **Wo:** Hinweiskasten im Feed (mit "Später" 30 Tage ausblendbar), in Aktivität, Suchaufträgen und unter Einstellungen → Privatsphäre ("Mitteilungen aufs Handy").
- **Schritte:** "Mitteilungen einschalten", Erlaubnis geben, "Test senden", "Ausschalten". Gilt je Gerät. Mitteilungen bei: neuer Follower, Folgeanfrage, angenommene Anfrage, Like, Kommentar, Tauschinteresse, Treffer zum Suchauftrag, Herz auf Karte/Binder.
- **Bedingungen:** nur wenn `VAPID_PRIVATE_KEY` und `SUPABASE_SECRET_KEY` gesetzt sind, sonst Hinweis "wird gerade eingerichtet". iPhone nur, wenn die App auf dem Home-Bildschirm liegt. Konto nötig.
- **Quelle:** `src/components/push-settings.tsx`, `src/lib/push.ts`, `src/lib/actions/push.ts`, `public/sw.js`, Migration `20261125220000_push.sql`.

### 10.5 Kummerkasten
- **Wo:** `/kummerkasten`. Menüweg: Profilmenü → "Kummerkasten".
- **Schritte:** Art (Idee, Fehler, Sonstiges), Nachricht, "Abschicken". Darunter eigene Einsendungen mit Status (Eingegangen, Angesehen, Erledigt). Gespeichert werden Text, Nickname, Zeitpunkt, Herkunftsseite und kurze Gerätebeschreibung.
- **Grenzen:** Konto nötig, höchstens 10 Einsendungen pro Stunde.
- **Quelle:** `kummerkasten/page.tsx`, `feedback-form.tsx`, `src/lib/actions/feedback.ts`, Migration `20261130120000_kummerkasten.sql`.

---

## 11. Termine und Events

### 11.1 Terminübersicht
- **Wo:** `/termine`. Menüweg: Tab "Termine" unten, "Termine" oben, Terminleiste im Feed, Suche.
- **Was:** Kommende Termine als Karten (Datum, Ort, Hinweis "n Inserate werden mitgebracht", freie Händlertische oder "alle vergeben", "Du warst dabei"), vergangene Termine einklappbar (letzte 20). Fehlerkasten, wenn ein Check-in-Link nicht passt.
- **Datenquelle:** Odoo (App Veranstaltungen); wird beim Aufruf bei Bedarf alle 15 Minuten im Hintergrund aktualisiert.
- **Quelle:** `termine/page.tsx`, `src/components/event-card.tsx`, `src/lib/events.ts`, `src/lib/odoo.ts`.

### 11.2 Terminseite
- **Wo:** `/termine/<id>`.
- **Was und Knöpfe:** Titelbild, Datum/Ort (Karte in Google Maps), "Tickets bei EVENTIM" (nur kommende Termine), "Hallenplan" (nur New Year Cardshow), "Messe in 3D erkunden" (nur mit `RUNDGANG_TEST=1`), "Messepass" (nur wenn Messepass mit diesem Termin verknüpft und aktiv), "Einlass"/"Tageskasse live" (nur rund um die Messezeit, ±4 Stunden, wenn Einlassstatus vorhanden), "Weitere Optionen": "In Kalender eintragen" (`.ics`-Datei `/termine/<id>/kalender`), "Google Kalender", "Teilen" (Link kopieren). Zeile zum Check-in (wie es geht, "Du warst dabei", Zahl eingecheckter Personen). Beschreibung aus Odoo, Aussteller-Liste (filterbar nach Einzelkarten, Sealed, Graded) mit Hinweis freie Tische und Link "Händlertisch buchen" (zur Website), Abschnitt "Das bringt die Community mit" mit Inseraten und Seitenaufteilung. Nach Check-in erscheint eine Bestätigung (neuer Besuch, ggf. neues Stammgast-Abzeichen).
- **Karte mitbringen:** Mitglied: "+ Karte mitbringen" führt zu `/termine/<id>/mitbringen` (eigene Karten/Inserate suchen, Angebot, Fotos, Übergabe und Termin prüfen, speichern; höchstens 10 Termine je Inserat; bei vergangenen Terminen nicht). Gast: "Anmelden und Karte mitbringen" merkt den Termin (bis 30 Minuten) und leitet nach der Anmeldung dorthin.
- **Bedingungen:** Termin muss veröffentlicht sein; Terminseiten sind `noindex` außer mit `TRACACON_EVENT_INDEX=1` auf dem passenden Host.
- **Quelle:** `termine/[id]/page.tsx`, `termine/[id]/mitbringen/page.tsx`, `termine/[id]/kalender/route.ts`, `src/components/share-button.tsx`, `event-dealers.tsx`, `src/lib/actions/bring.ts`, `src/lib/bring.ts`, `src/lib/event-search.ts`.

### 11.3 Check-in per QR-Code
- **Wo:** QR-Aushang am Eingang → `/checkin/<code>`.
- **Schritte:** QR mit der Handykamera scannen. Angemeldet: sofort eingecheckt, Weiterleitung zur Terminseite mit Bestätigung und Besuchszähler. Nicht angemeldet: Code wird gemerkt (6 Stunden), Anmeldung oder Registrierung, danach automatisch eingecheckt.
- **Grenzen:** Check-in nur von 2 Stunden vor Beginn bis 2 Stunden nach Ende. Pro Termin einmal. Belohnung: 100 Scans fürs Scan-Guthaben, Stammgast-Abzeichen bei 3/10/25 Besuchen, Event-Abzeichen im Profil. Konto nötig. Auf Messen mit aktivem Messepass kann derselbe QR auch ein Los auslösen (Abschnitt 13).
- **Quelle:** `checkin/[code]/route.ts`, `src/lib/checkin.ts`, `src/lib/post-login.ts`.

### 11.4 Hallenplan mit Händlern (New Year Cardshow im DAS K)
- **Wo:** Abschnitt "Hallenplan & Händler" auf der Terminseite (Knopf "Hallenplan"), im Messepass ("Hallenplan"-Abschnitt), nur für den Odoo-Termin 9 (New Year Cardshow, Kornwestheim).
- **Schritte:** Plan seitlich wischen, Stand antippen oder durch die Händlerleiste wischen: der Stand leuchtet, Karte zeigt Standnummer, Tische, "Bringt mit", "Kommt aus", "Shop", Web-Link, "Zum Shop in der App" (mit Zahl der Inserate), "In 3D ansehen" (bei aktivem Rundgang), "Nächster Stand". Bereiche: WC, Garderobe, Trade Area, Drinks & Food, Chill Area, Eingang, Ausgang, Tageskasse. Option "Durchgang im Plan zeigen". Aus einem Händlerprofil führt "Stand im Hallenplan" direkt zum Stand (`?stand=<nr>`).
- **Hinweis:** Für andere Termine (z. B. Reutlingen) gibt es keinen Hallenplan.
- **Quelle:** `src/components/event-floor-plan.tsx`, `src/lib/event-floor-plan.ts`, `event-hall-plan.ts`, `event-floor-dealers.ts`, `stand-infos*.ts`, `docs/STANDNUMMERN.md`.

### 11.5 Händler-Challenge (Sammelpass) für Besucher
- **Wo:** Kasten "Händler-Challenge" auf der Terminseite (nur Termine mit Hallenplan) und auf der Ergebnisseite nach einer Station.
- **Schritte:** Auf der Messe einchecken und die QR-Codes der teilnehmenden Händlerstände scannen. Jeder Stand = ein Abzeichen/Stempel (Fortschritt "X von Y", Haken je Stand, Händlerfiguren als Kreise, Link zum Stand im Plan). Wer alle hat, bekommt das Abzeichen "Händler-Challenge" im Profil. Mit verknüpftem Konto und gültigem Los zählt eine vollständige Challenge einmal zusätzlich für die passende Ziehung (zweiter Eintrag unter derselben Nummer). Im 3D-Rundgang gibt es einen eigenen "Sammelpass" (der zählt nicht für das echte Gewinnspiel, die 3D-Probe erzeugt kein echtes Los).
- **Bedingungen:** Konto nötig (Gäste sehen die Stände ohne Haken). Stationen verlangen vorherigen Event-Check-in ("not_checked_in").
- **Quelle:** `src/components/dealer-challenge-card.tsx`, `src/lib/dealer-challenge*.ts`, `src/lib/actions/dealer-challenge.ts`, Migrationen `20261213090000_haendler_challenge.sql`, `20261213100000_messepass_challenge_bonus.sql`, `docs/MESSEPASS-VOR-ORT.md`.

### 11.6 Händler melden sich zur Challenge an (Rolle Händler)
- **Wo:** `/termine/<id>/haendler-challenge` (Link "Als Händler mitmachen" im Challenge-Kasten).
- **Schritte:** Stand wählen (bei gebuchtem Tisch fest vorgegeben), Name am Stand, Charakterbild (Foto, rund zugeschnitten), Zustimmung, "Anmeldung senden". Das Team gibt frei, dann erscheint der Händler im Hallenplan und bekommt eine Station. "Teilnahme zurückziehen" löscht Anmeldung und Bilder.
- **Bedingung:** Konto nötig; mitmachen darf nur, wer für diesen Termin einen Tisch gebucht hat (gleiche E-Mail) oder eingeladen wurde; nicht nach Messeende. Siehe auch Abschnitt 17.
- **Quelle:** `termine/[id]/haendler-challenge/page.tsx`, `apply-form.tsx`, `src/lib/actions/dealer-challenge.ts`.

---

## 12. Einlass live (für Gäste)

- **Wo:** `/einlass/<id>` (Knopf "Einlass live" bzw. "Tageskasse live" `…?tageskasse=1` auf der Terminseite). Der QR-Code auf dem Bildschirm am Eingang führt dorthin.
- **Was:** Live-Anzeige ohne Anmeldung: aktuell aufgerufene Nummern ("Nummern a–b: Bitte zum Eingang"), Einlass offen/gestoppt ("Halle voll, bitte auf die Freigabe warten"), geschätzte Wartezeit, "Einlass geschlossen". "Nummer merken": die eigene Wartenummer eingeben; solange man in der App ist, erscheint der Aufruf als Einblendung auf allen Seiten ("Nummer n, du bist dran!"), optional mit Ton. Die Wartenummer selbst gibt es nur beim Team (Zettel), der QR-Code ersetzt kein Ticket.
- **Bedingungen:** nur für veröffentlichte Termine rund um die Messe; bei Verbindungsabbruch Hinweis "Live-Verbindung unterbrochen". Die Probe (`?probe=1`) ist nur Team.
- **Quelle:** `einlass/[id]/page.tsx`, `einlass/[id]/status/route.ts`, `api/einlass/[id]/route.ts`, `src/components/entry/entry-display.tsx`, `entry-alert.tsx`, `src/lib/entry-data.ts`, `docs/EINLASS.md`.

---

## 13. Messepass, Stationen, Gewinnspiel

Alles in diesem Abschnitt hängt an `EVENT_PASS_ENABLED=true` (plus Service-Schlüssel) und, für den öffentlichen Messepass, an der Freigabe "live" in der Regie. Ob das heute in Produktion an ist, ist **unklar**. Ohne Schalter liefern `/messepass` und `/messepass/buehne` 404, der Eintrag "Messepass" im Profilmenü fehlt.

### 13.1 Messepass (Flyer-QR, Los holen)
- **Wo:** `/messepass` (Eintrag im Profilmenü "Messepass", Knopf auf der Terminseite, Flyer-QR). Auch ohne Konto.
- **Schritte:** Seite öffnen, "Los holen" (ein Los pro Browser, ohne Konto, ohne Name/E-Mail). Es erscheinen Losnummer (z. B. "Erste Runde"/"Late Access"), Ziehungszeit, Hinweis zur Abholung. "Los aktualisieren". Während der eigenen Ziehung aktualisiert sich die Seite, bei Gewinn erscheint eine goldene Meldung (optional Vibration/Ton). Abholung: persönlich beim Team an der Bühne die Losnummer in der geöffneten App zeigen. Optional Vorschau der Preise ("Das kannst du gewinnen"), wenn das Team sie freigibt. Zeitfenster je Runde (Anmeldeschluss, Ziehung) stehen auf der Seite.
- **Abschnitte:** "Messepass entdecken" mit Sprungmarken: Hallenplan (schematischer Besucherplan mit Bereichen: Haupteingang, Garderobe, Foyer & Händlergänge, Festsaal, Bühne, Trade Area, Restaurant, Chill Area, WC), Händler-Hallenplan, "Messe in 3D erkunden" (bei `RUNDGANG_TEST=1`), Trade Area, Messestationen, "App entdecken", "Preisscanner" (nur für Mitglieder mit Scanner; Gäste sehen "Preisscanner: anmelden & Preis checken").
- **Grenzen:** Das Los ist an den Browser gebunden (Cookie 2 Tage); anderes Gerät oder gelöschte Website-Daten = Los nicht sichtbar. Mit Konto lassen sich Besuch und Scans später übernehmen. Kein Nachweis je Ticket oder Person. Anmelden nur innerhalb der Zeitfenster.
- **Quelle:** `messepass/page.tsx`, `src/components/event-pass/flyer-pass.tsx`, `flyer-ticket.tsx`, `winner-signal.tsx`, `hall-plan.tsx`, `src/lib/event-pass/*`, `docs/MESSEPASS.md`, `MESSEPASS-FLYER.md`, `MESSEPASS-REGIE.md`, Migrationen `20261211180000_event_pass.sql`, `20261211200000_event_pass_flyer.sql`.

### 13.2 Vor-Ort-Check-in und Messestationen (QR-Codes)
- **Wo:** `/qr/<code>` (QR-Codes an Stationen), Ergebnis `/stationen/<code>`, Fehlerseite `/stationen`. Zusätzlich Kamera-Knopf "Einchecken & Los holen" im Messepass und Erkennung im Kartenscanner.
- **Schritte:** Station mit Handykamera, Messepass-Kamera oder Scanner scannen. Angemeldet: Belohnung wird sofort eingelöst, Ergebnisseite zeigt "Geschafft!", Extra-Scans für den Preis-Check, Abzeichen (Link ins Profil), Stempelkarte ("Stempel-Rallye: 3 von 5", wer alle hat, zeigt die Seite am Tracacon-Stand), "Goldenes Ticket" (nur der Erste, mit Preisanzeige nur für den Finder), Händler-Challenge-Fortschritt, Links "Zum Preis-Check" und "Zum Messepass". Nicht angemeldet: Code gemerkt, Anmeldung/Registrierung, danach automatisch eingelöst. Im Messepass kann der erste gültige Stationsscan auch den Besuch bestätigen und ein Los erzeugen (ein Los pro Browser/Konto, ohne Konto möglich).
- **Grenzen:** jede Station einmal pro Mitglied, Zeitfenster und Ausschalten möglich; Fehler: ungültig, noch nicht offen, vorbei, "zu spät, schon jemand anderes" (Goldenes Ticket), zu schnell. Höchstens eine bestimmte Rate (Meldung "Langsam!"). Konto nötig für Abzeichen/Scans. Die Stationstypen im Plan sind laut Doku zunächst Platzhalter.
- **Quelle:** `qr/[code]/route.ts`, `stationen/[code]/page.tsx`, `stationen/page.tsx`, `src/lib/stations.ts`, `stations-shared.ts`, `src/lib/event-pass/physical-visit.ts`, `src/components/event-pass/visit-camera.tsx`, `visit-stations.tsx`, `docs/MESSE-STATIONEN.md`, `MESSEPASS-VOR-ORT.md`, Migrationen `20261212090000_messe_stationen.sql`, `20261212120000_event_pass_station_entry.sql`.

### 13.3 Einstiege mit Rückweg (`/weiter/<ziel>`)
- `/weiter/preis` (Preis-Check), `/weiter/messepass`, `/weiter/haendler` (und `haendler-<termin>`): angemeldet direkt zum Ziel, sonst Anmeldung und danach automatisch zum Ziel.
- **Quelle:** `weiter/[ziel]/route.ts`, `src/lib/stations-shared.ts`.

### 13.4 Beamer-Anzeige der Ziehung
- `/messepass/buehne`: nur Anzeige (Preis und Losnummer, Wartebildschirm, Offline-Hinweis), 404 ohne aktiven Messepass. Für das Publikum im Saal gedacht, keine Bedienung.
- **Quelle:** `messepass/buehne/page.tsx`, `stage-screen.tsx`.

---

## 14. 3D-Rundgang im DAS K

### 14.1 Gemeinsamer Rundgang
- **Wo:** `/termine/<id>/rundgang`. Menüweg: Terminseite → "Messe in 3D erkunden" (und im Hallenplan "In 3D ansehen" je Stand, Messepass "Messe in 3D erkunden"). Vollbild über der App mit "← Zurück zum Hallenplan".
- **Bedingung:** nur mit `RUNDGANG_TEST=1` und nur für Termine mit Hallenplan (New Year Cardshow). Sonst 404 und die Knöpfe fehlen.
- **Schritte:** "Gemeinsam starten": Alle (auch angemeldete) erscheinen als Gast mit zufälligem Namen, keine Profile, keine Fotos, kein Mikrofon, keine Kamera. Laufen (Tasten W/A/S/D, Pfeile, Shift = schnell, Wischen/Joystick am Handy), Umsehen (Ziehen, "Maus-Blick"), "Kamera" (nur Ansicht), "Übersicht"/Karte (M) zum Anklicken von Orten, E = Infos/Öffnen. Raumchat für alle im Raum ("Nachricht an den Raum", Gäste ansprechen über die Liste), Gäste stumm schalten, blockieren, melden. Händlerstände mit Figur: Stand betreten zeigt Infos, Bilder und Tische. Sammelpass: "Stempel im Rundgang sammeln" direkt am Stand ("Weg zum Stand zeigen"). Menü: Ton, Tempo, Grafik, "Figuren ausblenden", "Zum Startbild", "Messeinfos & Tickets" (Link zur Termin-/Ticketseite).
- **Grenzen:** höchstens 64 gleichzeitig verbundene Gäste im Raum, Verbindungs- und Cookie-Bremsen, Gast-Cookie 24 Stunden, Meldungen/Sperren 7 Tage, keine Chat-Historie.
- **Quelle:** `termine/[id]/rundgang/page.tsx`, `src/components/tour-frame.tsx`, `public/rundgang-das-k/*`, `workers/rundgang-room.js`, `src/app/api/rundgang/*`, `docs/RUNDGANG-TEAMTEST.md`, `RUNDGANG-HAENDLERFIGUREN.md`.

### 14.2 "Meine Figur" (Foto-Figur, Avatar im Rundgang)
- **Wo:** Menüpunkt "Meine Figur" im Rundgang.
- **Schritte:** Figur selbst gestalten (Farbe, Haare, Oberteil, Brille, drehen) und "Figur übernehmen". Optional Foto auswählen/aufnehmen: Der Browser verkleinert das Bild, entfernt Metadaten, nach Zustimmung zeichnet die KI eine Legetrick-Figur (Vorschlag drehen, ändern, erneut versuchen, übernehmen). Gespeichert wird nur die bestätigte Figur in diesem Browser, nicht das Foto. Auch HEIC (iPhone) wird im Browser umgewandelt.
- **Bedingungen:** Manuelle Figur immer, auch als Gast. Die Foto-Funktion nur mit `RUNDGANG_TEST=1` **und** `RUNDGANG_FOTO_TEST=1` (Standard aus), Konto mit Nickname nötig; Bild-KI nur mit `GEMINI_API_KEY`. Limits: 4 pro Minute je Konto, 30 pro Minute gesamt, 30 je Konto und 100 insgesamt pro UTC-Tag, JPEG bis 350 KB. Datenschutzhinweis dazu ist laut Doku noch zu prüfen.
- **Händler:** Freigegebene Händler übernehmen ihre Figur am eigenen Stand (Abschnitt 17).
- **Quelle:** `public/rundgang-das-k/avatar-*.js`, `zusammen-probe.js`, `src/app/api/rundgang/figur/route.ts`, `src/lib/tour-photo-avatar.ts`, `docs/FOTO-AVATAR.md`.
- **Hinweis:** Der Grundriss-Editor ("Grundriss bearbeiten") erscheint nur mit dem Adressparameter `?editor=1` (interne Funktion, kein Besucherfeature).

---

## 15. App installieren

### 15.1 Installationshinweis
- **Wo:** schwebender Hinweis unten beim ersten Öffnen auf dem Handy ("Tracacon App aufs Handy holen"), Seite `/app` (Ziel von QR-Codes und Links, "Hilfe & andere Geräte").
- **Schritte:** Android/Chrome: "Jetzt installieren" öffnet die echte Installation. iPhone/Safari und Android ohne Direktweg: Anleitung in 3 Schritten (Teilen → "Zum Home-Bildschirm" → "Hinzufügen" bzw. ⋮ → "App installieren"). In Browsern von Instagram, Facebook, TikTok usw.: Hinweis, im Browser zu öffnen. Am Computer: Hinweis auf QR-Code/Handy. Schon installiert: Hinweis "Die App ist auf diesem Gerät schon installiert". Hinweis lässt sich schließen und kommt nach 7 Tagen wieder.
- **Technik:** Web-App-Manifest (Name "Tracacon App", Symbole, Vollbild), Service Worker `/sw.js` (nötig für Installation und Mitteilungen).
- **Quelle:** `src/components/install-banner.tsx`, `app/page.tsx`, `src/app/manifest.ts`, `public/sw.js`.

---

## 16. Nur fürs Team, Admin, Händler-Tools (nicht in der Besucherliste)

Zugriff nur mit Rolle `team`/`admin` (Seiten rufen `requireRole`). Im Profilmenü erscheint dann "Team" (Übersicht `/team`). Admin zusätzlich "Admin-Bereich öffnen". Team/Admin können "Ansicht wechseln" (Team / Händler / Besucher) und so die App als Besucher ansehen (Banner "Du siehst die App gerade als Besucher").

- Team-Übersicht `/team`: Einlass und Tageskasse (`/team/einlass`, Kasse), Termine und Check-in-Aushang (`/team/termine`), Messe-Stationen und QR-Codes (`/team/stationen`), Gewinnspiel-Regie und Ziehung (`/team/messepass`, nur mit Service-Schlüssel), Händlerkonten und Einladungen (`/team/haendler`), Händler-Challenge-Freigaben (`/team/haendler-challenge`), Rollen und Abzeichen (`/team/rollen`), Zahlen (`/team/zahlen`), Moderation (`/moderation`, `/moderation/unterhaltung/<id>`), Kummerkasten-Auswertung (`/team/kummerkasten`), Messepass testen (`/team/messepass-test`), Scanner-Test (`/team/scan-test`, speichert Testfotos), Messe prüfen/Aushang/Probe unter `/team/termine/<id>/…`.
- Admin: `/admin` (Verwaltung, Rollen).
- Team-Einlass-Steuerung `/team/einlass/<id>` (und `/einlass/<id>?probe=1`).
- Team/Admin sehen die Tempo-Messung im Scanner und scannen ohne Guthaben.
- Stand-Werkzeuge für Händler (`/haendler/etiketten` QR-Etiketten, `/haendler/verkauf` Verkauf scannen, `/haendler/verkaeufe` Verkaufsliste): nur Team/Admin, solange `STAND_WERKZEUGE_FUER_ALLE≠1` (für Händler "Bald verfügbar"). Ein Besucher, der ein Etiketten-QR scannt (`/e/<code>`), wird auf das Inserat im Marktplatz geführt.

Quellen: `src/app/[locale]/team/*`, `moderation/*`, `admin/page.tsx`, `src/components/user-menu.tsx`, `src/lib/auth.ts`, `docs/KASSE.md`, `EINLASS.md`, `HAENDLERKONZEPT.md`.

---

## 17. Rolle "Händler" (normales Mitglied mit beantragter/bestätigter Rolle)

- **Händler werden beantragen:** `/haendler` (Einstieg, z. B. vom Knopf "Für Händler" auf tracacon.de). Zeigt Vorteile, noch freie Tische ("Tisch buchen" führt zur Terminseite/Website), Formular "Händler werden" je Termin; Status Ausstehend/Freigegeben/Abgelehnt. Gast: Anmelden oder Registrieren mit Rückweg. Das Team gibt frei. Besteht schon ein freigegebener Tisch, geht es direkt ins Profil.
- **Händlerprofil gestalten:** `/haendler/profil` (Logo mit Zuschnitt, Shop-Name, Über-uns-Text, Link zum Online-Shop, Sortiment je Messe, Besonderes pro Messe). Händlerprofil bekommt, wer auf tracacon.de einen Tisch mit derselben E-Mail gebucht hat oder vom Team eingeladen wurde. Im Profil Reiter "Shop" mit kommenden/vergangenen Messen, Stand im Hallenplan, Händler-Challenge-Status.
- **Einladungslink des Teams:** `/haendler/einladung/<code>` (Konto nötig; "Einladung annehmen" verknüpft das Konto mit dem Termin).
- **Händlerportal-Zugang per E-Mail-Code:** `/haendler/start`, `/haendler/zugang`, `/haendler/antwort`, nur mit `TRACACON_DEALER_PORTAL=active`; "Mein Händlerbereich" zeigt freigegebene Messen, Knopf zur Website für Buchung/Rechnungsdaten.
- **Figur am eigenen Stand im 3D-Rundgang:** nur freigegebene, eindeutig zugeordnete Händler; Bild über die Händler-Challenge-Anmeldung.
- **Quellen:** `haendler/page.tsx`, `haendler/profil/page.tsx`, `haendler/einladung/[code]/page.tsx`, `haendler/zugang/page.tsx`, `src/components/dealer-profile.tsx`, `dealer-shop-form.tsx`, `src/lib/dealer-portal*.ts`, `src/lib/actions/dealer-*.ts`, `docs/HAENDLERKONZEPT.md`.

---

## 18. Einstellungen (angemeldet)

Übersicht `/einstellungen` mit drei Bereichen. Menüweg: Profilmenü → "Einstellungen".

### 18.1 Profil (`/einstellungen/profil`)
- Profilbild hinzufügen/ändern/entfernen (quadratisch zuschneiden, Metadaten werden entfernt), Ort, "Über mich" (bis 500 Zeichen), Website (muss mit https:// beginnen), zweiter Link, Instagram-Name (auch kopierter Link), Sprache.
- **Quelle:** `einstellungen/profil/page.tsx`, `avatar-form.tsx`, `profile-form.tsx`, `src/lib/actions/profile.ts`.

### 18.2 Privatsphäre (`/einstellungen/privatsphaere`)
- **Wer sieht dein Profil:** Alle (auch Gäste) oder "Nur meine Follower" (andere sehen nur Nickname, Zahlen, Abzeichen); "Follower bestätigen" (Anfragen annehmen/ablehnen). Hinweis: Inserate im Marktplatz bleiben für alle sichtbar.
- **Sichtbarkeit in der Community:** Online-Status zeigen, "Neu dabei" zeigen (14 Tage).
- **Sammlungswert im Profil zeigen** (nur sichtbar, wenn die Datenbank-Erweiterung da ist).
- **Auch auf tracacon.de als neues Mitglied erscheinen:** zeigt nur den Nickname auf der Homepage, höchstens in den ersten 14 Tagen, nur bei öffentlichem Profil (Schnittstelle `/api/community/new-members`, nur für tracacon.de, mit Bremse). Nur sichtbar, wenn die Wahl abrufbar ist.
- **Scanner verbessern:** Fotos meiner Scans zum Lernen verwenden (nur für Nutzer des Scanners oder wer schon zugestimmt hat). Ausschalten löscht Fotos und Gelerntes.
- **Mitteilungen aufs Handy** (siehe 10.4).
- Änderungen werden sofort gespeichert.
- **Quelle:** `einstellungen/privatsphaere/page.tsx`, `privacy-form.tsx`, `presence-form.tsx`, `collection-value-form.tsx`, `website-welcome-form.tsx`, `scan-learning-form.tsx`, `src/lib/website-community.ts`, `api/community/new-members/route.ts`.

### 18.3 Konto (`/einstellungen/konto`)
- Sprache der App, Passwort setzen/ändern (einmal, mit Auge, 8 bis 72 Zeichen; bei Google-Konten sinnvoll, bei zu alter Sitzung Hinweis, sich mit Code neu anzumelden), Konto löschen (zur Bestätigung das Wort LÖSCHEN eingeben; löscht Konto und Profil sofort und endgültig).
- **Quelle:** `einstellungen/konto/page.tsx`, `locale-form.tsx`, `password-form.tsx`, `delete-account-form.tsx`.

---

## 19. Technische Sicherungen, die Besucher spüren (Grenzen)

- Allgemeine Anfragebremse pro Minute (Konto, anonym, IP): bei Überschreitung Seite "zu viele Anfragen" (`src/proxy.ts`, `src/lib/rate-limit.ts`, Grenzen in `wrangler.jsonc`: z. B. Gäste 1.200 Lesen und 120 Schreiben pro Minute, Mitglieder 1.200/60).
- Alle Fotos: Browser verkleinert, entfernt Metadaten, Speicher erlaubt JPEG/WebP bis 2 MB; 120 Uploads pro Stunde, 600 pro Tag (`20261127120000_sicherheit_grenzen.sql`).
- Kein Tracking, keine Werbung (Datenschutzentwurf). Alle Seiten `noindex` bis zum Start.

---

## 20. Offene Punkte und Unklares

- Welche Schalter in der Live-Umgebung gesetzt sind (außer `RUNDGANG_TEST=1`, `ROOM_CHAT=1`): **unklar**. Betrifft insbesondere `EVENT_PASS_ENABLED`, `TRACACON_GOOGLE_AUTH`, `TRACACON_DEALER_PORTAL`, `RUNDGANG_FOTO_TEST`, `VAPID_PRIVATE_KEY`, `INSTAGRAM_TOKEN`, `SCANNER_FUER_ALLE`, `STAND_WERKZEUGE_FUER_ALLE`.
- Ob alle Datenbank-Migrationen live eingespielt sind (z. B. Suchaufträge, Sammlungswert, Händlerportal), ist aus dem Code **nicht erkennbar** (`supabase/pruefen/fehlende-teile.sql` prüft das).
- Staging-Worker setzt `RUNDGANG_TEST` nicht in `wrangler.jsonc` (Umgebungsvariablen werden dort nicht vererbt); ob er im Dashboard gesetzt ist, ist **unklar**.
- Mengenlimits für "Tauschinteresse" und Kartenherzen: im gelesenen Code nicht gefunden (**unklar**).
- E-Mail-Benachrichtigung bei neuen Nachrichten fehlt; Impressum, Datenschutz, Regeln sind Platzhalter; Botschutz (Turnstile) bei Anmeldung fehlt (`docs/UEBERGABE.md`).
- Scans kaufen und Freunde einladen sind nicht gebaut (`docs/SCANNER.md`).
- Der Scanner erkennt nur Pokémon und One Piece; Preise gibt es nur für Karten aus der TCGdex/Cardmarket-Quelle.
