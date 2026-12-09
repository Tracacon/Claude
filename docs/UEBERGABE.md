# Übergabe: Weiterarbeiten an der Tracacon App

Diese Datei ist für jede KI oder Person, die an der Tracacon App weiterarbeitet. An der App arbeiten Claude und ChatGPT
gemeinsam: Spielregeln in [`docs/ZUSAMMENARBEIT.md`](ZUSAMMENARBEIT.md). Zuerst lesen, dann
[`README.md`](../README.md) (Funktionen, Einrichtung) und für den Kartenscanner [`docs/SCANNER.md`](SCANNER.md).

Stand: 8. Dezember 2026.

## 1. Für wen gebaut wird

- **Auftraggeber:** Daniel Reimold, Betreiber von Tracacon (Trade Card Conventions, Stuttgart).
  Er hat **keine technischen Vorkenntnisse** und diktiert oft per Spracherkennung.
- **Name:** immer „Tracacon“, die App heißt „Tracacon App“ (nie „TRACACON“). Die Spracherkennung macht daraus
  oft „Drakakon“, „Trakakon“ o. Ä. Gemeint ist immer Tracacon.
- **Motto:** „Trading · Dealing · Connecting“.

### Arbeitsweise, die er erwartet

- **Antworten auf Deutsch, in einfachen Worten**, deutsche Begriffe statt englischer Fachbegriffe.
- **Erst gründlich durchdenken, dann bauen.** Keine halbfertigen Zwischenstände, die er testen soll. Er will kein
  Tester sein. Änderungen am Scanner erst übergeben, wenn eine **Messung mit echten Fotos** zeigt, dass es besser ist.
- **Sorgfältig und sparsam:** wenig Rückfragen, keine langen Zwischenberichte.
- **Alles, was er selbst tun muss, fertig vorbereiten:** z. B. SQL für den Supabase SQL Editor immer mit
  **direkt anklickbarem Link zur Datei** bei GitHub plus Klick-Anleitung.
- **Er übernimmt Änderungen selbst** (Pull Request auf GitHub „mergen“). Nichts direkt auf `main` schieben.

## 2. Zugänge (nur Namen, keine Werte)

| Was | Wo | Hinweis |
| --- | --- | --- |
| Quellcode | GitHub `Tracacon/claude` (Hauptzweig `main`) | Neue KI braucht Lese- und Schreibrecht |
| App-Server | Cloudflare Workers, Worker `tracacon-app` (Staging: `tracacon-app-staging`) | Cloudflare **Workers Builds** baut `main` automatisch |
| Datenbank, Anmeldung, Fotos | Supabase (Postgres, Auth, Storage) | SQL-Änderungen führt Daniel im SQL Editor aus |
| Termine | Odoo (`tracacon.odoo.com`) | `ODOO_*` |
| Instagram-Beiträge | Instagram Graph API | `INSTAGRAM_*` |
| Kartenerkennung | Cloudflare Workers AI (Binding `AI`), Vectorize-Index `tracacon-karten` (Binding `KARTEN`) | siehe `docs/SCANNER.md` |

**GitHub-Zugänge:** Die Umgebung `app-produktion` ist in GitHub auf den Zweig `main` zu begrenzen. Dort liegen
`APP_PROD_SUPABASE_SECRET_KEY` für Beiträge und `APP_PROD_CLOUDFLARE_API_TOKEN` für den Kartenkatalog.
`SUPABASE_URL` und `CLOUDFLARE_ACCOUNT_ID` sind Projektkennungen. Nach der Umstellung die alten Repository-Secrets
`SUPABASE_SECRET_KEY` und `CLOUDFLARE_API_TOKEN` in GitHub entfernen. Sonst könnten ältere Arbeitszweige sie weiter
verwenden. Der gleichnamige Worker-Schlüssel in Cloudflare bleibt bestehen. Siehe auch das getrennte Messkonto
in [SCANNER.md](SCANNER.md).

**Server-Variablen bei Cloudflare** (Dashboard → Workers → tracacon-app → Settings → Variables), je nach Funktion:
`SUPABASE_SECRET_KEY`, `OPERATOR_*` (Impressum), `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (Mitteilungen), `ODOO_API_KEY`,
`ODOO_LOGIN`, `ODOO_DB`, `INSTAGRAM_TOKEN`, `INSTAGRAM_AUTHOR`, optional `CARD_SCAN_MODEL`.
Öffentliche Werte (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) stehen in `.env.production`.

## 3. Technik in Kürze

- **Next.js 16** (App Router, Server-Aktionen) über **OpenNext auf Cloudflare Workers**. Achtung: Diese Next-Version
  weicht vom Trainingswissen ab. Vor dem Programmieren die Anleitung in `node_modules/next/dist/docs/` lesen
  (siehe `AGENTS.md`).
- **Supabase** mit Row Level Security: Die Datenbank prüft jede Anfrage selbst. Rollen und Altersbestätigung nur über
  geprüfte Funktionen.
- **next-intl:** Alle Texte stehen in `messages/de.json` und `messages/en.json`. **Beide Dateien müssen dieselben
  Schlüssel haben** (ein Test prüft das). Adressen immer mit Sprachkürzel: `/de/…`, `/en/…`.
- **Tailwind CSS 4**, Kritzel-Design wie tracacon.de. Tag- und Nachtmodus. Handy zuerst: untere Leiste wie Instagram.
- **Node 22** mit TypeScript direkt ausführbar (Skripte unter `scripts/` importieren `.ts`-Dateien).

Ordner: siehe `README.md`, Abschnitt „Ordner“. Datenbankschema: `supabase/migrations/` (35 Dateien, der Reihe nach).

## 4. Prüfen, bevor etwas übergeben wird

```bash
npm ci
npm run check        # Typen, Lint (inkl. React-Regeln), alle Tests (Unit + Datenbank mit PGlite)
npm run cf:build     # Bau für Cloudflare (macht die GitHub-Prüfung auch)
```

- **Browsertests** mit nachgebildetem Supabase: `tests/e2e/README.md`. Damit lassen sich auch Handys nachstellen
  (Playwright, z. B. `devices["Pixel 7"]`, `devices["Galaxy S8"]`). Beim Neustarten den alten Server am Port beenden
  (`fuser -k 3005/tcp`), sonst läuft der alte Stand weiter.
- **Neue Datenbank-Änderung:** neue Datei in `supabase/migrations/` (Zeitstempel im Namen), Test in `tests/db/`,
  und Daniel den anklickbaren Link zur Datei geben. Erst danach darf Code sie benutzen.

## 5. Ablauf einer Änderung

1. Zweig von `main` anlegen, ändern, `npm run check`.
2. Commit, Push, **Pull Request** auf GitHub mit Beschreibung auf Deutsch (Warum, Was ändert sich, Geprüft).
3. **Bekannt:** Die Prüfung „Workers Builds: tracacon-app“ ist auf **allen Zweigen außer `main` rot**. Das liegt
   nicht am Pull Request. Einmal im Pull Request kurz darauf hinweisen. Maßgeblich ist die GitHub-Prüfung „pruefen“.
4. Daniel übernimmt den Pull Request. Danach baut Cloudflare `main` automatisch, nach einigen Minuten ist es live.

## 6. Beiträge im Feed (Konto „tracacon.de“)

Neuigkeiten (z. B. neue Funktionen) postet das offizielle Konto **tracacon.de**, ohne Passwort über den GitHub-Ablauf
**Beitrag** (`.github/workflows/beitrag.yml`, Skript `scripts/beitrag/index.ts`). Ein Beitrag ist ein Ordner unter
`beitraege/` mit `text.md` und 1 bis 10 Bildern. Erst `auftrag=probe`, dann `auftrag=beitrag`. Das Skript postet nur
unter diesem einen Konto und nie denselben Text zweimal. Daniel vorher Text und Bild zeigen.

## 7. Sicherheitsumstellung

1. Im Supabase SQL Editor die [Vorbereitung](../supabase/migrations/20261209120000_sicherheitsgrenzen.sql)
   ausführen und die GitHub-Umgebungen einrichten. Für den Scanner muss das Worker-Geheimnis
   `SUPABASE_SECRET_KEY` vorhanden sein. In Supabase Auth die Bestätigungen für E-Mail und Telefon prüfen.
   Beide müssen für die verschleierte Antwort der öffentlichen Registrierung aktiv sein, auch wenn Telefon als
   Anmeldeart deaktiviert bleibt.
2. Nach Claudes Prüfung den Pull Request übernehmen. Sobald Cloudflare die neue App ausliefert, prüfen, ob
   Beitrags- und Kartenfotos über `/api/media/` erscheinen und die Scanner-Kontingentbuchung läuft.
3. [Aktivierung](../supabase/rollout/sicherheitsgrenzen-aktivieren.sql) im SQL Editor ausführen.
   Erst dieser Schritt schließt die bisherigen direkten Bildadressen und die alte Kontingentbuchung.
   Danach die alten Bildadressen ohne Anmeldung prüfen. Bereits heruntergeladene Bilder lassen sich damit
   nicht zurückrufen. Noch zwischengespeicherte Antworten der alten Bildadressen separat prüfen.
4. Bei Bedarf `APP_PUBLIC_ORIGIN` im Worker auf die öffentliche App-Adresse setzen. Diese Adresse wird für
   Linkvorschauen von Inseraten verwendet.

## 8. Bekannte offene Punkte

- **Kartenscanner:** siehe `docs/SCANNER.md`, Abschnitt „Nächste Schritte“.
- E-Mail-Benachrichtigung bei neuen Chat-Nachrichten fehlt (E-Mail-Dienst noch nicht gewählt).
- Impressum, Datenschutz und Community-Regeln sind Platzhalter.
- Vor dem Start: Botschutz bei Anmeldung und Registrierung (z. B. Cloudflare Turnstile, braucht Schlüssel) und automatischer
  Paket-Scan (Dependabot, `npm audit`). Ein erster Entwurf liegt im Zweig `sicherheit` (geschlossener Pull Request #54).
- `package.json` → `overrides`: `cookie@0.7.2` für `@opennextjs/aws` nicht entfernen (sonst Absturz, siehe README).
- Android: Nichts darf seitlich über den Bildschirm ragen. `overflow-x: clip` auf `html`/`body` verhindert, dass
  Android-Chrome die Seite verbreitert und die untere Leiste aus dem Bild rutscht. Die Kopfzeile muss auch bei
  360 Punkten Breite passen.
