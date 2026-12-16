# Sammlungswert (Rollout- und Betriebsanleitung)

Der geschätzte Sammlungswert zeigt Sammlern im Profil-Reiter **„Sammlung“** den geschätzten Gesamtwert ihrer Sammlung, die Aufteilung nach Bindern, ihre wertvollsten Karten und eine private Verlaufskurve. Standardmäßig sieht ausschließlich der Eigentümer seinen Sammlungswert (`profiles.show_collection_value = false`).

## Bewertungslogik
1. **Aktives oder reserviertes Verkaufsinserat** (`status in ('active', 'reserved')`, `offer in ('sell', 'sell_or_trade')`, `price_cents > 0`): zählt mit dem eingetragenen Inseratspreis (keine Doppelmultiplikation bei Stückzahl > 1; „Zu verschenken“ zählt nie als Verkaufspreis).
2. **Eigener Schätzwert pro Stück** (`listing_estimated_values`, strikt privat, nicht in `listings`): `estimated_value_cents × Stückzahl` für Sonderfälle (PSA/Grading, One Piece, Japanisch, 1. Edition, Ausreißer).
3. **Cardmarket-Richtwert** (`card_price_cache`, nur durch `service_role` beschreibbar): `trend → avg30 → avg7 → avg1` × Stückzahl. Das ungefilterte niedrigste Angebot (`low`) wird nie verwendet; fehlende Reverse-Holo-Daten fallen nicht auf den Normalpreis zurück.
4. **Sonst unbewertet** (transparent ausgewiesen).

## Verbindlicher atomarer SQL-Rollout

> **Wichtig:** Keine der vier Dateien enthält eigene `BEGIN`/`COMMIT`-Blöcke. Drei bzw. vier getrennte, unmittelbar aufeinanderfolgende SQL-Läufe sind **nicht gleichwertig**, weil zwischen den Commits der alte, zu offene Zwischenzustand aus `20261221090000` sichtbar wäre (Spalte `listings.estimated_value_cents`, alte Snapshot-RPC, `authenticated`-Schreibrecht auf `upsert_card_price_cache`).
> **Auf einer bereits vollständig migrierten Datenbank darf die Altkette ab `20261221090000` niemals erneut gestartet werden.**

### Schritt 1: Vorabprüfung (nur lesend – bestimmt den Zustand der DB)

```sql
select
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'show_collection_value'
  ) as hat_090000_basis,
  exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'listing_estimated_values'
  ) as hat_110000_sicherheit,
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'listings' and column_name = 'estimated_value_cents'
  ) as hat_alte_spalte,
  exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'record_collection_value_snapshot'
  ) as hat_alte_rpc,
  coalesce((
    select pg_get_functiondef(p.oid) not like '%binder_visible%'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'get_collection_valuation_data'
    limit 1
  ), false) as hat_120000_enges_aggregat;
```

### Schritt 2: Genau den passenden Pfad ausführen

- **Fall A – Frisch (`hat_090000_basis = false`) oder teilmigriert ohne `110000` (`hat_110000_sicherheit = false` oder `hat_alte_spalte = true` oder `hat_alte_rpc = true`):**  
  **Zwingend in einem einzigen SQL-Editor-Lauf innerhalb einer gemeinsamen Transaktion** ausführen:
  ```sql
  BEGIN;
  -- 1) Inhalt von supabase/migrations/20261221090000_sammlungswert.sql
  -- 2) Inhalt von supabase/migrations/20261221100000_sammlungswert_haertung.sql
  -- 3) Inhalt von supabase/migrations/20261221110000_sammlungswert_sicherheit.sql
  -- 4) Inhalt von supabase/migrations/20261221120000_sammlungswert_oeffentliche_summe.sql
  COMMIT;
  ```
  Direkte Dateilinks:
  1. [20261221090000_sammlungswert.sql](../supabase/migrations/20261221090000_sammlungswert.sql)
  2. [20261221100000_sammlungswert_haertung.sql](../supabase/migrations/20261221100000_sammlungswert_haertung.sql)
  3. [20261221110000_sammlungswert_sicherheit.sql](../supabase/migrations/20261221110000_sammlungswert_sicherheit.sql)
  4. [20261221120000_sammlungswert_oeffentliche_summe.sql](../supabase/migrations/20261221120000_sammlungswert_oeffentliche_summe.sql)

- **Fall B – `110000` bereits vollständig aktiv (`hat_110000_sicherheit = true`, `hat_alte_spalte = false`, `hat_alte_rpc = false`), aber `hat_120000_enges_aggregat = false`:**  
  **Kein Altketten-Neulauf!** Ausschließlich die Nachfolge-Migration in einer eigenen Transaktion einspielen:
  ```sql
  BEGIN;
  -- Inhalt von supabase/migrations/20261221120000_sammlungswert_oeffentliche_summe.sql
  COMMIT;
  ```
  Direkter Dateilink: [20261221120000_sammlungswert_oeffentliche_summe.sql](../supabase/migrations/20261221120000_sammlungswert_oeffentliche_summe.sql)

- **Fall C – Bereits vollständig migriert (alle Endwerte grün inkl. `hat_120000_enges_aggregat = true`):**  
  **Nichts ausführen** – insbesondere niemals `20261221090000_sammlungswert.sql` erneut starten.

### Schritt 3: Verbindliche Nachprüfung direkt nach dem Einspielen (nur lesend)

1. Sicherheits- und Rechteprüfung im Supabase SQL Editor ausführen:
   ```sql
   select
     not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'listings' and column_name = 'estimated_value_cents'
     ) as alte_spalte_entfernt,
     not exists (
       select 1 from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'record_collection_value_snapshot'
     ) as alte_rpc_entfernt,
     exists (
       select 1 from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'upsert_card_price_cache'
         and not has_function_privilege('public', p.oid, 'EXECUTE')
         and not has_function_privilege('anon', p.oid, 'EXECUTE')
         and not has_function_privilege('authenticated', p.oid, 'EXECUTE')
         and has_function_privilege('service_role', p.oid, 'EXECUTE')
     ) as cache_nur_service_role,
     exists (
       select 1 from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'get_collection_valuation_data'
         and pg_get_functiondef(p.oid) not like '%binder_visible%'
     ) as enges_oeffentliches_aggregat;
   ```
   **Alle vier Spalten müssen `true` sein.**
2. Gesamtprüfung [supabase/pruefen/fehlende-teile.sql](../supabase/pruefen/fehlende-teile.sql) ausführen → keine Sammlungswert-Zeilen (`20261221...`) im Ergebnis.
3. Prüfen, dass in Cloudflare das Secret `SUPABASE_SECRET_KEY` gesetzt ist (wird für das serverseitige Beschreiben von `card_price_cache` über `service_role` benötigt).
4. Vor dem Einspielen der Migrationen bleibt die Sammlungswert-Oberfläche still ausgeblendet (kein Fehler für Nutzer).

## Privatsphäre- und Verlaufsregeln
- **Standard:** `show_collection_value = false` (nur Eigentümer sieht seinen Wert).
- **Öffentlicher Schalter (`Einstellungen → Privatsphäre`):** Fremde Besucher (Gäste, angemeldete Mitglieder, Follower und auch fremde Team-/Admin-Konten ohne Eigentümer- bzw. Follower-Status) erhalten ausschließlich aggregierte Summen aus explizit sichtbaren Bindern (`public` bzw. `followers` bei akzeptiertem Follow) – niemals lose Karten ohne Binder, niemals private Binder, niemals Einzelwerte (`listing_estimated_values`), niemals Top-Karten und niemals den Verlauf. Blockierte Nutzer sind ausgeschlossen.
- **Verlauf:** Nur echte Tages-Snapshots des Eigentümers (`Europe/Berlin`, keine 0-€-Punkte bei 0 Abdeckung; fehlende Tage erscheinen als Lücken, niemals als `0 €`). Tagespunkte mit teilweiser Abdeckung (`0 < valued_count < card_count`) sind möglich; eine Gewinn-/Verlust-Rendite (`+… € / %`) wird jedoch ausschließlich angezeigt, wenn im gewählten Zeitraum weder die Bewertungsgrundlage (`basis_hash` / Kartenanzahl) geändert wurde noch eine Bewertungslücke (`valued_count < card_count`) vorliegt.
