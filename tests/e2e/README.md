# Oberflächentest (Browser)

`flow.py` testet Phase 1 in Chrome (Anmeldung, Begrüßung, Profil, Verwaltung, Sprache, Abmelden, Konto löschen). `marketplace_flow.py` testet Phase 2 (Inserate mit Fotos, Suche, Melden, Moderation, Bearbeiten, Löschen). `chat_flow.py` testet Phase 3 mit zwei Personen (Nachrichten, Ungelesen, Melden, Blockieren, Ausblenden). Weitere Flows: `social_flow.py`, `events_flow.py`, `feed_flow.py`, `feedback_flow.py`, `instagram_flow.py`, `search_flow.py`, `scan_flow.py`, `bulk_flow.py`, `dealer_fair_flow.py` (Händler vor der Messe: „Meine Inserate“, Inserat-Limit, weitere Messe beantragen; braucht die Odoo-Variablen unten), `labels_flow.py` (QR-Etiketten: Vorschau, PDF, Scan mit nachgestellter Kamera, Abbuchen, Verkaufsliste; braucht Pillow). `marketplace_flow.py` und `chat_flow.py` brauchen Pillow (`pip install pillow`).

Supabase wird dabei durch `mock_supabase.py` ersetzt (gültiger Code: `123456`, erster Nutzer wird Admin). Die echten Zugriffsregeln der Datenbank prüft `tests/db` gegen Postgres.

```bash
pip install playwright           # Chrome muss installiert sein (CHROME_PATH)
python3 tests/e2e/mock_supabase.py 54321 &
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=test npm run build
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=test npx next start -p 3005 &
python3 tests/e2e/flow.py http://127.0.0.1:3005 ./screenshots
```

`events_flow.py` (Termine aus Odoo) und `instagram_flow.py` brauchen zusätzlich die Server-Variablen, die der Testserver nachbildet (Werte aus `mock_supabase.py`). Mit ihnen laufen auch alle anderen Flows:

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=test SUPABASE_SECRET_KEY=sb_secret_test \
  ODOO_URL=http://127.0.0.1:54321 ODOO_API_KEY=odoo-test-key ODOO_PUBLIC_URL=https://www.tracacon.de \
  INSTAGRAM_TOKEN=ig-test-token INSTAGRAM_API_URL=http://127.0.0.1:54321 INSTAGRAM_FB_API_URL=http://127.0.0.1:54321 \
  npx next start -p 3005 &
```

`card_editor_flow.py` prüft Binder → Karte bearbeiten → Abbrechen/Speichern im Browser bei 320, 390 und 1280 px. Es braucht nur den lokalen Supabase-Mock, keine Scanner- oder Odoo-Konfiguration. Der Test startet mit einem frischen Mock.

`bot_check_flow.py` (Schutz vor Bots) braucht den Testserver mit `MOCK_CAPTCHA=1` und die App mit `TURNSTILE_SITE_KEY=test`; das Skript von Cloudflare wird im Browser nachgestellt.

Vor jedem Flow `mock_supabase.py` neu starten (er hält alles im Speicher).

Im Cloudflare-Simulator (empfohlen, deckt Fehler des Adapters auf):

```bash
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=test npx opennextjs-cloudflare build
# global_fetch_strictly_public verbietet Anfragen an 127.0.0.1, daher lokal ohne diese Einstellung:
sed 's/, "global_fetch_strictly_public"//' wrangler.jsonc > wrangler.local.jsonc
npx wrangler dev -c wrangler.local.jsonc --port 8787 &
python3 tests/e2e/flow.py http://127.0.0.1:8787
# Testserver neu starten, dann:
python3 tests/e2e/marketplace_flow.py http://127.0.0.1:8787
# Testserver neu starten, dann:
python3 tests/e2e/chat_flow.py http://127.0.0.1:8787
# Testserver neu starten, dann:
python3 tests/e2e/social_flow.py http://127.0.0.1:8787
```

Kartenscanner (ohne Bilderkennung und ohne Internet: die gelesene Karte kommt aus `CARD_SCAN_TEST_READING`, die Kartendatenbank ersetzt `tcgdex_mock.py`):

```bash
python3 tests/e2e/tcgdex_mock.py 54400 &
TCGDEX_API_URL=http://127.0.0.1:54400 CARD_SCAN_TEST_READING='{"name":"Zobiris","name_en":"Sableye","language":"de","set_code":"DLR","number":"060/103"}' \
  NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=test npx next start -p 3005 &
python3 tests/e2e/scan_flow.py http://127.0.0.1:3005
```

Kamera im Preis-Check (gleicher Server wie `scan_flow.py`, frischer Testserver): `python3 tests/e2e/price_camera_flow.py http://localhost:3005` prüft Sofortstart, nur eine Kamera-Anfrage für mehrere Karten und das Ausschalten beim Verlassen.

Kleine Fehler (Passwort zurücksetzen, Marktplatz, Drucken): `python3 tests/e2e/kleine_fehler_flow.py http://localhost:3005`

Warteplatz ohne klare Antwort: `python3 tests/e2e/ausgabe_unklar_flow.py http://localhost:3005` (Testserver `desk_wait_mock.py`; für den Einlass `kasse_audit_mock.py` und Zusatz `einlass`)

Kasse nach Netzabbruch (Testserver `kasse_audit_mock.py` mit `KASSE_AUDIT_PHASE_FILE`): `python3 tests/e2e/kasse_retry_flow.py http://localhost:3005`

Fehlende Texte im Browser (alle Seiten samt Team): `python3 tests/e2e/browser_texte_flow.py http://localhost:3005`

Binder-Seite bei schlechtem Netz (gleicher Server, frischer Testserver): `python3 tests/e2e/page_scan_flow.py http://localhost:3005`

Preis im Schnellmenü des Binders (frischer Testserver): `python3 tests/e2e/quick_price_flow.py http://localhost:3005`

Eingabezeilen über der unteren Leiste (frischer Testserver): `python3 tests/e2e/bottom_bar_flow.py http://localhost:3005`

Angefangene Eingaben bleiben erhalten (frischer Testserver): `python3 tests/e2e/draft_flow.py http://localhost:3005`

Slabs im Preis-Check (Server wie `scan_flow.py`, frischer Testserver, zusätzlich `CARD_SCAN_TEST_SLAB='{"company":"PSA","grade":"10","cert":"81234567","name":"SABLEYE","number":"060"}'`): `python3 tests/e2e/slab_flow.py http://localhost:3005 [screenshot-ordner]`

Preis-Check ohne Konto (Server wie beim nächsten Block, zusätzlich `SUPABASE_SECRET_KEY=sb_secret_test`): `python3 tests/e2e/guest_scan_flow.py http://localhost:3005`

Schneller anmelden (Testserver neu starten): `python3 tests/e2e/login_flow.py http://localhost:3005 [screenshot-ordner]` prüft das Passwortfeld mit Auge und den Weg ohne Rollen-Frage.

Preis-Check mit One Piece (Testserver neu starten, zusätzlich mit der Katalogkarte `Verweis|Set|Nummer|Name|Sprache`):

```bash
CARD_SCAN_TEST_ONEPIECE='optcg:OP01-023|OP-01|OP01-023|Marco|en' TCGDEX_API_URL=http://127.0.0.1:54400 CARD_SCAN_TEST_READING='{"name":"Zobiris","name_en":"Sableye","language":"de","set_code":"DLR","number":"060/103"}' \
  NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=test npx next start -p 3005 &
python3 tests/e2e/scan_price_onepiece.py http://127.0.0.1:3005
```

Weniger Umwege (App mit `SUPABASE_SECRET_KEY=sb_secret_test VAPID_PRIVATE_KEY=test`): `python3 tests/e2e/shortcuts_flow.py http://localhost:3005 [screenshot-ordner]` prüft das „+“-Menü, „Später“ und die Umschalter im Profilmenü.

Karten ohne Binder einsortieren (Testserver vor jedem Gerät neu starten): `python3 tests/e2e/binder_move_flow.py http://localhost:3005 pc|android|iphone [screenshot-ordner]`

Zurück an dieselbe Stelle (Testserver neu starten): `python3 tests/e2e/scroll_back_flow.py http://localhost:3005` prüft am Handy und am Computer, dass Zurück und Neuladen die Stelle behalten, neue Seiten oben beginnen und der Startfeed nachgeladene Beiträge behält.
