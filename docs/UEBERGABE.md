# Übergabe: Weiterarbeiten an der Tracacon App

Diese Datei ist für jede KI oder Person, die an der Tracacon App weiterarbeitet. An der App arbeiten Claude und ChatGPT
gemeinsam: Spielregeln in [`docs/ZUSAMMENARBEIT.md`](ZUSAMMENARBEIT.md). Zuerst lesen, dann
[`README.md`](../README.md) (Funktionen, Einrichtung) und für den Kartenscanner [`docs/SCANNER.md`](SCANNER.md).

Stand: 12. Dezember 2026.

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

**GitHub-Secrets** (für die Abläufe unter `.github/workflows/`): `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
`SUPABASE_URL`, `SUPABASE_SECRET_KEY`.

**Server-Variablen bei Cloudflare** (Dashboard → Workers → tracacon-app → Settings → Variables), je nach Funktion:
`SUPABASE_SECRET_KEY`, `OPERATOR_*` (Impressum), `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (Mitteilungen), `ODOO_API_KEY`,
`ODOO_LOGIN`, `ODOO_DB`, `INSTAGRAM_TOKEN`, `INSTAGRAM_AUTHOR`, optional `PSA_API_TOKEN` (Karte zum QR-Code eines PSA-Slabs) und `COMPSNIPER_API_KEY` (letzte Verkäufe zu Slabs), siehe `docs/SCANNER.md`, `TURNSTILE_SITE_KEY` (Schutz vor Bots, siehe `docs/BOTSCHUTZ.md`), `CARD_SCAN_MODEL`, `SCANNER_FUER_ALLE` (Notschalter: `0` = Scanner nur für Team und Admins; ohne Eintrag oder `1` = für alle Mitglieder mit Scan-Guthaben).
Öffentliche Werte (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) stehen in `.env.production`.

## 3. Technik in Kürze

- **Next.js 16** (App Router, Server-Aktionen) über **OpenNext auf Cloudflare Workers**. Achtung: Diese Next-Version
  weicht vom Trainingswissen ab. Vor dem Programmieren die Anleitung in `node_modules/next/dist/docs/` lesen
  (siehe `AGENTS.md`).
- **Supabase** mit Row Level Security: Die Datenbank prüft jede Anfrage selbst. Rollen und Altersbestätigung nur über
  geprüfte Funktionen.
- **next-intl:** Alle Texte stehen in `messages/de.json` und `messages/en.json`. **Beide Dateien müssen dieselben
  Schlüssel haben** (ein Test prüft das). Adressen immer mit Sprachkürzel: `/de/…`, `/en/…`.
- **Tailwind CSS 4**, Kritzel-Design wie tracacon.de. Tag- und Nachtmodus. Handy zuerst, Bedienung wie Instagram: unten Feed, Preis-Check (Scanner), „+“, Marktplatz, Profil; oben Suchen (Lupe), Herz (Aktivität) und Nachrichten.
- **Node 22** mit TypeScript direkt ausführbar (Skripte unter `scripts/` importieren `.ts`-Dateien).

Ordner: siehe `README.md`, Abschnitt „Ordner“. Datenbankschema: `supabase/migrations/` (der Reihe nach, Zeitstempel im Namen).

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

**Fehlt etwas in der Datenbank?** `supabase/pruefen/fehlende-teile.sql` im SQL Editor ausführen (liest nur). Die Tabelle
zeigt je SQL-Datei, was fehlt. Diese Dateien dann in der Reihenfolge ihrer Nummer ausführen. Nach neuen Migrationen
die Abfrage neu erzeugen (Skript im Pull Request #113). Am 10.12.2026 fehlte so `…_suchauftrag.sql`.

## 7. Bekannte offene Punkte

- **Kartenscanner:** siehe `docs/SCANNER.md`, Abschnitt „Nächste Schritte“.
- E-Mail-Benachrichtigung bei neuen Chat-Nachrichten fehlt (E-Mail-Dienst noch nicht gewählt).
- Impressum, Datenschutz und Community-Regeln sind Platzhalter.
- Botschutz bei Anmeldung und Registrierung ist eingebaut, muss aber eingeschaltet werden: `docs/BOTSCHUTZ.md`.
- Vor dem Start: automatischer
  Paket-Scan (Dependabot, `npm audit`). Ein erster Entwurf liegt im Zweig `sicherheit` (geschlossener Pull Request #54).
- `package.json` → `overrides`: `cookie@0.7.2` für `@opennextjs/aws` nicht entfernen (sonst Absturz, siehe README).
- Android: Nichts darf seitlich über den Bildschirm ragen. `overflow-x: clip` auf `html`/`body` verhindert, dass
  Android-Chrome die Seite verbreitert und die untere Leiste aus dem Bild rutscht. Die Kopfzeile muss auch bei
  360 Punkten Breite passen.
