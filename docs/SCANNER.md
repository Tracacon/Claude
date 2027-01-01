# Kartenscanner der Tracacon App

Eigene Kartenerkennung für Pokémon (deutsch, englisch, japanisch) und One Piece (englisch, japanisch), ohne kommerziellen Anbieter.
Allgemeines zur App und zur Arbeitsweise: [`docs/UEBERGABE.md`](UEBERGABE.md). Kartenkatalog im Detail:
[`scripts/katalog/README.md`](../scripts/katalog/README.md).

Stand: 11. Dezember 2026.

## 1. Wo der Scanner in der App ist

| Seite | Datei | Zweck |
| --- | --- | --- |
| Scan-Modus `/scannen` | `src/components/scan/scan-mode.tsx` | Für alle: Karten nacheinander scannen (Kamera-Vorschau, löst automatisch aus, sobald ein Kartenumriss im Rahmen liegt) oder eine Binder-Seite (3 × 3) fotografieren. Danach Liste zum Prüfen (`scan-review.tsx`): Karte, Variante (Normal, Reverse Holo, Holo …), Zustand, Sprache, Anzahl, dann in die Sammlung. |
| Preis-Check `/scannen?modus=preis` | `src/components/scan/scan-mode.tsx`, Ansicht `scan-prices.tsx` | Immer **eine** Karte (seit 11.12. abends): Sobald sie erkannt ist, wird die Kamera nur angehalten (`track.enabled = false`, kein neues `getUserMedia` bei „Nächste Karte“; seit 31.12. abends siehe „Kamera und Signale“) und der Preis steht sofort da (seit 31.12.), mit Hinweis, für welche Ausgabe er gilt (`priceScope`). Variante (Normal, Holo, Reverse Holo, 1. Edition), Zustand und Sprache (aus der Erkennung vorausgewählt) passen Preis und Link danach an: Cardmarket-Preise (Reverse Holo eigene) und Link mit Sprache, Mindest-Zustand und Variante als Filter. Speichert nichts, eigener Stapel (`PRICE_STACK_KEY`), auf Wunsch „In die Sammlung“. Preise: TCGdex (Cardmarket, Euro, gratis), gelten für die Karte insgesamt; Zustand und Sprache filtern nur die Angebote hinter dem Link. Erkennt auch **One Piece** (seit 11.12.: ein Fingerabdruck, zwei Katalogsuchen, Pokémon unverändert; One Piece gewinnt nur, wenn es besser passt und selbst gut genug ist, `card-game-pick.ts`; ohne KI-Lesung). One Piece und japanische Karten aus der offiziellen Liste haben keine Preise: Dort gibt es sofort „Bei Cardmarket ansehen“, eine Suche mit Kartennummer (One Piece) bzw. englischem Namen (japanische Pokémon, `englishCardName`) samt Sprache, Zustand und Variante als Filter (`cardmarketLookupUrl`). One Piece kann nicht in die Sammlung. Gäste vom Messe-Flyer kommen über `/messepass/preis` (Dot, #132) hierher. |
| Scanner-Test `/team/scan-test` | `src/components/scan/scan-test.tsx` | Nur Team: Foto per Knopf. Zeigt Treffer, Sicherheit und Dauer je Schritt. **Speichert jedes Foto** (Speicher `scan-tests`) für Messungen. Rückmeldung „stimmt / andere Karte“ ist freiwillig. |

**Preis-Check ohne Konto (seit 23.12.2026):** `/preis` (Adresse des gedruckten QR-Codes, Aushang unter `/team/preis-qr`)
führt Mitglieder direkt in den Preis-Check, alle anderen nach `/scannen/einstieg`. Dort gibt es 10 Gratis-Scans ohne Konto,
danach das Angebot, ein Konto anzulegen (dann wie bisher 50 Scans zum Start). Code: `src/lib/guest-scan.ts`,
Zählung in der Datenbank: `20261224090000_gratis_scans_gaeste.sql`. Nicht erkannte Karten kosten Gäste nichts (höchstens
30 Versuche je Browser). Kostenschutz: 3000 Gast-Scans am Tag für alle, je Internetanschluss 50 (an Tagen mit
veröffentlichtem Termin 1500; bei IPv6 zählt der ganze /64-Bereich, `src/lib/network-key.ts`), getrennt von der
Tagesgrenze der Mitglieder. Wer die Cookies löscht, bekommt wieder 10 Scans; das ist gewollt einfach gehalten.
Ohne die Migration, ohne `SUPABASE_SECRET_KEY` oder mit `SCANNER_FUER_ALLE=0` gilt wie früher: erst anmelden.

Beide Seiten haben zusätzlich den Knopf **„Kamera-App“**: Er öffnet die normale Kamera des Handys
(`<input type="file" capture="environment">`). Diese Fotos sind deutlich schärfer als Bilder aus der Vorschau,
erst damit ist die kleine Nummer unten links lesbar (siehe Messungen).

## 2. Ablauf einer Erkennung

**Auf dem Handy** (`src/components/scan/gray.ts`, `src/lib/scan-detect.ts`):

1. `findCard` sucht im Bild vier gerade Kanten, die zusammen eine Karte bilden: Seitenverhältnis 63 × 88 mm (±10 %),
   mindestens 35 % der Ausschnittshöhe, gleicher Hell-Dunkel-Wechsel an allen Kanten (damit nicht Nachbarkarten im
   Binder oder Kästen im Kartenbild gewählt werden). Ohne Umriss löst der Scan-Modus nicht von selbst aus.
   **Karte in der Hand (seit 11.12.):** Findet die strenge Suche nichts, folgt eine zweite: Eine Kante darf zum Teil
   verdeckt sein (Daumen, mindestens 40 % sichtbar), die Karte darf bis etwa 11° schräg stehen, und Linien, die über
   die Ecken hinaus weiterlaufen (Fugen, Regalbretter), zählen nicht. Der Scan-Modus sucht den Umriss großzügig um den
   Rahmen herum (20 % Rand, `SEARCH_MARGIN`), weil man eine Karte in der Hand oft näher hält als den Rahmen.
   „Ruhig“ heißt seit 11.12. höchstens etwa 1,5 % Bewegung je Bild (`still` 8 statt 5; mit 5 klappte es nur mit
   Halter). Damit eine gehaltene, langsam verrutschende Karte nicht doppelt gescannt wird, zählt ein anderes Bild erst
   nach einer schnellen Bewegung (Kartenwechsel, `swap`) als neue Karte. Zusätzlich gibt es einen **runden Auslöser**,
   der sofort fotografiert, auch ohne erkannten Umriss.
2. `cardShot` / `cardFromFile` schneiden die Karte aus und zusätzlich den **unteren Rand** ab 78 % der Kartenhöhe
   (Set-Kürzel und Nummer) in voller Auflösung.
3. Ein kleines Graustufenbild der Karte (240 Punkte hoch) für den Feinvergleich wird mitgeschickt.

**Auf dem Server** (`scanCard` in `src/lib/actions/cards.ts`, Scanner-Test: `recognizePhoto` in
`src/lib/actions/recognize.ts`). Jeder Scan zählt für die Tagesgrenze (`claim_card_scan`).

Erst der **Bildvergleich**, die **KI-Lesung nur, wenn er unsicher ist** (seit 11.12.2026, Scan-Modus; vorher liefen beide
gleichzeitig). Die KI-Lesung ist fast der ganze Preis eines Scans (Workers AI: 10.000 Neurons am Tag frei, eine Lesung
grob 50–100), der Bildvergleich kostet so gut wie nichts. Unsichere Karten dauern dafür etwa 1–2 s länger.
Der Scanner-Test (`recognizePhoto`) startet weiterhin beides, um beide Verfahren zu messen.

- **Bildvergleich** (`src/lib/card-recognize.ts`): Fingerabdruck des Fotos über Workers AI
  (`@cf/google/embeddinggemma-2`, 768 Zahlen) → die 40 ähnlichsten Karten aus Vectorize `tracacon-karten` →
  **Feinvergleich** (`src/lib/card-match.ts`): Graustufenbild gegen die 40 × 56-Feinbilder der Kandidaten.
  Wertung = Fein + 0,01 × Fingerabdruck. **Sicher**, wenn Fein ≥ 0,5 und Vorsprung vor Platz 2 ≥ 0,08.
  Ist der Bildvergleich sicher, läuft keine KI-Lesung.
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
    Ebenso die Schwert-&-Schild-Teilsets ohne TCGdex-Bild (Trainer-Galerie `swsh9tg`–`swsh12tg`, Galar-Galerie
    `swsh12.5gg`, Glänzendes Schicksal `swsh4.5sv`, `cel25cc`), auch als deutsche Einträge (`POKEMONTCG_SETS`).
  - Selbsttest für einzelne Sets: Eingabe `selbsttest_sets` (z. B. `^swsh`, dazu `max=0`). Stand 9.12.: Schwert &
    Schild 99 % Platz 1, Karmesin & Purpur 97 % (verfälschte Katalogbilder).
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
Er läuft auch auf Zweigen, also vor dem Übernehmen messen:

```bash
gh api -X POST repos/Tracacon/claude/actions/workflows/scanner-messung.yml/dispatches \
  -f ref=<zweig> -f "inputs[auftrag]=fotos"
```

| Auftrag | Was |
| --- | --- |
| `messen` | Trefferquote für Testfotos, zu denen jemand die richtige Karte angegeben hat (Tabelle `scan_feedback`) |
| `fotos` | **Alle** Testfotos aus dem Scanner-Test (Speicher `scan-tests`): Bildvergleich, KI-Lesung, Ergebnis wie in der App. Die Fotos selbst stehen als Base64 im Protokoll (`FOTO-BILD <kennung> …`, `RAND-BILD …`), um sie anzusehen und die richtige Karte selbst zu bestimmen. Niemand muss dafür Karten bestätigen. |
| `kamera` | nur auf dem Zweig **`messung-kamera`**: 107 Fotos aus der Kamera-App (Ordner `testdaten/kamera/`, verkleinert). Dieser Zweig wird nie übernommen. |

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

**Tempo im Scan-Modus (seit 10.12.):** Klick, Vibration und Aufblitzen kommen sofort beim Foto, nicht erst nach der
Erkennung (die läuft im Hintergrund, bis zu 3 Karten gleichzeitig). Auf dem Server laufen „Scan zählen“ und Bildvergleich
gleichzeitig; die teure KI-Lesung startet erst nach dem Zählen. Jede Karte bringt ihre Zeiten mit (`ScanTiming` in
`src/lib/actions/cards.ts`); die Übersicht nach „Fertig“ zeigt aufklappbar „Tempo: Ø … vom Foto bis zum Ergebnis“ mit den
Schritten (`scan-speed.tsx`, `scan-timing.ts`). Schnellere KI-Modelle bringen laut Scanner-Messung vom 10.12. kaum etwas
(Mistral 2,0 s statt 2,2 s, Gemma fiel aus).

**Binder (10.12.):** Fotos aus der Kamera-App: Findet der Scanner im ganzen Foto keinen Umriss, sucht er nur in der
Bildmitte (Kartenformat, 80 %) und nimmt notfalls diese statt des ganzen Fotos (`cardFromFile` in `gray.ts`). Test mit
nachgebauten Binder-Seiten: Füllt die Karte weniger als gut ein Drittel der Bildhöhe, hält die Umrisssuche manchmal
einen Block aus 2 × 2 oder 3 × 3 Karten für eine Karte (hat auch Kartenformat). Darum speichert der Scanner-Test zu
Kamera-App-Fotos das ganze Foto mit (`…_ganz.jpg`, Migration 20261210120000); mit echten Binder-Fotos danach prüfen.

**Binder-Seite 3 × 3 (31.12.):** Jedes Fach wird zweimal ausgeschnitten: genau nach den Ecken und 15 % größer mit
Umrisssuche (`POCKET_SEARCH`). `recognizeBest` nimmt den Ausschnitt, der besser zum Katalog passt; die KI-Lesung und das
Lernfoto nutzen denselben. Die Fächer gehen über `/scannen/fach` (`route.ts`), weil Next.js Server-Aktionen nacheinander
abschickt; so laufen 3 gleichzeitig. Das gilt auch für den laufenden Scan-Modus: `PARALLEL` wirkt dort wegen der
Server-Aktion nicht. Nicht lesbare Fächer bleiben als „Nicht erkannt“ in der Liste. Nachgestellte Seiten (Kartenbilder
mit Spiegelung, nur Feinvergleich gegen 80 Karten, je Fall 27 bis 36 Karten): Ecken an den Karten 96 % → 96 %, am
Fächerraster 96 % → 100 %, am Rand der Plastikseite 63 % → 89–93 %, mit Lochrand 39–42 % → 72–83 %.

**Binder-Seite mit 9 echten Fotos (31.12., 74 Karten, 7 leere Fächer, 3 Fotos quer gespeichert):** Fotos im Browser durch die
App geschickt, Ausschnitte abgefangen, Feinvergleich gegen 225 Karten (ganze Serie 30C dabei). Ohne Fingerabdruck und
KI-Lesung. 71 Karten gewertet (3 Promos ohne Vergleichsbild); die 11 Nachdrucke der Klassischen Sammlung gegen das alte Original.

| Ecken | nur Fach (vorher) | mit Umrisssuche | davon sicher | falsch sicher |
| --- | --- | --- | --- | --- |
| an den Karten | 68 von 71 | 70 von 71 | 65 | 0 |
| 40 Bildpunkte weiter außen | 69 von 71 | 69 von 71 | 66 | 0 |
| Vorschlag der App, nicht verschoben | 34 von 71 | 63 von 71 | 60 | 0 |

Dabei gefunden und behoben: Quer gespeicherte Fotos wurden nicht gedreht (jetzt automatisch, dazu Knopf „Drehen“). Leere
Fächer wurden nie als leer erkannt und verbrauchten Scans (geprägte Folie); `emptyPocket` erkennt 21 von 21 Ausschnitten,
0 von 222 Karten und 0 von 2.424 Katalogbildern fälschlich (bei 70 % Helligkeit 4 von 2.424). Die Spalte „vorher“ ist
schon mit gedrehten Fotos gerechnet.

**30 Jahre: Klassische Sammlung (`30th-c`, 31.12.):** Das Set teilt sich bei TCGdex das Kürzel „30C“ mit der Hauptserie und
zählt 001–030, auf den Karten steht die Nummer des Originals. Der Katalog bekam dadurch fremde Bilder (Misty → Tropius).
`KLASSISCHE_SAMMLUNG` in `scripts/katalog/quellen.ts` ordnet die 30 Karten von Hand zu und führt die aufgedruckte Nummer.
Mit 3 echten Seiten (13 Nachdrucke, je 3 Ecken-Einstellungen) gegen Nachdrucke, Originale und Hauptserie: 35 von 39
Ausschnitten richtig, 0 falsch sicher. Die 4 Fehler sind alle Misty, fast gleichauf mit dem Original. Nachdruck und
Original tragen dieselbe Nummer; stehen beide vorn, gilt der Treffer als unsicher (`numberIsShared`).

## 5. Nächste Schritte (Vorschläge)

1. **Tempo messen:** Zeiten aus dem Scanner-Test auswerten. Im Scan-Modus läuft die KI-Lesung seit 11.12. nur noch,
   wenn der Bildvergleich unsicher ist (siehe oben). Danach entscheiden: schnelleres KI-Modell (Messung über
   `scanner-messung.yml`, Eingabe `modelle`), kleinere Bilder, eigene Nummernsuche im Katalog statt TCGdex.
2. **Bildvergleich sicherer machen** (erledigt 9.12.): `SURE_FINE` 0,4 und `SURE_GAP` 0,07, eingestellt mit der Tabelle
   „Bildvergleich allein sicher?“ der Scanner-Messung (50 von 66 Fotos ohne KI-Lesung, 0 falsch). Mit mehr
   Rückmeldungen erneut prüfen.
3. **Auswahl der Ausgabe mit Bildern** (erledigt 9.12.): `HitPicker` in `scan-review.tsx` zeigt die möglichen Karten
   mit Bild; bei unsicheren Karten gleich sichtbar, ein Tippen bestätigt.
4. **Kamera-App in den Ablauf des Scan-Modus einbauen**, falls sie sich im Alltag bewährt (z. B. als eigener
   „Foto-Modus“ ohne Vorschau).
5. Offene Fehler aus der Kamera-Messung: Promo-Nummern wie „SWSH284“ ohne Set-Kürzel, Japanisch mit Dakuten
   (ゴンベ ↔ カビゴン), KI liest manchmal die Fähigkeit statt des Namens.

## 6. Datenbank und Speicher

- `scan_feedback` (Migration `20261208090000_scan_feedback.sql`, erweitert in `20261208120000_scan_testfotos.sql`):
  gezeigte Kandidaten, gewählte Karte, Fotos, richtige Karte, Notiz. Schreiben nur über `save_scan_feedback`.
- Speicher `scan-tests` (privat, JPEG bis 3 MB): Team lädt in den eigenen Ordner `<user-id>/<kennung>_karte.jpg`
  und `_rand.jpg`. Lesen nur mit dem geheimen Schlüssel (Messung).
- Tagesgrenze: `claim_card_scan` / `my_card_scans_left` (Migrationen `…_kartenscanner.sql`, `…_scanmodus.sql`).

### Scan-Guthaben (Stufe 1, 11.12.2026)

- Migration `20261211120000_scan_guthaben.sql`, Test `tests/db/scan-guthaben`.
- Mitglieder zahlen je Scan 1 Scan vom Guthaben (`use_scan_credit`, nach der Tagesgrenze `claim_card_scan`, die als
  Notbremse bleibt). Team und Admins scannen ohne Guthaben.
- Guthaben: 50 zum Start, 30 jeden Monat (ab dem Folgemonat), 25 je Event-Check-in, dazu standardmäßig 25 für die vor Ort abgeschlossene QR-Händler-Challenge (pro Event im Admin-Bereich einstellbar), 1 je 5 gespeicherte gescannte
  Karten (`confirm_scanned_cards`, nie mehr Karten als gescannt). Nachgebucht wird beim Öffnen des Scanners und vor
  jedem Scan (`_scan_credit_refresh`), es braucht keinen Zeitplan.
- Seit 11.12.2026 für alle angemeldeten Mitglieder offen (Entscheidung Daniel). Notschalter: Server-Variable
  `SCANNER_FUER_ALLE=0` bei Cloudflare schließt den Scanner wieder für Mitglieder (Team und Admins scannen weiter).
- Erreichbar: Handy-Leiste unten (Preis-Check, an der Stelle der Suche; die Lupe steht oben), „+“ → „Karten einscannen“
  und „Binderseite scannen“, „Karten hinzufügen“ in Sammlung und Binder, Suche → Preis-Check (am Computer der Weg zum Preis-Check).
- Die Tempo-Messung unter der Kartenliste sehen nur Team und Admins.
- Noch nicht gebaut: Scans kaufen (Stufe 2), Freunde einladen.

### Lernen aus Nutzerfotos (11.12.2026)

Ziel: Der Bildvergleich soll immer öfter allein sicher sein, damit die teure KI-Lesung seltener läuft.

- **Zustimmung:** Der Scan-Modus fragt einmal („Hilf mit, den Scanner zu verbessern“), änderbar unter Einstellungen →
  Privatsphäre (`scan-learning-form.tsx`). Tabelle `scan_learning_consent`, Funktionen `my_scan_learning`,
  `set_scan_learning`. Ohne Zustimmung wird nichts gespeichert. Abschnitt „Kartenscanner“ in der Datenschutzerklärung.
- **Speichern** (`src/lib/scan-learning-store.ts`, aufgerufen in `scanCard`): nur bei Zustimmung (Feld `learn=1`) und nur,
  wenn der Bildvergleich **unsicher** war (sichere Scans bringen nichts Neues). Das Foto (Kartenausschnitt) geht
  gleichzeitig mit der KI-Lesung in den Speicher `scan-lernfotos/<user-id>/…jpg`, dazu ein Eintrag in
  `scan_learning_photos` mit den vordersten Karten des Bildvergleichs und der Karte der KI-Lesung. Kein Preis-Check.
- **Bestätigen:** Beim Speichern in die Sammlung schickt `saveScannedCards` die gewählte Karte je Foto
  (`confirm_scan_learning_photos`). Scan-Guthaben und Zählung bleiben unverändert.
- **Regeln** (`src/lib/scan-learning.ts`, Test `tests/unit/scan-lernen.test.ts`): gelernt wird nur, wenn KI-Lesung oder
  Bildvergleich (Platz 1) dieselbe Karte sagen wie das Mitglied, oder die Karte unter den Bild-Kandidaten war und
  2 verschiedene Mitglieder sie bestätigt haben. Höchstens 3 Fotos je Karte. Nicht bestätigt: nach 3 Tagen gelöscht,
  nicht verlässlich: nach 13 Tagen.
- **Nächtlicher Ablauf** „Scanner lernt aus Fotos“ (`.github/workflows/scan-lernen.yml`, `scripts/scan-lernen`, 4:41 UTC,
  Probelauf auf Knopfdruck): Fingerabdruck und Feinbild aus dem Foto, Eintrag `lern:<kennung>` in Vectorize mit den
  Angaben der Katalogkarte und `card` = Katalogkennung. Danach wird das Foto gelöscht. Widerruf oder gelöschtes Konto:
  Einträge und Fotos weg. Fotos ohne Eintrag werden nach 1 Tag gelöscht.
- **Erkennung:** `rankCandidates` zählt einen gelernten Eintrag als seine Karte (Feld `card`) und zeigt jede Karte nur
  einmal mit der besten Wertung. Der Kartenkatalog-Ablauf löscht `lern:`-Einträge nicht (sie stehen nicht in seinem
  Zwischenspeicher). Die Scanner-Messung nutzt den Zwischenspeicher und sieht gelernte Fotos nicht.

## 7. Tests

`tests/unit/`: `card-recognize`, `card-scan`, `kartennamen`, `kartenumriss` (Kartenumriss mit künstlichen
Karten, Binder und Alltagsbildern), `kartenkatalog`, `scanner-messung`. Datenbank: `tests/db/scan-feedback`.
Browsertest des Scan-Modus: `tests/e2e/scan_flow.py` (ohne echte KI, siehe `tests/e2e/README.md`).

## Leichter scannen (31.12.)

- `src/lib/scan-page.ts` findet auf dem Foto einer Binder-Seite die 3 × 3 Karten selbst (nur im Browser, kein Scan-Guthaben).
  Mit 9 echten Binder-Fotos gemessen: 9 von 9 gefunden, jedes Feld trifft die richtige Karte (bei einem Foto rechts knapp), Wert 0,76 bis 0,96, auf dem Rechner etwa 0,2 Sekunden.
  Ab 0,7 gilt die Seite als gefunden; das Mitglied bestätigt und kann die Ecken weiter verschieben. Sonst wie bisher.
- Übersicht: nicht erkannte oder falsche Karte selbst suchen (`card-finder.tsx`, kostet keinen Scan). Nicht erkannte Karten
  halten das Speichern der anderen nicht mehr auf, sie bleiben in der Liste.
- „Zustand für alle“ wird auf dem Gerät gemerkt und beim nächsten Mal vorgeschlagen. „Nächste Seite“ öffnet gleich die Kamera.

## Slabs im Preis-Check (31.12., Stufe 1)

- Bewertete Karten (PSA, BGS, CGC, SGC, TAG, ACE): Das Handy schneidet zusätzlich den Bereich **über** der Karte aus (`labelArea`,
  `gray.ts`) und schickt ihn nur mit, wenn dort Platz für ein Etikett ist und Schrift zu sehen ist (`textShare`). Der Server
  fragt die KI einmal nach Firma, Note, Nummer, Name (`LABEL_PROMPT`, `src/lib/slab.ts`), gleichzeitig mit dem Bildvergleich.
  Ein Slab ist es nur mit bekannter Firma und dazu Zertifikatsnummer oder Note samt Name, sonst bleibt alles beim normalen Preis.
- Das Etikett hilft der Kartenerkennung: Passt Nummer und Name zu einer der vordersten Bild-Karten, entfällt die KI-Lesung der
  Karte. Widerspricht die Nummer, steht „Bitte prüfen“ dabei (`applyLabel`).
- Aufbau `scan-slab.tsx`: oben die Karte (Note, Nummer, POP-Zahl), darunter der Preis mit Kurve und vier Link-Kacheln (eBay, PriceCharting,
  Cardmarket, Prüfseite). Alles Weitere ist zum Aufklappen, Hinweistexte stehen unter „Gut zu wissen“. Seitliches Wischen ist hier aus.
- Darin: Note und Sprache ändern, Link zu verkauften Artikeln bei eBay.de, Prüfseite der Firma, 80/90/100 % des
  selbst eingetippten Preises. „Nummer eintippen“ öffnet die Eingabe von Hand (kein Scan). Die App ruft keine Preise von eBay ab.
- **Link-Kacheln** (nur Links, die App holt dort nichts ab): Cardmarket (Karte ohne Bewertung; kennt die
  App die Preise, stehen sie samt Entwicklung unter „Karte ohne Bewertung“), PriceCharting (Suche mit englischem Namen, Nummer und Sprache) für die Preisentwicklung je Note. 130point ist
  wieder entfernt (keine feste Adresse für eine Suche, dort öffnet sich nur ein leeres Suchfeld). Die Seiten sperren automatische Abrufe, die Links sind deshalb nur im Aufbau geprüft.
- „In die Sammlung“ öffnet das Formular mit Art Slab und Bewertung vorausgefüllt (`?art=slab&bewertung=PSA 10`).
- Nicht beim Messe-Preischeck (`/scannen/messe`): `claim_messe_scan_ai` gibt je Scan nur eine KI-Freigabe, und die braucht die Karte.
  Von Hand eintippen geht auch dort.
- **QR-Code auf der Rückseite** (`slabFromQr`, `slabQrIn` in `station-qr.ts`): PSA und CGC verlinken ihre Prüfseite mit der Nummer
  (CGC auch mit der Note). Die App liest ihn vor dem Foto auf dem Handy und braucht dafür weder Scan noch KI (auch beim
  Messe-Preischeck). Die Karte steht nicht im Code: „Vorderseite scannen“ lässt den Slab umdrehen und erkennt sie wie sonst
  (ein Scan). `joinSides` nimmt dann Nummer und CGC-Note aus dem Code, Name und Sprache vom Etikett; nennt das Etikett eine andere
  Firma oder klar andere Nummer, gilt nur die Vorderseite. Eintippen geht weiter, ohne Scan.
- **PSA-Abfrage** (`psa-cert.ts`, `slab-lookup.ts`): Bei PSA reicht der QR-Code. PSA nennt zur Nummer Karte, Note, Sprache und, falls
  gefüllt, die POP-Zahl; kein Scan, keine KI. Zugang: `PSA_API_TOKEN` als „Secret“ bei Cloudflare. PSA erlaubt kostenlos 100 Abfragen
  am Tag für die ganze App, daher nur für angemeldete Mitglieder und 24 Stunden im Speicher des Servers gemerkt. Ohne Zugang, bei erreichter Grenze oder
  Störung bleibt „Vorderseite scannen“. Kartenbild nur bei passender Nummer, nie bei asiatischen Karten (eigene Nummern).
  Die Felder stammen aus PSAs technischer Beschreibung (`swagger.json`), eine echte Antwort lag beim Einbau nicht vor.
- **Letzte Verkäufe in der App** (`slab-sales.ts`, `slab-market.ts`, `/api/slab`): Zur Nummer holt die App über CompSniper bis zu
  20 Verkäufe derselben Karte in derselben Note und die POP-Zahl. PSA über `/v1/psa/cert`; CGC, BGS und SGC über
  `/v1/cardladder/cert`; TAG und ACE nicht. Kennt PSA selbst die Karte nicht (oder fehlt `PSA_API_TOKEN`), kommen auch Name und Note von dort.
  Zugang: `COMPSNIPER_API_KEY` als „Secret“ bei Cloudflare. Jede beantwortete Nummer zählt vom Monatskontingent (kostenlos 100 für die
  ganze App), daher nur für angemeldete Mitglieder und 24 Stunden gemerkt. Ohne Zugang, bei leerem Kontingent oder Störung bleiben die Links.
  - Kommt nichts, sieht die Verwaltung im Ergebnis den Grund (`SalesProblem`): Schlüssel fehlt oder abgelehnt, Kontingent leer, Nummer
    unbekannt, Zeit überschritten, Störung, Antwort nicht lesbar. Alle anderen sehen nur, dass es keine Verkäufe gibt.
  - Passen Note oder Kartennummer nicht zum Etikett (`marketFits`), zeigt die App keine Preise, sondern einen Hinweis.
  - Preiskurve (`slab-sales-chart.tsx`) ab 3 Verkäufen: jeder Punkt ist ein Verkauf, Antippen zeigt Tag und Preis. Die Liste ist
    zum Aufklappen. Ohne Antwort von CompSniper steht dort, dass es keine Verkäufe und darum keine Kurve gibt.
  - Preise kommen in Dollar, umgerechnet mit dem Tageskurs der Europäischen Zentralbank. Mittlerer Preis = Median ab 3 Verkäufen.
  - Laut Nutzungsbedingungen (Stand 26.12.2026) dürfen die Daten in Apps gezeigt werden; Rechte von eBay oder PSA sind nicht enthalten.
    Fotos aus der Antwort zeigt die App deshalb nicht.
  - Felder nach der technischen Beschreibung des Anbieters (`openapi.json`), eine echte Antwort lag beim Einbau nicht vor.
- **Messung mit echten Slabs (31.12., 20 Fotos: 9 Vorderseiten, 11 Rückseiten; PSA, CGC, BGS; Fotos nicht im Repo):**
  - Etikett ganz und lesbar ausgeschnitten: vorher 6 von 9, jetzt **9 von 9**. Bei nahen Fotos war über dem Umriss zu wenig Platz;
    jetzt reichen 17 % der Kartenhöhe, wenn dort viel Schrift ist (`LABEL_ROOM_NEAR`, `LABEL_MIN_TEXT_NEAR`).
  - QR-Code: **10 von 11** Rückseiten (längste Seite 640, dann 800). Nicht gelesen: ein BGS-Code, unscharf und halb im Bild.
  - 107 echte Fotos normaler Karten (Zweig `messung-kamera`): bei 23 ginge eine zusätzliche KI-Frage hinaus (vorher 21).
  - **KI-Lesung der 9 Etiketten** (je dreimal, Modell der App): Firma, Note, Zertifikatsnummer, Kartennummer und Sprache immer
    richtig. Der Name war zuerst bei 8 von 9 richtig („2023 POKEMON MEW DE“ als Name Mew gelesen), mit genauerer Anweisung bei
    **9 von 9**. Das Beispiel in der Anweisung stammt von diesem Foto, neue Etiketten können also etwas schlechter abschneiden.
    Dauer im Mittel etwa 2 s, gleichzeitig mit dem Bildvergleich. Nicht dabei: SGC, TAG, ACE und ältere Etiketten.
  - Wiederholen: Zweig **`messung-slabs`** (wird nie übernommen; Etiketten in `testdaten/slabs/`, mit Zustimmung des Auftraggebers),
    Ablauf „Scanner-Messung“ mit `ref=messung-slabs`.

## Messe-Preischeck (Opt-in, kein Abzug von Scan-Guthaben)

- Permanenter QR `/preis` bleibt erhalten. Der NYCS-Flyer kann `/de/preis?messe=<QR-Code>` verwenden. Außerhalb des freigegebenen Terminfensters oder ohne Migration wird der bisherige Preischeck angeboten (10 Gastscans beziehungsweise normales Mitgliedskonto). Ein freigegebener Event-QR tauscht den Code gegen eine kurzlebige signierte HttpOnly-Kennung und leitet ohne Code im URL an `/scannen/messe` weiter. Das ist **kein Standortnachweis**: ein weitergeleiteter QR ist ebenfalls in diesem Zeitfenster nutzbar. Es werden keine GPS-Daten gesammelt. Kein neues Konto erforderlich, keine Fotoaufbewahrung, kein Guthabenabzug (auch für Mitglieder auf dieser gesonderten Preischeck-Seite).
- Vor Freigabe: Migrationen `20261229090000_messe_preischeck.sql` und `20261229110000_messe_preischeck_50.sql`; Aktivierung für NYCS separat `supabase/nachholen/messe-preischeck-nycs-freigeben.sql`. Diese Datei begrenzt auf 03.01.2027, 10–18 Uhr MEZ und das tatsächliche veröffentlichte Event-Fenster. Das Limit wird nie durch erneutes Ausführen zurückgesetzt. Not-Aus steht in der Freigabe-Datei; `SCANNER_FUER_ALLE=0` bleibt als allgemeine Notbremse. Keine Konfigurations- oder Kreditänderungen außerhalb des Preischecks.
- Zulassung vor KI/Bildvergleich, Event-Gesamtschutz 25.000 Versuche, 20.000 LLM-Aufrufe; rollierende Minute 600 Scanversuche bzw. 240 teure LLM-Aufrufe (1–2 je Karte). Pro Browser zwei Sekunden Mindestabstand, spezifische Cloudflare-Anfragegrenze 30/min für signierten Grant nur auf dem Messe-Scanner-Pfad; normaler IP-Flutschutz und Auth/RLS unverändert. Zwei kurze zeitversetzte Browser-Wiederholungen nur bei explizit abgewiesener Zulassung, vor jeglicher KI. Kein scheinbar exakter Preis: bei KI-Drosselung nur plausiblen Bild-Kandidaten als unsicher anzeigen, sonst freundliche Warte-/Wiederhol-Option und direkter Cardmarket-Link. Limits sind Aufrufgrenzen, **keine garantierte Rechnungsobergrenze**. Migration `20261229110000_messe_preischeck_50.sql` vor der Aktivierung ausführen: 50 zugelassene Scan-Versuche pro signiertem Browser je Event, unabhängig vom normalen Gast-/Mitgliedsguthaben. Auch zugelassene, nicht erkannte Karten zählen; vor Zulassung abgewiesene Versuche nicht. Zähler bleibt bei erneutem QR-Aufruf und Reload erhalten. Kein Konto und kein personenbezogener Identitätsnachweis: Browserdaten löschen oder ein anderes Gerät können ein neues Kontingent erzeugen; eventweiter Schutz bleibt. Die anonyme zufällige Browserkennung und Anzahl bleiben bis zur Löschung der zugehörigen Event-Konfiguration erhalten, nicht das Foto. Die Oberfläche zeigt das verbleibende Kontingent.
- Datenbank- und Rate-Limit-Tests: 500 unterschiedliche synthetische Browser, 600 zugelassene Versuche/Minute, nur 120 Fallbacks mit je zwei KI-Aufrufen; Ablehnung bei Wiederholung, falscher Kennung, geschlossener/gesperrter Messe und globaler Grenze. PGlite serialisiert eine lokale Verbindung und belegt keine echte parallele Supabase-Leistung. Browser-/HTTP-Test mit Mock (keine echten KI-Aufrufe). Vor Live-Freigabe tatsächlichen Cloudflare-Tarif, Neuron-Verbrauch, Worker-Latenzen, Supabase-CPU/Verbindungen und WLAN prüfen; 500 gleichzeitig echte Clients nur in einer isolierten Staging-Umgebung mit kontrolliertem Budget. Priorität: Einlass-/Kassen-/Messepass-APIs dürfen keine Scanner-Überlast abbekommen. Nicht unbegrenzte Nutzung garantieren.
- Zähler speichern ausschließlich Event, zufällige Browser-Kennung und Zeitpunkte; beim nächsten zugelassenen Scan werden Versuche älter als drei Minuten entfernt. Nach dem Termin die verbleibenden technischen Versuche administrativ per `delete from public.messe_scan_attempts where event_id = ...` entfernen (Gesamtzähler bleiben erhalten). Info in der Datenschutzerklärung zur zeitbegrenzten Kennung ergänzen, falls vor Ort aktiviert. Keine externen Zugangs- oder Rechnungsdaten im Repo.

## Kartenbilder in Sammlung und Binder

Beim Speichern merkt sich die App das Bild aus der Kartendatenbank (`card_image`). Reihenfolge: deutsches Bild von TCGdex,
englisches Bild von TCGdex, dann `src/lib/card-images-extra.json` (Karten, die TCGdex ohne Bild führt). Neue Promos fehlen in
der Liste, bis sie erneuert wird: `node --experimental-strip-types scripts/katalog/kartenbilder.ts` (etwa 3 Minuten).
Die Datenbank erlaubt nur die festen Adressen aus `20261231190000_kartenbilder_nachtragen.sql`.

## Kamera und Signale (31.12.)

- **Kamera nur einmal erlauben:** Alle Scan-Ansichten holen die Kamera über `src/lib/scan-camera.ts`. Zwischen Karten und
  Ansichten wird sie nur angehalten (`track.enabled = false`) und ohne neues `getUserMedia` weiterbenutzt, höchstens zwei Minuten
  (`PARK_MS`). Seit 1.1.: Nach dem Verlassen des Scanners oder mit der App im Hintergrund geht sie gleich ganz aus (`leaveCamera`,
  1,5 Sekunden; iPhone 20 Sekunden, weil es sonst bei jedem kurzen Wechsel wieder fragen könnte).
  Nach dem Schließen oder Neuladen der App entscheidet das Handy, ob es wieder fragt; das kann eine Web-App nicht abschalten.
- **Karte erkannt:** `src/lib/scan-signal.ts` spielt zwei helle Töne und vibriert 90 ms, dazu ein großer Haken mit Kartenname
  (gelb: bitte prüfen, rot: nicht erkannt). Beim Foto selbst nur ein leiser Klick. Ton abschaltbar (Lautsprecher-Knopf,
  auf dem Gerät gemerkt).
- **iPhone:** Der Browser erlaubt Webseiten keine Vibration; der Ersatz (feines Klicken) wirkt außerhalb einer Berührung oft nicht.
  Der Ton braucht eine Berührung vorab und schweigt womöglich im Lautlos-Modus.
