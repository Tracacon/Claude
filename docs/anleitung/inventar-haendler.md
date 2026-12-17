# Inventar: Funktionen für Händler (Tracacon App)

Stand: Code im Ordner `/home/user/claude`, Zweig `main` (letzter Commit 064b3a7, Merge #275). Nur gelesen, nichts geändert.
Quellen sind Dateipfade; Zeilen beziehen sich auf den gelesenen Stand. "unklar" = aus dem Code nicht sicher zu entscheiden.

Kurzbegriffe: **Händler** = Konto mit mindestens einer Freigabe (Tabelle `dealer_approvals`, Status `approved`, oder automatisch über Odoo-Portal). **Team** = Rolle team/admin. **Messe mit Hallenplan** = Termin, dessen Odoo-Seite die Event-Nummer 9 hat (New Year Cardshow, DAS K; `src/lib/event-hall-plan.ts`, Funktion `hasDasKHallPlan`).

---

## 0. Schalter und Feature-Flags (alle Werte stehen nicht im Repo, nur im Cloudflare-Dashboard; aktueller Stand daher "unklar")

| Schalter | Wirkung | Standard ohne Eintrag | Quelle |
| --- | --- | --- | --- |
| `STAND_WERKZEUGE_FUER_ALLE=1` | Schaltet QR-Etiketten, "Verkauf scannen", Verkaufsliste für alle Händler frei. Nur Oberfläche, die Datenbank erlaubt es freigegebenen Händlern ohnehin (`_labels_allowed`). | aus (nur Team/Admin, nach echter Rolle `real_role ?? role`) | `src/lib/auth.ts:109-113`, `docs/HAENDLERKONZEPT.md`, SQL `20261215120000_haendler_etiketten.sql:48-60` |
| `TRACACON_DEALER_PORTAL` = `off` / `preview` / `active` | Odoo-Verkaufsauftrag mit Haken "Händler freigegeben" verleiht Händlerrechte. `preview`: nur Vorschau im Team-Bereich. `active`: Freigabe, E-Mail-Code-Zugang, Händlerprofil kommt aus Odoo. | `off` | `src/lib/dealer-portal.ts:54-56`, `docs/HAENDLERKONZEPT.md` |
| `TRACACON_DEALER_PROVIDER` (`google` oder `custom:<name>`) | Gemeinsame Anmeldung Odoo/App (OIDC). | leer, dann E-Mail-Code | `src/lib/dealer-portal.ts:109-112` |
| `TRACACON_AUTH_ORIGIN`, `TRACACON_GOOGLE_AUTH=1` | Rücksprungadresse bzw. Google-Anmeldung. | aus | `src/lib/google-auth.ts`, `docs/GOOGLE-ANMELDUNG.md` |
| `SCANNER_FUER_ALLE=0` | Notschalter: Scanner nur für Team/Admin; Mitglieder tragen von Hand ein. | Scanner für alle Mitglieder an | `src/lib/auth.ts:116-119`, `docs/UEBERGABE.md` |
| `RUNDGANG_TEST=1` | 3D-Rundgang, Händlerstände, Händlerfiguren. In `wrangler.jsonc` Zeile 41 fest auf `1`. | in `wrangler.jsonc` an | `wrangler.jsonc`, `src/app/api/rundgang/*` |
| `RUNDGANG_FOTO_TEST=1` | Foto-in-Figur-Umzeichnung (Workers AI/Gemini). | aus | `src/app/api/rundgang/figur/route.ts:79`, `docs/RUNDGANG-HAENDLERFIGUREN.md` |
| `ROOM_CHAT=1` | Raumchat im Rundgang. | in `wrangler.jsonc` an | `wrangler.jsonc` |
| Cookie `ansicht` (`haendler` / `besucher`) | Ansichtswechsel für Team/Admin, 12 Stunden. Keine Rechteänderung, nur Oberfläche. | nicht gesetzt | `src/lib/actions/view-mode.ts`, `src/lib/auth.ts:39-71` |

Weitere: Odoo-Zugang `ODOO_*` (Terminabgleich, Händlerliste); Zahlungs-/Kassen-Freigabe der Tageskasse nur durch Admin (`docs/KASSE.md`), nicht für Händler.

---

## 1. Händler werden und Freigabe

Es gibt vier Wege zur Händlerfreigabe (Tabelle `dealer_approvals`, Quelle `request` / `booking` / `invite` / `odoo`). Ohne Freigabe ist jedes Konto "Besucher".

### 1.1 Rolle wählen (Hinweis, keine Freigabe)
- Pfad: `/rolle` (Banner "Rolle wählen" oben im eigenen Profil, `src/app/[locale]/profil/page.tsx:48-50`; nach Registrierung automatisch, `src/lib/actions/profile.ts:69`).
- Schritte: Besucher / Händler / Sponsor / Creator wählen, "Rolle speichern". Bei "Händler" geht es weiter nach `/haendler`.
- Grenzen: "Händler" ist nur ein Wunsch ("Hinweis fürs Team", SQL `20261219090000_rollenwahl.sql:4-5`). Das Team bestätigt unter `/team/rollen`, das setzt aber nur "erledigt", keine Rechte. Sponsor/Creator werden dort zu Abzeichen.
- Quelle: `src/app/[locale]/rolle/page.tsx`, `src/lib/actions/roles.ts:14-26`, `src/lib/roles.ts`.

### 1.2 Händlerbereich `/haendler` (Einstieg, "Für Händler")
- Pfad: kein Menüpunkt im Profilmenü. Erreichbar über Rollenwahl, nach der Anmeldung (E-Mail-Code), per Link der Homepage ("Für Händler"), aus der Team-Vorlage `integrations/odoo/haendlerbereich.html`, `/haendler?messe=<Termin-ID>` (Einladung zu einer Messe).
- Verhalten: Händler mit Portal-Verbindung werden direkt auf `/haendler/profil` geleitet (Zeile 38-40); sonst Händler mit mindestens einer Messe auf `/profil` (Zeile 41). Andere sehen vier Aufzählungspunkte (`hubPoint1-4`), ihre Anträge samt Status, das Antragsformular und bis zu fünf Messen mit freien Tischen.
- Quelle: `src/app/[locale]/haendler/page.tsx`.

### 1.3 Händler beantragen (Weg 1)
- Pfad: `/haendler` → Abschnitt "Händler werden" → Messe wählen, Shop-Name (max. 60), Nachricht an das Team (max. 300, freiwillig) → "Händler werden beantragen".
- Bedingungen: angemeldet mit Spitzname (Begrüßung abgeschlossen); Messe veröffentlicht und noch nicht beendet (`dealer_request`, SQL `20261216090000_haendler_freigabe.sql`); ein Antrag je Messe; nach Ablehnung oder Freigabe kein neuer Antrag. Status wird mit ⏳/✅/✖️ angezeigt.
- Im Portal-Modus (`active`) wird derselbe Antrag zur Ausnahme "Meine Buchung fehlt oder ist falsch" und steht in einem eingeklappten Bereich.
- Quelle: `src/app/[locale]/haendler/request-form.tsx`, `src/lib/actions/dealer-accounts.ts:202-217`.

### 1.4 Freigabe durch das Team (Weg 2)
- Pfad: Profil → Menü → Team → "Händlerkonten" (`/team/haendler`).
- Schritte: Offene Anträge freigeben/ablehnen (Hinweis, ob die E-Mail zu einer Tischbuchung passt); je Messe (nächste 10 Termine) Buchungen aus Odoo aufklappen, einzelne Konten freigeben; Freigaben zurücknehmen ("Freigabe zurücknehmen"); Sammel-Ansprache (`bulk-outreach.tsx`); Einladungslinks erstellen.
- Grenzen: nur Team/Admin. Einladungen können in der Oberfläche nicht widerrufen werden (unklar, ob per SQL möglich; in der Oberfläche kein Knopf).
- Quelle: `src/app/[locale]/team/haendler/page.tsx`, `src/lib/actions/dealer-accounts.ts:219-232`, `src/lib/dealer-outreach.ts`.

### 1.5 Einladungslink (Weg 3, Händler mit anderer E-Mail)
- Pfad: Team erstellt unter `/team/haendler` pro Messe einen Link `/<sprache>/haendler/einladung/<code>` (16 bis 32 Zeichen), schickt ihn persönlich.
- Schritte Händler: Link öffnen → ggf. anmelden/registrieren (danach Link erneut öffnen) → "Einladung annehmen" → Weiterleitung zur Händler-Challenge dieser Messe.
- Grenzen: Link nur einmal für ein Konto; bei Einlösung durch anderes Konto "schon benutzt"; Einlösung gilt als Freigabe.
- Quelle: `src/app/[locale]/haendler/einladung/[code]/page.tsx`, `src/lib/actions/dealer-accounts.ts:167-198`, SQL `20261216090000_haendler_freigabe.sql` (`dealer_invite_redeem`).

### 1.6 Odoo-Portal (Weg 4, nur wenn `TRACACON_DEALER_PORTAL=active`)
- Ablauf laut Doku: Team setzt nach Zahlungseingang am Odoo-Verkaufsauftrag den Haken "Händler freigegeben". Beim nächsten Terminabgleich (Team → Termine → Odoo-Abgleich, sonst Hintergrund nach 15 Minuten bei Seitenaufruf) entsteht die Verbindung (`dealer_portal_links`, Kontakt-ID muss in Auftrag, Tischkontakt und Portalkonto identisch sein).
- Zugang: `/haendler/start` (Route, leitet zur gemeinsamen Anmeldung) oder `/haendler/zugang` (E-Mail eintragen, "Anmeldecode anfordern", Code eingeben, "Händlerbereich öffnen"). Es wird nur ein Code versandt, wenn eine passende, nicht abgelaufene (24 Stunden) Freigabe vorliegt, immer dieselbe Antwort, kein Hinweis auf bestehende Konten.
- Rücknahme: Haken entfernen oder Stornierung beim nächsten erfolgreichen Abgleich; nach 24 Stunden ohne Abgleich, Veranstaltungsende oder wegfallender E-Mail-Bestätigung pausieren die automatischen Rechte. Manuelle Freigaben und Einladungen bleiben.
- Quelle: `src/lib/dealer-portal.ts`, `src/lib/dealer-portal-server.ts`, `src/lib/actions/dealer-login.ts`, `src/app/[locale]/haendler/zugang/*`, `src/app/[locale]/haendler/start/route.ts`, `.../antwort/route.ts`, SQL `20261220120000_haendlerportal.sql`, `docs/HAENDLERKONZEPT.md`.

### 1.7 Bedingungen, die für alle Wege gelten
- Alle Händlerfunktionen fragen `_dealer_events(user)` ab (SQL). Ergebnis: nur freigegebene Messen zählen.
- Team-Konten dürfen Shop-Angaben speichern, ohne Händler zu sein (nur für sich sichtbar), SQL `20261214150000_haendler_ansicht_team.sql`.

---

## 2. Händlerprofil

### 2.1 Reiter "Shop" im eigenen Profil und Besucheransicht
- Pfad: Profil (`/profil`) bzw. fremdes Profil (`/u/<spitzname>`), Reiter-Beschriftung "Shop" (`DealerProfile.tab`), erster Reiter bei Händlern. Händler-Abzeichen "🏪 Händler" neben dem Namen. Reihenfolge der Reiter: Shop, Beiträge, Sammlung, Inserate, Abzeichen.
- Inhalt (Händler selbst und Besucher): Titelbild (Messe-Cover), Logo, Shop-Name, Beschreibung, Spiele-/Waren-Chips, Link, drei Zahlen (vergangene Messen, kommende Messen, Inserate), Knöpfe "Meine Inserate"/"Inserate ansehen" und (nur Händler selbst) "Shop bearbeiten"; je kommender Messe: Datum, Ort, Standnummer, Tischzahl, "Das bringe ich mit", Challenge-Status, Knopf "Mein Stand im Hallenplan"/"Stand im Hallenplan"; weitere buchbare Messen (nur für den Händler selbst); vergangene Messen als Liste.
- Quelle: `src/components/profile-view.tsx:36-37, 176-199, 321-323`, `src/components/dealer-profile.tsx` (komplett), `src/lib/profiles.ts:47-131`.
- Sichtbarkeit: nur wenn das Profil für den Betrachter sichtbar ist (`can_view_profile`). Bei Profilsichtbarkeit "nur Follower" sehen Fremde weder Händlertab noch Shop-Angaben.

### 2.2 Händlerprofil gestalten `/haendler/profil`
- Pfad: Profil → Reiter "Shop" → "Shop bearbeiten" (nur dieser eine Zugang; kein Eintrag im Profilmenü).
- Felder des Formulars (Reihenfolge wie im Formular; * = Pflicht):
  1. Logo * (Kamera/Galerie, runder Zuschnitt 512×512, JPEG, Speicher `haendler-logos`, "Logo entfernen" möglich, aber ohne Logo kein Speichern)
  2. Shop-Name * (max. 60)
  3. Über deinen Shop und was du zur Messe mitbringst * (max. 300)
  4. Link zu eurem Online-Shop (frei, max. 200; "instagram.com/x" wird zu https automatisch; nur https erlaubt)
  5. Woher kommst du? (Ort, max. 60, freiwillig)
  6. Adresse deines Shops (max. 120, freiwillig; erscheint beim Stand im Hallenplan)
  7. Rechnungsangaben (nur Händler selbst und Team): Firma oder Name *, Straße und Hausnummer *, PLZ *, Ort *, Land *, Telefon *, USt-IdNr. (freiwillig, max. 20)
  8. Spiele (Mehrfachauswahl: Pokémon, One Piece, Lorcana, Magic, Yu-Gi-Oh!, Dragon Ball Super, Digimon, Riftbound, Cyberpunk)
  9. Was du anbietest (Einzelkarten, Sealed, Graded)
- Vorbelegung beim ersten Mal aus dem Händlerprofil von tracacon.de (Name, Link, Spiele, Waren), sofern Odoo-Angaben vorliegen (`src/app/[locale]/haendler/profil/page.tsx:212-236`).
- Speicherlogik: `dealer_profile_save` (Name, Text, Link, Tags, Logo), danach `dealer_profile_place_save` (Ort/Adresse, ein Fehler hier bricht das Speichern nicht ab, wird nur protokolliert), danach `dealer_profile_billing_save`. Altes Logo wird nach dem Speichern aus dem Speicher gelöscht. Beim Hochladen wird das neue Logo schon vor dem Speichern in den Speicher geschrieben.
- Grenzen: nur Händler (oder Team zum Ausprobieren). Ohne Freigabe zeigt die Seite "Ein Händlerprofil bekommst du, sobald …" ohne Link weiter.
- **Portal aktiv und verbunden:** Die Seite ist nur lesend (Titel "Mein Händlerbereich", Liste der freigegebenen Messen mit Name/Privat-Hinweis, Knöpfe "Zum Konto auf tracacon.de", "Tische buchen", "Mein Profil in der App"). Name, Logo, Link, Sortiment und Rechnungsdaten kommen aus Odoo; `saveDealerProfile` verweigert das Speichern (`generic`).
- Quelle: `src/app/[locale]/haendler/profil/page.tsx`, `src/components/dealer-shop-form.tsx`, `src/lib/actions/dealer-profile.ts:253-307`, SQL `20261214120000_haendler_shop.sql`, `20261216120000_haendler_stand_infos.sql`, `20261220090000_haendler_rechnungsangaben.sql`, `20261220120000_haendlerportal.sql:444-470`.

### 2.3 Händler-Shop / Angebote in der App
Die App hat **keinen eigenen Shop-Bereich**. Der "Shop" besteht aus drei getrennten Dingen:
1. dem Reiter "Shop" (Schaufenster, siehe 2.1, enthält keine Ware),
2. den **Inseraten** des Händlers (Reiter "Inserate", gleicher Marktplatz wie für alle, siehe Abschnitt 8),
3. "**Das bringe ich mit**" je Messe (siehe 2.4).
Der Knopf "Meine Inserate" im Reiter "Shop" führt auf `/profil?tab=inserate` (`shopHref`). Besucher gelangen mit "Inserate ansehen", mit "Zum Shop in der App (N Inserate)" in der Händlerleiste im Hallenplan und im 3D-Rundgang ("sein Angebot ansehen") ebenfalls dorthin (`src/components/event-floor-plan.tsx:298-301`, `public/rundgang-das-k/staende.v1.js:81-90`).
`docs/HAENDLERKONZEPT.md`: "Der Shop in der App ('Meine Inserate') … wird später ein eigener, separat verkaufbarer Zusatz (noch kein Bezahlsystem)." Heute gibt es dafür keinen Code.

### 2.4 "Das bringe ich mit" (je Messe)
- Pfad: Reiter "Shop" → bei jeder kommenden Messe ausklappen "Für diese Messe anpassen" (nur Händler selbst).
- Felder: Spiele, Was du anbietest, "Besonderes auf dieser Messe" (max. 300). Alles leer entfernt den Eintrag. Vorbelegung aus den Shop-Angaben.
- Sichtbar für Besucher: Reiter "Shop" ("Das bringen wir mit"), Händlerleiste im Hallenplan (Spiele/Waren der Messe haben Vorrang vor Shop-Angaben, `note`).
- Quelle: `src/components/dealer-offer-form.tsx:206-226`, `src/lib/actions/dealer-profile.ts:310-329`, SQL `dealer_event_offer_save`, `src/lib/stand-infos.ts`, `docs`: HAENDLERKONZEPT.

### 2.5 Logo
- Eigenes Logo über Formular (2.2). Daneben Logos aus Odoo (Händlerliste tracacon.de, nur Dateien `…/web/image/<id>/160x160` der eigenen Website erlaubt, `portalLogo`).
- Anzeige: Profil, Händlerleiste im Hallenplan (eigenes Logo hat Vorrang), Hallenplan-Schilder, 3D-Rundgang (über `/api/rundgang/standbild`).
- Quelle: `src/lib/dealer-challenge.ts:348-351`, `src/lib/event-floor-dealers.ts`, `src/lib/tour-stands.ts`.

### 2.6 Händlerliste auf der Terminseite (aus Odoo)
- Pfad: `/termine/<id>#haendler` ("Diese Händler sind dabei"): Karten mit Logo, Spiele, Waren, externem Link; Filter nach Spiel; freie Händlertische mit Link "Händlertisch buchen" zu Odoo.
- Datenquelle: Odoo (Händlerprofile mit Zustimmung "Ja, ihr dürft mich auf der Eventseite zeigen"), nicht die App-Profile. Es gibt keinen Link von dieser Liste ins App-Profil.
- Quelle: `src/app/[locale]/termine/[id]/page.tsx:220-256`, `src/components/event-dealers.tsx`, `src/lib/event-details.ts`.

---

## 3. Stand, Tisch, Hallenplan, Standnummern

- Gilt nur für die Messe mit Hallenplan (New Year Cardshow, DAS K). Andere Termine: kein Plan, keine Standnummer, keine Challenge, kein Rundgang.
- **Standnummern**: fortlaufend 1 bis 45 sichtbar; die interne Nummer (Planschlüssel, `FLOOR_DEALERS[].nr`) ist davon verschieden; Umrechnung `standLabel()`. Links (`?stand=`) enthalten immer die interne Nummer. Tabelle in `docs/STANDNUMMERN.md`, Daten in `src/lib/event-floor-plan.ts` (fest im Code). Zwei Tische für Stand 12 (TRACACON), 13 und 28; ein Tisch frei.
- **Zuordnung Konto zu Stand**: (a) über die Odoo-Kontakt-ID der Tischbuchung (`FLOOR_DEALERS[].odoo`), (b) über die in der Händler-Challenge freigegebene Standnummer. Ohne eines von beiden zeigt das Händlerprofil keinen Stand (`dealerStand`, `src/components/dealer-profile.tsx:15-20`).
- **Hallenplan** `/termine/<id>#hallenplan`: interaktiver Plan, Händlerleiste, Stand antippen, Tische leuchten, Kasten mit Logo, Name, Spielen, Waren, "Das bringe ich mit", Ort/Adresse, Link, Knopf "Zum Shop in der App (N Inserate)" und "3D" (Rundgang). Aus dem Händlerprofil: "Mein Stand im Hallenplan" (`?stand=<intern>#hallenplan`).
- **Angaben je Stand**: Händlerkonto der App hat Vorrang (sichere Zuordnung: genau ein Konto), sonst Händlerprofil tracacon.de. Privatnamen bleiben gekürzt. Ohne Angaben fehlt der Eintrag.
- Das JPG der Homepage und gedruckte Pläne sind Momentaufnahmen; Plan neu erzeugen: `node --experimental-strip-types scripts/hallenplan/planbild.mjs`.
- Quelle: `src/components/event-floor-plan.tsx`, `src/lib/stand-infos.ts`, `src/lib/event-floor-dealers.ts`, `docs/STANDNUMMERN.md`, `public/hallenplan`.

---

## 4. Eventanmeldung / Tisch buchen

- Tischbuchung selbst läuft **nicht in der App**, sondern auf `https://www.tracacon.de/aussteller` (Odoo-Shop, konstante `websiteTables`, `src/lib/dealer-portal.ts:58-59`). In der App: Knöpfe "Tisch buchen" (Hub `/haendler`, Profil-Reiter "Weitere Messen buchen", Terminseite "Händlertisch buchen"), jeweils nur wenn `tables.on_sale && tables.free > 0`.
- App-Seite der Anmeldung: Antrag (1.3), Freigabe (1.4), Einladung (1.5), Portal (1.6).
- Zusammenhang Tischbuchung und Konto: E-Mail der Buchung (`dealer_bookings`, Abgleich vom Team angestoßen unter Team → Termine) dient als Hinweis; wirksam nur über Freigabe.
- Rechnung: Rechnungsangaben im Händlerprofil (2.2) sind laut SQL-Kommentar "für deine Rechnung zur Tischbuchung"; bei Portal-Verbindung stehen sie nur in Odoo. Rückschreiben nach Odoo gibt es nicht.
- Quelle: `src/app/[locale]/haendler/page.tsx:107-127`, `src/components/dealer-profile.tsx:246-268`, `docs/HAENDLERKONZEPT.md`.

---

## 5. Mitbringen (Karten zu einer Messe)

Gilt für alle Mitglieder, nicht nur Händler.
- Pfad A: Terminseite `/termine/<id>#mitbringen` ("Das bringt die Community mit") → "+ Karte mitbringen" (angemeldet) bzw. "Anmelden und Karte mitbringen" → `/termine/<id>/mitbringen` (eigene Karten/Inserate suchen, "Neue Karte zum Tausch einstellen", pro Karte "Angebot und Termin prüfen" → Karte bearbeiten mit vorgewähltem Termin).
- Pfad B: im Inserat-Formular, Abschnitt "Zum Event mitbringen": Kästchen je Termin (nur wenn Inserat nicht "nur Sammlung"), höchstens 10 Termine (`bringSelection`).
- Wirkung: Das Inserat erscheint auf der Terminseite im Abschnitt Mitbringen (als Karte) und im Inserat unter "Kommt mit zu". Erst beim Speichern öffentlich.
- Anmeldung als Gast: Cookie `tc_mitbringen` (30 Minuten) merkt den Termin über Anmeldung/Registrierung/Rollenwahl hinweg.
- Zusätzlich im Inserat: "Übergabe: Auf einer Tracacon" (Kästchen `handover_event`, Standard an).
- Quelle: `src/app/[locale]/termine/[id]/mitbringen/page.tsx`, `src/lib/bring.ts`, `src/lib/bring-login.ts`, `src/lib/actions/bring.ts`, `src/components/listing-form.tsx:501-515`, `src/lib/actions/listings.ts:272-285`.

---

## 6. Händler-Challenge

- Zweck: Besucher sammeln an jedem teilnehmenden Stand per QR ein Abzeichen; der Händler erscheint mit rundem Charakterbild im Hallenplan. Nur Messe mit Hallenplan.
- Händler-Anmeldung `/termine/<id>/haendler-challenge` (Einstieg: Terminseite → Karte "Händler-Challenge" → "Als Händler mitmachen"; Händlerprofil → "Bei der Challenge mitmachen"/"Challenge-Anmeldung"; nach Einladung).
  - Felder: Stand (fest vorgegeben bei Buchung, sonst Auswahl aus allen 45), Name am Stand (max. 40), Charakterbild (Foto, rund zugeschnitten; zusätzlich wird das ganze Bild als Vorlage hochgeladen), Einverständnis (Pflicht, Bildrechte, öffentlich, Vorlage für Legetrick-Figur).
  - Status: wartet / freigegeben / nicht freigegeben; "Teilnahme zurückziehen" löscht Eintrag und beide Bilder.
  - Bedingungen: freigegebener Händler dieser Messe oder Team; Messe nicht beendet; Stand nicht schon an anderen freigegebenen Händler vergeben (`stand_taken`).
- Team: `/team/haendler-challenge` (freigeben/ablehnen, Vorlage herunterladen); bei Freigabe entsteht automatisch eine Messe-Station mit QR-Code (`/team/stationen`).
- Besucher: Karte "Händler-Challenge: X von Y" auf Terminseite und nach Scan (`/stationen/<code>`); Abzeichen "Händler-Challenge" im Profil bei Vollständigkeit; zählt zusätzlich fürs Gewinnspiel (Messepass), laut Text nicht in der 3D-Probe.
- Quelle: `src/app/[locale]/termine/[id]/haendler-challenge/*`, `src/lib/actions/dealer-challenge.ts`, `src/components/dealer-challenge-card.tsx`, `src/app/[locale]/team/haendler-challenge/page.tsx`, SQL `20261213090000_haendler_challenge.sql`, `20261213120000_haendlerkonten.sql:225-276`.

---

## 7. Etiketten, Verkauf, Verkaufsliste (Schalter `STAND_WERKZEUGE_FUER_ALLE`)

Sichtbar/nutzbar nur für Team/Admin (nach echter Rolle, also auch in der Händler-Ansicht) oder wenn der Schalter an ist. Für Händler zeigt der Reiter "Shop" sonst: "Bald verfügbar: Etiketten mit QR-Code drucken und Verkäufe am Stand scannen."
Direktaufruf der drei Seiten ohne Berechtigung: stille Weiterleitung auf `/profil`.

### 7.1 Etiketten drucken `/haendler/etiketten`
- Pfad: Profil → Reiter "Shop" → Kasten "Verkäufe am Stand erfassen" → "Etiketten drucken".
- Schritte: eigene Inserate (nur Status aktiv/reserviert) suchen und auswählen ("Alle", "Nur die ohne Etikett"), Format wählen (A4-Bogen 70×36 mm/24 Stück, 48,5×25,4 mm/40 Stück; Rolle 57×32, 62×29, 50×30, 40×30 mm; eigenes Maß 25-110 × 15-110 mm), Preis/Titel aufdrucken ja/nein, "ein Etikett je Stück", "Beginnen bei Etikett Nr." für angebrochene Bögen, "Vorschau erstellen", "Drucken oder als PDF speichern".
- Grenzen: höchstens 1000 Etiketten je Druck; je Inserat genau ein QR-Code (Code `/e/<12 Zeichen>`), bei mehreren Stück dieselbe Nummer auf allen Etiketten; Preis steht als Momentaufnahme auf dem Papier.
- Quelle: `src/app/[locale]/haendler/etiketten/page.tsx`, `src/components/labels/label-sheet.tsx`, `src/lib/labels-shared.ts`, `src/lib/actions/labels.ts:20-33`, SQL `my_label_items`, `make_labels`.

### 7.2 Verkauf scannen `/haendler/verkauf` und `/e/<code>`
- Schritte: Kamera hält auf QR → App öffnet `/e/<code>`: eigenes Inserat → Abbuchen ("Verkauft"/"Getauscht", Stückzahl, Betrag freiwillig; leer = Etikettenpreis bei Verkauf, kein Betrag bei Tausch). Fremdes Etikett (auch Besucher, auch ohne Anmeldung) → Weiterleitung zum Inserat im Marktplatz (`src/app/[locale]/e/[code]/page.tsx:26`).
- Wirkung: Menge sinkt; bei 0 Stück wird das Inserat "erledigt" und verschwindet aus dem Marktplatz/Shop. "Rückgängig" in der Bestätigung oder in der Verkaufsliste. Zuordnung zu einer laufenden Messe automatisch (12 Stunden vor bis 12 Stunden nach der Messe).
- Quelle: `src/components/labels/label-camera.tsx`, `sale-form.tsx`, SQL `label_sell`, `label_lookup`, `sale_undo`.

### 7.3 Verkaufsliste `/haendler/verkaeufe`
- Inhalt: abgebuchte Verkäufe je Messe bzw. Tag mit Summe, Zeilen mit Betrag nachträglich änderbar, Rückgängig. Nur für den Händler. Hinweis: "keine Kasse, ersetzt keine Buchführung, keine Steuerberatung". Bis 2000 Einträge.
- Quelle: `src/app/[locale]/haendler/verkaeufe/page.tsx`, `src/components/labels/sale-row.tsx`.

---

## 8. Inserate und Marktplatz als Händler

Es gibt **keine Händlersonderrechte** im Marktplatz. Händler inserieren wie alle Mitglieder.

- **Marktplatz** `/marktplatz` (Menü "Marktplatz" in der unteren Leiste): Suche, Schnellfilter Spiel, Angebotsart (Verkauf/Tausch/Verschenken) und "bis 10/50/100 €", Mehr Filter (Art, Preis ab/bis, Sortierung), Seitenaufteilung (24), Suchauftrag anlegen, Kartenraster. Kein Händlerfilter, kein Händlerkennzeichen in der Karte (`ListingCard`, `src/components/listing-card.tsx`). Quelle: `src/app/[locale]/marktplatz/page.tsx`.
- **Inserat ansehen** `/marktplatz/<id>`: Fotos, Preis, Details (Zustand, Sprache, Variante, Grading, Karte, Bulk-Angaben, Übergabe, "Kommt mit zu"), Cardmarket-Preise (Pokémon), Verkäufer-Kasten (Avatar, @Name, "dabei seit", bei Team/Admin das Rollenschild), "Nachricht schreiben", Tauschinteresse, Melden. Eigentümer: Schnell-Markieren (Angebot und Preis), Bearbeiten, Status ändern (Sammlung, Aktiv, Reserviert, Erledigt), Löschen mit Grund. Quelle: `src/app/[locale]/marktplatz/[id]/page.tsx`, `listing-actions.tsx`.
- **Inserat erstellen** `/marktplatz/neu` ("+"-Menü → "Inserat"; Scanner-Auswahl "Scannen / Binderseite / von Hand"; direkt Hand mit `?hand=1`). Felder siehe `src/components/listing-form.tsx`: Fotos (bis 6, freiwillig), Titel, Beschreibung, Spiel, Art (Einzelkarte, Slab, Sealed, Lot, Bulk, Zubehör, Sonstiges), Angebot (Verkauf, Tausch, Verkauf oder Tausch, Verschenken, "nur in die Sammlung"), Preis, VB, Menge (1 bis 999), Zustand, Sprache, Variante, Grading, Set-Kürzel/Kartennummer (Kartensuche), Bulk-Set/Anzahl/Holo, Binder, Fach, Eigener Kartenwert (privat), Ort, Übergabe (Auf einer Tracacon / Abholung / Versand), Zum Event mitbringen.
- **Grenzen (Datenbank)**: Profil muss fertig sein; höchstens **30 neue öffentliche Inserate in 24 Stunden**, höchstens 500 Sammlungseinträge in 24 Stunden (Trigger, SQL `20261124160000_phase2_marktplatz.sql:134`, `20261127200000_sammlung.sql:38-51`). Fehlermeldung bei Überschreitung: "Zu viele Versuche. Bitte warte kurz …" (`Errors.rate_limited`).
- **Meine Inserate** `/meine-inserate` (Profilmenü): alle eigenen Einträge (aktiv, reserviert, erledigt, entfernt **und Sammlung**), Titel, Spiel, Datum, Preis, Status-Schild, Entfernungsgrund; Knopf "Neues Inserat". Ohne Suche, Filter, Mengenanzeige, Bearbeiten-Knopf. Quelle: `src/app/[locale]/meine-inserate/page.tsx:40-89`, SQL `my_listings`.
- **Inserate im Händlerprofil**: Reiter "Inserate" (`/u/<name>?tab=inserate` bzw. `/profil?tab=inserate`), Filter Alle/Tausch/Verkauf/Verschenken, 3er-Raster. Zeigt aktive und reservierte Inserate (`profile_listings`).
- **Zusammenhang mit Etiketten**: Etiketten und Abbuchen beziehen sich ausschließlich auf aktive/reservierte Inserate.
- **Suchaufträge**: Beim Einstellen eines Inserats werden Mitglieder mit passendem Suchauftrag benachrichtigt (`pushSearchMatches`, `src/lib/actions/listings.ts`), auch bei Händlern.
- Quelle zusätzlich: `src/lib/actions/listings.ts`, `src/lib/marketplace.ts`, `src/app/[locale]/marktplatz/[id]/bearbeiten/page.tsx`, `src/app/[locale]/marktplatz/neu/page.tsx`.

---

## 9. Kasse

- Für Händler gibt es **keine Kasse**. "Tageskasse" ist eine reine Teamfunktion für den Ticketverkauf am Eingang (`/team/einlass`, Reiter "Tageskasse"; `docs/KASSE.md`, `docs/EINLASS.md`). Sie vergibt Wartenummern, bucht Eintrittsgruppen, hat Probe/Echt-Modus, Stornos, Abschluss, Blockaufruf; Echtaufzeichnung nur nach Preisfreigabe durch einen Admin; "keine Kasse im steuerlichen Sinn".
- Für den Händler ersatzweise: Verkaufsliste (7.3), ausdrücklich "keine Kasse".
- Hallenplan zeigt eine Markierung "Tageskasse" (FLOOR_MARKERS) für Besucher.
- Quelle: `docs/KASSE.md`, `docs/EINLASS.md`, `src/components/kasse/*`, `src/lib/actions/kasse.ts`, `src/lib/event-floor-plan.ts` (FLOOR_MARKERS).

---

## 10. Rundgang-Figur des Händlers (3D-Rundgang, DAS K)

- Pfad: Terminseite/Hallenplan → "Messe in 3D erkunden" (nur wenn `RUNDGANG_TEST=1`) → `/termine/<id>/rundgang`.
- Angemeldete, für das Event freigegebene und eindeutig zugeordnete Händler übernehmen ihre **eine Figur** am eigenen Stand. Nur der Rundgang-Server (`workers/rundgang-room.js`, Durable Object `RUNDGANG_RAUM`) erlaubt ihnen die grauen Händlerflächen. Verlässt der Händler den Raum, steht dieselbe gespeicherte Figur am Stand (offline nicht ansprechbar).
- "Meine Figur": fertige PNG/WebP/JPEG-Figur wählen oder (mit `RUNDGANG_FOTO_TEST=1`, Workers AI/Gemini, Kontingent) ein Foto in eine Illustration umzeichnen; erst "Figur übernehmen" speichert; "Zur Standardfigur wechseln" entfernt das Bild. Die Position wird bis eine Stunde im selben Tab erhalten; "Zurück in den 3D-Rundgang" vom Shop-/Profil aus.
- Händlerstände zeigen Logo, Name, Challenge-Figur, "Shop" und Anzahl der Inserate ("Angebote"); Daten über `/api/rundgang/staende`.
- Gäste im Rundgang haben nur Zufallsnamen; Händlerfigur hängt am App-Konto.
- Quelle: `docs/RUNDGANG-HAENDLERFIGUREN.md`, `docs/RUNDGANG-TEAMTEST.md`, `src/app/api/rundgang/*`, `workers/rundgang-room.js:41-147`, `public/rundgang-das-k/staende.v1.js`, `src/lib/tour-stands.ts`. Die genaue Bedingung "eindeutig zugeordnet" für die Figur im Raum-Server ist im Worker nur teilweise gelesen: **unklar**.

---

## 11. Rolle wechseln / Ansicht wechseln (nur Team/Admin)

- Pfad: Profil-Menü (Handy: Symbol oben rechts im Profil; Desktop: Namensmenü) → "Ansicht wechseln": Team / Händler / Besucher (+ "Admin-Bereich öffnen" für Admins). Hinweisleiste oben (`ViewBanner`) mit "Als Besucher"/"Als Händler" und "Zurück zur Team-Ansicht".
- Wirkung: Cookie `ansicht`, 12 Stunden; Rolle wird in der Oberfläche auf "Mitglied" gesetzt (`real_role` bleibt). Händler-Ansicht: eigenes Profil bekommt Händler-Reiter mit **Beispiel-Messen** (nächste zwei und letzte zwei echte Termine, Beispielstand 260 bei DAS K); Shop-Angaben und "Das bringe ich mit" werden wirklich gespeichert, für andere unsichtbar. Das Hub `/haendler` leitet Team in der Händler-Ansicht immer nach `/profil`.
- Stand-Werkzeuge bleiben in beiden Ansichten sichtbar (echte Rolle zählt).
- Normale Mitglieder haben keinen Rollenwechsel; die Rollenwahl (1.1) ist keine Umschaltung.
- Quelle: `src/lib/actions/view-mode.ts`, `src/components/view-banner.tsx`, `src/components/user-menu.tsx:139-150`, `src/lib/user-menu-data.ts`, `src/lib/dealer-demo.ts`, `src/lib/auth.ts:55-72`.

---

## 12. Scanner

- Pfade: untere Leiste "Scannen" (`/scannen`, Einstieg "Kartenpreis prüfen"), "+"-Menü: "Karten einscannen", "Binderseite scannen"; Inserat-Formular: Auswahl "Scannen / von Hand". Preis-Check `/scannen?modus=preis`.
- Für alle angemeldeten Mitglieder (auch Händler). Scan-Guthaben: 50 zum Start, 30 je Monat, 100 je Event-Check-in, 1 je 5 bestätigte Karten; Team/Admin ohne Guthaben; Notbremse 2000 Scans (`claim_card_scan`). Es gibt **keine Händlerausnahme**.
- Erkennung: Pokémon (de/en/ja), One Piece; Preise nur Pokémon (Cardmarket über TCGdex); One Piece und Japanisch: Cardmarket-Suchlink. Preis-Check speichert nichts; Scan-Modus legt Karten in die **Sammlung** (nicht ins Inserat).
- Etiketten-Scanner für Verkauf ist ein getrennter QR-Leser (`/haendler/verkauf`).
- Quelle: `docs/SCANNER.md`, `src/lib/auth.ts:116-123`, `src/components/scan/*`, `src/components/card-scanner.tsx`, SQL `20261211120000_scan_guthaben.sql`.

---

## 13. Nachrichten

- Pfad: Symbol oben rechts (Nachrichten) bzw. `/nachrichten`; Unterhaltung `/nachrichten/<id>`.
- Beginn: Im Inserat "Nachricht schreiben" (Unterhaltung hängt am Inserat) oder im Profil "Nachricht" (Direktnachricht). Händlerprofil hat die gleichen Folgen/Nachricht-Knöpfe wie jedes Profil.
- Grenzen: 20 neue Unterhaltungen/Stunde (Käufer), 20 Nachrichten/Minute und 500/Tag; blockieren, melden, ausblenden; Team kann gemeldete Unterhaltungen sehen (`/moderation`).
- Mitteilungen: Push (VAPID) wenn eingerichtet; E-Mail-Benachrichtigung bei neuen Nachrichten fehlt (`docs/UEBERGABE.md`, Abschnitt 7).
- Händlerspezifisch: nichts (kein Stand-/Messe-Bezug, keine Händler-Anfragefunktion, keine Teamnachricht an Händler in der App; Sammel-Ansprache des Teams läuft per Vorlage außerhalb, `bulk-outreach.tsx`).
- Quelle: `src/lib/actions/chat.ts`, `src/app/[locale]/nachrichten/*`, SQL `20261124180000_phase3_chat.sql:145-196`.

---

## 14. Weitere händlerrelevante Funktionen (der Vollständigkeit halber)

- **Messepass / Gewinnspiel**: Händler sind Mitglieder wie andere; kein händlerspezifischer Code gefunden (Händlerplan-Link im Flyer `flyer-pass.tsx:115`).
- **Check-in**: kein händlerspezifischer Weg im Code gefunden: **unklar**, ob Händler am Eingang normal einchecken oder anders eingelassen werden (`docs/EINLASS.md` spricht nur von Tickets/Direktverkauf).
- **Sammlung/Binder/Sammlungswert** (Antigravity, #232-#255): Händlerbestand kann in der Sammlung liegen; öffentlicher Sammlungswert nur aus sichtbaren Bindern.
- **Datenschutz/Sichtbarkeit**: Profilsichtbarkeit "nur Follower" verbirgt Händlerangaben vor Fremden (`can_view_profile` in `event_stand_shops`, `event_stand_infos`, `profile_dealer_overview`).
- **Onboarding**: Spitzname, Alter, Nutzungsbedingungen; erst danach Händlerfunktionen (`requireProfile`, SQL prüft `nickname is not null`).
- **E-Mail-Texte, Rechtstexte**: Impressum/Datenschutz/Regeln sind laut Übergabe Platzhalter.

---

## 15. Tests und Dokumentation, die dazugehören

- Datenbanktests: `tests/db/haendlerkonten.test.ts`, `haendlerprofil.test.ts`, `haendler-etiketten.test.ts`, `haendler-challenge.test.ts`, `haendler-stand-infos.test.ts`, `haendler-rechnungsangaben.test.ts`, `rundgang-staende.test.ts`.
- Unit: `tests/unit/dealer-portal*.test.ts`, `dealer-outreach.test.ts`, `dealer-login.test.ts`, `view-mode.test.ts`, `tour-stands.test.ts`.
- Browser: `tests/e2e/labels_flow.py`, `dealer_outreach_flow.py`, `kasse*_flow.py`, `admin_view_flow.py`.
- Docs: `docs/HAENDLERKONZEPT.md`, `docs/STANDNUMMERN.md`, `docs/KASSE.md`, `docs/EINLASS.md`, `docs/RUNDGANG-HAENDLERFIGUREN.md`, `docs/APP-UX.md` (Prüfraster Zeile "Händler"), `docs/ZUSAMMENARBEIT.md` (Zuständigkeiten).

## 16. Ergänzung: Arbeit des Zweigs/Autors "antigravity"

Es gibt keinen Remote-Zweig `antigravity/*` mehr (nur `origin/main`), aber 20 gemergte Pull Requests aus Zweigen `antigravity/…` (#229 bis #275, Autor im Git: "Tracacon"). Inhalte: Rundgang (mobile Bedienung, 2D-3D-Übergang, Foto-Figur-Korrektur, Spielgefühl, Mausblick), Sammlungswert (Pakete A-C: Preisbasis Cardmarket, Datenmodell, Härtung, Oberfläche, Doku), Binder-Kartenmenü und Seitenrücksprung, "Karte bearbeiten" (Cardmarket-Link, Trefferauswahl, eigener Wert, Zuordnung bei Mengen-/Preisänderung behalten, #248/#250/#272), CardCodeFields-Schutz (#260/#270). In Quellcode und Doku gibt es keine Textstellen "antigravity" oder offene Issue-Hinweise (grep leer); Issue-Nummern stehen nur in Commit-Texten (#231, #248, #249, #250, #260). Direkter Händlerbezug: "Karte bearbeiten" ist der Bearbeitungsweg für Händler-Inserate (Menge, Preis, Variante, privater "Eigener Kartenwert").
