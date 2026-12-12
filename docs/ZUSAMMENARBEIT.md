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
| Kartenscanner, Kartenkatalog (`src/lib/card-*`, `scripts/katalog`, `scripts/scanner-messung`, `src/components/scan`) | Claude | – | frei für Absprache |
| Japanische Pokémon-Karten aus pokemon-card.com | ChatGPT | #93 (Entwurf) | von Claude geprüft, Punkte offen |
| Japanische One-Piece-Karten aus Bandais Katalog | ChatGPT | #91 (Entwurf) | offen |
| DAS-K-Rundgang in der App | ChatGPT | dieser PR | Gemeinsamer Besucherraum und bestehender 3D-Einstieg |
| Händlerstände im DAS-K-Rundgang (`public/rundgang-das-k/staende.v1.js`, kleine Anschlüsse in Grundriss, Bühne, Rundgang, Spiel; `src/lib/tour-stands*`, `/api/rundgang/staende`, `/api/rundgang/standbild`) | Claude | dieser PR | Auftrag von Daniel; Tische und Probe-Challenge unverändert |
| Gemeinsame Anmeldung, Google und Begrüßung | ChatGPT | dieser PR | E-Mail unverändert; App und Homepage nutzen denselben Einstieg |
| Beiträge des Kontos „tracacon.de“ (`beitraege/`, `scripts/beitrag`) | Claude | – | eingerichtet |
| QR-Etiketten für Händler, Verkauf scannen, Verkaufsliste (`src/components/labels`, `src/lib/labels*`, `/haendler/etiketten`, `/haendler/verkauf`, `/haendler/verkaeufe`, `/e/<code>`) | Claude | dieser PR | Schritt 1 zur Übernahme; Schritt 2 (Einkaufspreis, Export) folgt |
| Vollständiger Kartenkatalog (japanische Pokémon offiziell, One Piece englisch offiziell, englische Lücken) | Claude | #103 | zur Übernahme |

Ältere Pull Requests (Stand 8. Dezember): #45 (Foto-Zuschnitt) und #56 (Zurück wie Instagram, Gesten) übernommen.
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
