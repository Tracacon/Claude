# Sammlungswert (Rollout- und Betriebsanleitung)

Der geschätzte Sammlungswert zeigt Sammlern im Profil-Reiter **„Sammlung“** den geschätzten Gesamtwert ihrer Sammlung, die Aufteilung nach Bindern, ihre wertvollsten Karten und eine private Verlaufskurve. Standardmäßig sieht ausschließlich der Eigentümer seinen Sammlungswert (`profiles.show_collection_value = false`).

## Bewertungslogik
1. **Aktives oder reserviertes Verkaufsinserat** (`status in ('active', 'reserved')`, `offer in ('sell', 'sell_or_trade')`, `price_cents > 0`): zählt mit dem eingetragenen Inseratspreis (keine Doppelmultiplikation bei Stückzahl > 1; „Zu verschenken“ zählt nie als Verkaufspreis).
2. **Eigener Schätzwert pro Stück** (`listing_estimated_values`, strikt privat, nicht in `listings`): `estimated_value_cents × Stückzahl` für Sonderfälle (PSA/Grading, One Piece, Japanisch, 1. Edition, Ausreißer).
3. **Cardmarket-Richtwert** (`card_price_cache`, nur durch `service_role` beschreibbar): `trend → avg30 → avg7 → avg1` × Stückzahl. Das ungefilterte niedrigste Angebot (`low`) wird nie verwendet; fehlende Reverse-Holo-Daten fallen nicht auf den Normalpreis zurück.
4. **Sonst unbewertet** (transparent ausgewiesen).

## Sicheres Einspielen der SQL-Migrationen (frische oder teilweise migrierte Datenbank)

> **Wichtig:** Die erste Datei `20261221090000_sammlungswert.sql` darf **niemals allein** live bleiben, weil sie vorübergehend die Spalte `listings.estimated_value_cents`, einen breiteren RPC-Rückgabewert und `authenticated`-Rechte auf `upsert_card_price_cache` enthielt. Erst zusammen mit `20261221110000_sammlungswert_sicherheit.sql` ist der Endzustand abgesichert.

Alle drei Dateien sind idempotent und können sowohl auf einer **frischen Datenbank** als auch auf einer **teilweise migrierten Datenbank** (falls `090000` oder `100000` bereits lief) sicher in genau dieser Reihenfolge **unmittelbar hintereinander in einem Durchgang** (am besten in einer gemeinsamen Transaktion im Supabase SQL Editor) ausgeführt werden:

1. `supabase/migrations/20261221090000_sammlungswert.sql`
2. `supabase/migrations/20261221100000_sammlungswert_haertung.sql`
3. `supabase/migrations/20261221110000_sammlungswert_sicherheit.sql`
   - Übernimmt ggf. bereits gespeicherte Werte aus `listings.estimated_value_cents` vorwärtskompatibel in die abgeschottete Tabelle `listing_estimated_values` und entfernt die alte Spalte aus `listings`.
   - Entzieht `public`, `anon` und `authenticated` das Schreibrecht auf `upsert_card_price_cache` und vergibt es ausschließlich an `service_role`.
   - Entfernt die alte frei parametrisierbare Snapshot-RPC und ersetzt sie durch die serverseitig berechnete `capture_my_collection_value_snapshot()` mit 24-Stunden-Frischeprüfung.

### Kontrolle direkt nach dem Einspielen
1. Im Supabase SQL Editor die Prüfabfrage `supabase/pruefen/fehlende-teile.sql` ausführen → Ergebnis muss **0 Zeilen** sein.
2. Prüfen, dass in Cloudflare das Secret `SUPABASE_SECRET_KEY` gesetzt ist (wird für das serverseitige Beschreiben von `card_price_cache` über `service_role` benötigt).
3. Vor dem Einspielen der Migrationen bleibt die Sammlungswert-Oberfläche still ausgeblendet (kein Fehler für Nutzer).

## Privatsphäre- und Verlaufsregeln
- **Standard:** `show_collection_value = false` (nur Eigentümer sieht seinen Wert).
- **Öffentlicher Schalter (`Einstellungen → Privatsphäre`):** Fremde Besucher (inkl. Gäste und Follower) erhalten ausschließlich aggregierte Gesamtsummen ihrer jeweils sichtbaren Binder – niemals private Binder, niemals Einzelwerte (`listing_estimated_values`), niemals Top-Karten und niemals den Verlauf.
- **Verlauf:** Nur echte, vollständig bewertete Tages-Snapshots des Eigentümers (`Europe/Berlin`); fehlende Tage erscheinen als Lücken, niemals als `0 €`.
