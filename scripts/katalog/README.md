# Kartenkatalog (eigene Kartenerkennung)

Grundlage für den Scanner der Tracacon App: Von jeder Karte gibt es ein Bild aus einer offenen Kartendatenbank.
Daraus wird ein **Fingerabdruck** berechnet (eine Reihe von 768 Zahlen) und bei Cloudflare gespeichert.
Später bekommt das Handyfoto ebenfalls einen Fingerabdruck – die ähnlichsten im Katalog sind die gesuchte Karte.

| Teil | Was | Wo |
|---|---|---|
| Quellen | Pokémon deutsch/englisch über [TCGdex](https://tcgdex.dev) (englische Lücken mit Bildern von pokemontcg.io), japanisch komplett über die [offizielle Kartensuche](https://www.pokemon-card.com/card-search/) plus TCGdex; One Piece englisch über [OPTCG API](https://optcgapi.com) und die [offizielle Bandai-Liste](https://en.onepiece-cardgame.com/cardlist/), japanisch über [Bandai](https://www.onepiece-cardgame.com/cardlist/) | `quellen.ts`, `pokemon-japan-offiziell.ts`, `bandai-japan.ts` |
| Bildsuche | Karten ohne TCGdex-Bild (neue Promos, Trainer-Kits, McDonald's, Dragon Majesty, Ancient Mew …): Bild bei pokemontcg.io, Limitless TCG, Scrydex, TCGdex in anderer Sprache oder von Hand suchen; was danach fehlt, steht im Bericht jedes Laufs („weiter ohne Bild“) | `bildsuche.ts` |
| Abgleich | Vollständigkeit prüfen: Katalog gegen TCGdex und pokemontcg.io (Actions → Katalog-Abgleich) | `abgleich.ts` |
| Bilder | einheitlich vorbereiten; für den Selbsttest wie ein Handyfoto verfälschen | `bild.ts` |
| Fingerabdruck | Cloudflare Workers AI, Modell `@cf/google/embeddinggemma-2` | `fingerabdruck.ts` |
| Katalog | Cloudflare Vectorize, Name `tracacon-karten`, Filter nach `game`, `lang`, `ref` | `vectorize.ts` |
| Zwischenspeicher | alle Karten mit Fingerabdruck in `.katalog/karten.jsonl` (bei GitHub zwischen den Läufen aufbewahrt) | `speicher.ts` |
| Feinbild | kleines Graustufenbild (40 × 56) jeder Karte für den Feinvergleich, mit im Katalog gespeichert | `src/lib/card-match.ts` |
| Selbsttest | verfälschte Kartenbilder im Katalog suchen; Bildvergleich, Feinvergleich und beides zusammen im Vergleich | `selbsttest.ts` |

Gemeinsame Regeln für Katalog und Scanner (Kennungen, Modell, Länge): `src/lib/card-catalog.ts`.

Die ergänzenden japanischen Karten stehen in `src/lib/pokemon-japan-data.ts`. Die Produktkennung
verweist auf `https://www.pokemon-card.com/card-search/index.php?mode=statuslist&pg=<Kennung>`.
Jeder Eintrag enthält die offizielle Kartenkennung der Detailseite, die gedruckte Nummer, den Namen
und die zugehörige Bilddatei. Ergänzt werden SMP2 und M5 vollständig nach Herstellerliste sowie die
107 einzeln abgebildeten Einträge aus M6. Die sechs M6-Karten 071–076 stehen beim Hersteller paarweise
in drei Bildern und sind noch nicht als Einzelbilder enthalten.

## Ablauf bei GitHub

`.github/workflows/kartenkatalog.yml` läuft jeden Tag früh und auf Knopfdruck
(GitHub → Actions → Kartenkatalog → Run workflow). Jeder Lauf berechnet nur neue oder geänderte Karten.
Das Ergebnis samt Selbsttest steht in der Zusammenfassung des Laufs.

Der erste Lauf baut den ganzen Katalog auf (einige zehntausend Karten). Reicht die Zeit nicht,
macht der nächste Lauf weiter.

**Nur Selbsttest, ohne den Katalog zu ändern:** beim Start „Höchstens so viele neue Karten“ auf `0` setzen.
Fehlende Feinbilder der Kandidaten werden dann nur für den Test geladen.

## Einrichtung (einmalig)

1. **Cloudflare-Tarif „Workers Paid“** (ab 5 $ im Monat). Der kostenlose Tarif speichert nur etwa 6.500 Karten.
2. **Zugangsschlüssel bei Cloudflare anlegen:** dash.cloudflare.com → oben rechts Profil → *API Tokens* →
   *Create Token* → *Create Custom Token*. Name: `Tracacon Kartenkatalog`. Berechtigungen (*Permissions*):
   - *Account* → *Workers AI* → *Edit*
   - *Account* → *Vectorize* → *Edit*

   *Account Resources*: das Tracacon-Konto. Dann *Continue to summary* → *Create Token* und den Schlüssel kopieren
   (er wird nur einmal angezeigt).
3. **Konto-Kennung (Account ID)** bei Cloudflare kopieren: Startseite des Kontos → *Workers & Pages* → rechts *Account ID*.
4. **Bei GitHub hinterlegen:** Repository → *Settings* → *Secrets and variables* → *Actions* → *New repository secret*:
   - `CLOUDFLARE_API_TOKEN` = der Schlüssel aus Schritt 2
   - `CLOUDFLARE_ACCOUNT_ID` = die Kennung aus Schritt 3
5. **Ersten Lauf starten:** *Actions* → *Kartenkatalog* → *Run workflow*.

## Lokal ausprobieren

```bash
node scripts/katalog/index.ts --nur-quellen          # nur zählen, ohne Cloudflare
node scripts/katalog/index.ts --spiele=onepiece --sprachen=ja --nur-quellen
CLOUDFLARE_ACCOUNT_ID=… CLOUDFLARE_API_TOKEN=… node scripts/katalog/index.ts --max=200 --selbsttest=50
```

## Kosten (grob)

- Fingerabdrücke: etwa 260 Bausteine pro Bild zu 0,0017 $ pro Million → der ganze Katalog kostet weniger als 1 Cent.
- Vectorize: Speicher und Suchen sind im Tarif „Workers Paid“ weitgehend enthalten (Stand Dezember 2026).

## Hinweise

- Die Quellen werden von Freiwilligen betrieben: wenige Anfragen gleichzeitig, Wiederholung bei Fehlern.
- Karten, die in einer Quelle fehlen, werden nur entfernt, wenn diese Quelle vollständig geladen wurde
  und es nicht ungewöhnlich viele sind.
- Die Kartenbilder gehören den Herstellern (The Pokémon Company, Bandai). Sie werden nur zum Berechnen der
  Fingerabdrücke geladen und nicht gespeichert oder weitergegeben.
