# Kartenscanner der Tracacon App

Eigene Kartenerkennung für Pokémon (deutsch, englisch, japanisch) und One Piece (englisch, japanisch), ohne kommerziellen Anbieter.
Allgemeines zur App und zur Arbeitsweise: [`docs/UEBERGABE.md`](UEBERGABE.md). Kartenkatalog im Detail:
[`scripts/katalog/README.md`](../scripts/katalog/README.md).

Stand: 8. Dezember 2026.

## 1. Wo der Scanner in der App ist

| Seite | Datei | Zweck |
| --- | --- | --- |
| Scan-Modus `/scannen` | `src/components/scan/scan-mode.tsx` | Für alle: Karten nacheinander scannen (Kamera-Vorschau, löst automatisch aus, sobald ein Kartenumriss im Rahmen liegt) oder eine Binder-Seite (3 × 3) fotografieren. Danach Liste zum Prüfen (`scan-review.tsx`): Karte, Variante (Normal, Reverse Holo, Holo …), Zustand, Sprache, Anzahl, dann in die Sammlung. |
| Scanner-Test `/team/scan-test` | `src/components/scan/scan-test.tsx` | Nur Team: Foto per Knopf. Zeigt Treffer, Sicherheit und Dauer je Schritt. **Speichert jedes Foto** (Speicher `scan-tests`) für Messungen. Rückmeldung „stimmt / andere Karte“ ist freiwillig. |

Beide Seiten haben zusätzlich den Knopf **„Kamera-App“**: Er öffnet die normale Kamera des Handys
(`<input type="file" capture="environment">`). Diese Fotos sind deutlich schärfer als Bilder aus der Vorschau,
erst damit ist die kleine Nummer unten links lesbar (siehe Messungen).

## 2. Ablauf einer Erkennung

**Auf dem Handy** (`src/components/scan/gray.ts`, `src/lib/scan-detect.ts`):

1. `findCard` sucht im Bild vier gerade Kanten, die zusammen eine Karte bilden: Seitenverhältnis 63 × 88 mm (±10 %),
   mindestens 35 % der Ausschnittshöhe, gleicher Hell-Dunkel-Wechsel an allen Kanten (damit nicht Nachbarkarten im
   Binder oder Kästen im Kartenbild gewählt werden). Ohne Umriss löst der Scan-Modus nicht aus.
2. `cardShot` / `cardFromFile` schneiden die Karte aus und zusätzlich den **unteren Rand** ab 78 % der Kartenhöhe
   (Set-Kürzel und Nummer) in voller Auflösung.
3. Ein kleines Graustufenbild der Karte (240 Punkte hoch) für den Feinvergleich wird mitgeschickt.

**Auf dem Server** (`scanCard` in `src/lib/actions/cards.ts`, Scanner-Test: `recognizePhoto` in
`src/lib/actions/recognize.ts`). Jeder Scan zählt für die Tagesgrenze (`claim_card_scan`).

Bildvergleich und KI-Lesung **starten gleichzeitig**:

- **Bildvergleich** (`src/lib/card-recognize.ts`): Fingerabdruck des Fotos über Workers AI
  (`@cf/google/embeddinggemma-2`, 768 Zahlen) → die 40 ähnlichsten Karten aus Vectorize `tracacon-karten` →
  **Feinvergleich** (`src/lib/card-match.ts`): Graustufenbild gegen die 40 × 56-Feinbilder der Kandidaten.
  Wertung = Fein + 0,01 × Fingerabdruck. **Sicher**, wenn Fein ≥ 0,5 und Vorsprung vor Platz 2 ≥ 0,08.
  Ist der Bildvergleich sicher, wird auf die KI nicht gewartet.
- **KI-Lesung** (`readAndMatch` in `src/lib/card-scan.ts`, Texte der Anfragen in `src/lib/card-reading.ts`):
  Modell `@cf/meta/llama-4-scout-17b-16e-instruct` (änderbar über `CARD_SCAN_MODEL`). Zwei Anfragen gleichzeitig:
  ganzes Foto (Name, Sprache) und unterer Rand (Kürzel, Nummer). Dann Suche in TCGdex (`matchReading`): über Kürzel +
  Nummer, sonst über Name + Nummer. Mit Gesamtzahl („001/078“) nur in Sets dieser Größe. Japanische Karten haben
  eigene Sets (`searchJapanese`).
- **Zusammenführen:** Findet die Lesung eine Karte, die auch der Bildvergleich vorne sieht → diese Karte, sicher.
  Liest die KI nur den Namen, aber keine Nummer → **Namensabgleich** (`src/lib/card-name-match.ts`): Bild-Kandidaten
  mit demselben Pokémon im Namen kommen nach vorn. Deutsche und japanische Namen werden über
  `src/lib/pokemon-names.ts` (alle 1025 Pokémon, de/en/ja, Quelle PokéAPI) zugeordnet. Ein sehr eindeutiger
  Bildvergleich (Fein ≥ 0,6) bleibt trotzdem vorn, weil sich die KI öfter verliest.

Die **Variante** (Normal, Reverse Holo, Holo …) bestimmt der Scanner absichtlich nicht. Die wählt man in der Liste
zum Prüfen selbst aus.

## 3. Kartenkatalog

- Aufbau: `scripts/katalog/` per GitHub-Ablauf „Kartenkatalog“ (`.github/workflows/kartenkatalog.yml`), montags und auf
  Knopfdruck. Quellen:
  - Pokémon de/en: TCGdex. Englische Karten ohne TCGdex-Bild (alte Promos) mit Ersatzbild von pokemontcg.io.
    Deutsche Karten ohne eigenes Bild findet der Bildvergleich über die englische Karte (gleiches Bild, gleiche
    Kennung); `getCardInfo` liefert trotzdem den deutschen Namen.
  - Pokémon ja: komplette offizielle Kartensuche von pokemon-card.com (`scripts/katalog/pokemon-japan-offiziell.ts`,
    rund 23.600 Karten, Ref `pokemon-ja:<Kennung>`). Nummern kommen von den Detailseiten und werden nach und nach
    nachgeladen (`.katalog/pokemon-japan.json`, `--japan-minuten`). TCGdex-ja nur für Karten, die dort fehlen.
    Die App holt Angaben zu diesen Karten direkt von der Detailseite (`fetchOfficialPokemonJapanCard`).
  - One Piece en: OPTCG API, ergänzt um die offizielle englische Bandai-Liste (neue Sets, Parallelkarten).
  - One Piece ja: offizielle japanische Bandai-Listen. One Piece ist im Scanner-Test per Bildvergleich verfügbar.
  - Stand der Lücken (Dezember 2026): TCGdex ja hat nur 4.010 von 13.361 Karten mit Bild, deshalb die offizielle
    Quelle. TCGdex de: 15.400 von 20.906 mit Bild (fehlend fast nur WotC bis Platin, über en abgedeckt).
- Vectorize-Metadaten je Karte: `game`, `lang`, `ref` (z. B. `tcgdex:sv03.5-199`), `set`, `number`, `name`, `d`
  (Feinbild). Im Katalog stehen die Namen der jeweiligen Quelle.

## 4. Messen

Ablauf **„Scanner-Messung“** (`.github/workflows/scanner-messung.yml`, Skripte `scripts/scanner-messung/`).
Er läuft auch auf Zweigen. Die GitHub-Umgebung `scanner-test` erhält ausschließlich Zugang zum getrennten
Supabase-Testprojekt und zu Workers AI für die Messung. Die Verbindung zur produktiven Datenbank hat der
Messablauf nicht.

Im Testprojekt die [Einrichtung für das Lesekonto](../supabase/rollout/scanner-test-lesezugang.sql) anwenden.
Ein bestätigtes Testkonto mit der Rolle `member` anlegen und dessen Nutzerkennung in
`public.scanner_measurement_readers` eintragen. Das Konto darf Testfotos und Rückmeldungen lesen, aber keine
Testfotos hochladen. Für Messläufe müssen im Testprojekt eigene Testaufnahmen und passende Rückmeldungen
vorhanden sein. In GitHub unter `scanner-test` hinterlegen:

- `SCANNER_SUPABASE_URL` und `SCANNER_SUPABASE_PUBLISHABLE_KEY` vom Testprojekt
- `SCANNER_READER_EMAIL` und `SCANNER_READER_PASSWORD` des Testkontos
- `SCANNER_CLOUDFLARE_ACCOUNT_ID` und `SCANNER_CLOUDFLARE_API_TOKEN` mit Zugriff auf Workers AI

Danach den Testlauf starten:

```bash
gh api -X POST repos/Tracacon/claude/actions/workflows/scanner-messung.yml/dispatches \
  -f ref=<zweig> -f "inputs[auftrag]=fotos"
```

| Auftrag | Was |
| --- | --- |
| `messen` | Trefferquote für Testfotos, zu denen jemand die richtige Karte angegeben hat (Tabelle `scan_feedback`) |
| `fotos` | **Alle** Testfotos aus dem Scanner-Test (Speicher `scan-tests`): Bildvergleich, KI-Lesung, Ergebnis wie in der App. Die Fotos selbst stehen als Base64 im Protokoll (`FOTO-BILD <kennung> …`, `RAND-BILD …`), um sie anzusehen und die richtige Karte selbst zu bestimmen. Niemand muss dafür Karten bestätigen. |
| `kamera` | 107 vorhandene Fotos aus der Kamera-App, geladen aus einem fest angegebenen Stand von `messung-kamera`. Benötigt nur Cloudflare und den Katalog-Zwischenspeicher. |

Protokoll lesen: `gh api repos/Tracacon/claude/actions/runs/<id>/jobs` → Job-ID →
`gh api repos/Tracacon/claude/actions/jobs/<job-id>/logs`.

### Ergebnisse bisher (von Hand geprüft)

| Fotos | Nummer gelesen | richtiges Pokémon vorn | genaue Karte (Set + Nummer) |
| --- | --- | --- | --- |
| Scanner-Test, Bilder aus der Vorschau (49) | 2 von 49 | 46 von 49 (mit Namensabgleich, ohne: 33) | etwa die Hälfte |
| Kamera-App (107) | 89 von 107 | fast alle | etwa 85 % |

**Wichtigste Erkenntnis:** Bilder aus der Kamera-Vorschau (Video) sind für die kleine Nummer zu unscharf, egal bei
welchem Licht. Echte Fotos der Kamera-App reichen.

**Dauer:** KI-Lesung im Mittel etwa 2,3 s (langsamste 10 % über 3,5 s). Der Scanner-Test zeigt je Karte
Übertragung, Bildvergleich, KI-Lesung und Kartenbilder an.

## 5. Nächste Schritte (Vorschläge)

1. **Tempo messen:** Zeiten aus dem Scanner-Test auswerten. Die KI-Lesung startet erst seit 8. Dezember gleichzeitig
   mit dem Bildvergleich. Danach entscheiden: schnelleres KI-Modell (Messung über
   `scanner-messung.yml`, Eingabe `modelle`), kleinere Bilder, eigene Nummernsuche im Katalog statt TCGdex.
2. **Bildvergleich sicherer machen**, damit öfter gar keine KI-Lesung nötig ist (spart 2–3 s): Schwellen
   `SURE_FINE`/`SURE_GAP` mit den gespeicherten Testfotos neu einstellen.
3. **Auswahl der Ausgabe mit Bildern:** Ist das Pokémon klar, die Ausgabe aber nicht, die passenden Ausgaben mit
   Kartenbild zum Antippen zeigen (heute Auswahlliste mit Text in `scan-review.tsx`).
4. **Kamera-App in den Ablauf des Scan-Modus einbauen**, falls sie sich im Alltag bewährt (z. B. als eigener
   „Foto-Modus“ ohne Vorschau).
5. Offene Fehler aus der Kamera-Messung: Promo-Nummern wie „SWSH284“ ohne Set-Kürzel, Japanisch mit Dakuten
   (ゴンベ ↔ カビゴン), KI liest manchmal die Fähigkeit statt des Namens.

## 6. Datenbank und Speicher

- `scan_feedback` (Migration `20261208090000_scan_feedback.sql`, erweitert in `20261208120000_scan_testfotos.sql`):
  gezeigte Kandidaten, gewählte Karte, Fotos, richtige Karte, Notiz. Schreiben nur über `save_scan_feedback`.
- Speicher `scan-tests` (privat, JPEG bis 3 MB): Team lädt in den eigenen Ordner `<user-id>/<kennung>_karte.jpg`
  und `_rand.jpg`. Lesen für das freigegebene Messkonto des Testprojekts.
- Tagesgrenze: Der Worker bucht über `claim_card_scan_for`; Mitglieder lesen ihr Restkontingent über `my_card_scans_left`.

## 7. Tests

`tests/unit/`: `card-recognize`, `card-scan`, `kartennamen`, `kartenumriss` (Kartenumriss mit künstlichen
Karten, Binder und Alltagsbildern), `kartenkatalog`, `scanner-messung`. Datenbank: `tests/db/scan-feedback`.
Browsertest des Scan-Modus: `tests/e2e/scan_flow.py` (ohne echte KI, siehe `tests/e2e/README.md`).
