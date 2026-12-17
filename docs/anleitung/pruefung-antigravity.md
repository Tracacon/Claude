# Prüfung Antigravity: Händler-Inventar, Logikprüfung & Händler-Anleitung (Issue #277)

- **Geprüfter Entwurf:** PR #278 (`claude/project-thread-xjv26i`, Commit `24524f7`, Basis `064b3a7`)
- **Geprüft gegen Code-Stand:** `origin/main` Commit `3dfea76` (inkl. PR #275 Maus-Blick & PR #276 Scan-Boni)
- **Umfang:** Nur Prüfung und Dokumentation, kein Code geändert, nichts Öffentliches (`tracacon.de`/Odoo) berührt.
- **Hinweis zu Schaltern & Live-SQL:** Cloudflare-Umgebungsvariablen (`STAND_WERKZEUGE_FUER_ALLE`, `TRACACON_DEALER_PORTAL`, `RUNDGANG_FOTO_TEST`, `SCANNER_FUER_ALLE`) und der Live-Migrationsstand in Supabase sind aus dem Repo nicht ablesbar und bleiben entsprechend markiert.
- **Standnummern-Regel:** In diesem Dokument werden nirgends interne Standnummern genannt (nur Code-Feldnamen wie `stand_nr` vs. `standLabel()`).

---

## Kurzfassung der wichtigsten Funde

Claudes Vorarbeit in `inventar-haendler.md`, `logikpruefung.md` und `haendler.md` ist eine sehr starke Grundlage. Im Abgleich mit dem aktuellen Code auf `main` (`3dfea76`) habe ich **4 sachliche Korrekturen/Aktualisierungen**, **3 aufgelöste „unklar“-Stellen**, **1 Namenskollision in Claudes Wortliste** und **10 neue Logik-Befunde (davon 5 mit Priorität A vor dem 3.1.)** gefunden, besonders im Zusammenspiel **Inserate vs. Shop / Händlerprofil / Etiketten / Sammlungswert**:

1. **[Prio A] Interne Standnummer sichtbar nach QR-Scan:** `dealer_challenge_review` schreibt die interne `stand_nr` in `event_stations.name` — Besucher sehen sie auf `/stationen/<code>`.
2. **[Prio A] Zweimal „Meine Inserate“ mit völlig verschiedenen Seiten:** Im Shop-Tab führt „Meine Inserate“ zu `/profil?tab=inserate` (3er-Raster, nur aktiv/reserviert, Sackgasse bei 0 Einträgen); im Profilmenü führt „Meine Inserate“ zu `/meine-inserate` (Liste mit Sammlung/erledigt/entfernt, ohne Filter, `negotiable={false}` fest codiert).
3. **[Prio A] Doppel-Profil-Falle auf einem Bildschirm:** „Profil bearbeiten“ (oben) und „Shop bearbeiten“ (direkt darunter) speichern in zwei getrennte Tabellen (`profiles` vs. `dealer_profiles`). Bio, Website und Ort existieren doppelt.
4. **[Prio A] Stückpreis vs. Gesamtpreis widersprechen sich bei Menge > 1:** Etiketten/Abbuchen (`SaleForm`) rechnen `price_cents × Menge` (Stückpreis), der Sammlungswert (`get_collection_valuation_data`) zählt `price_cents` unmultipliziert (Gesamtpreis), und im Marktplatz steht nur „Preis (€)“.
5. **[Prio A] Rückkehrende Händler (2. Messe) kommen auf `/haendler` nicht ins Antragsformular:** Wer bereits für eine Messe freigegeben ist, wird auf `/haendler` sofort nach `/profil` umgeleitet.
6. **Namenskollision in Claudes Wortliste (Nr. 1):** `Market.offer` („Angebot“) darf **nicht** in „Art“ umbenannt werden, weil `Market.kind` bereits „Art“ (Einzelkarte/Slab/Sealed/…) heißt — direkt daneben im selben Formular und Filter.

---

## Teil 1: Prüfung von `docs/anleitung/inventar-haendler.md`

### 1.1 Aktualisierungen und sachliche Korrekturen gegen `main` (`3dfea76`)

| Stelle im Inventar | Bisher im Entwurf | Belegter Stand auf `main` (`3dfea76`) |
| --- | --- | --- |
| Abschn. 12 (Scanner, Z. 243) & `logikpruefung.md` Nr. 9 | „100 je Event-Check-in“ | **Veraltet seit PR #276 (`3dfea76`):** Neue Event-Check-ins geben **25 Scans** (Altgutschriften bleiben unverändert). Zusätzlich gibt ein vollständiger Händler-QR-Parcours vor Ort standardmäßig **25 Extra-Scans** (vom Admin unter `/team/haendler-challenge` je Event auf `0–500` einstellbar; `supabase/migrations/20261221130000_scan_boni_event_challenge.sql`, `src/app/[locale]/team/haendler-challenge/bonus-form.tsx`). |
| Abschn. 3 (Standnummern, Z. 128) | „Links (`?stand=`) enthalten immer die interne Nummer.“ | **Nur beim Hallenplan** (`/termine/<id>?stand=<intern>#hallenplan` über `standPath`, `src/components/dealer-profile.tsx:228`, `src/components/event-floor-plan.tsx:297`). Im **3D-Rundgang** (`/termine/<id>/rundgang?stand=<oeffentlich>`) wird dagegen die **öffentliche** Standnummer übergeben und geparst (`src/components/event-floor-plan.tsx:307`, `src/app/[locale]/termine/[id]/rundgang/page.tsx:15`, `public/rundgang-das-k/spiel.v20.js:846-854`). |
| Abschn. 11 (Ansicht wechseln, Z. 233) | „Beispielstand 260 bei DAS K“ | `DEMO_PARTNER = 260` in `src/lib/dealer-demo.ts:9, 37` ist eine **Odoo-Kontakt-ID**, keine Standnummer. |
| `logikpruefung.md` Nr. 18 (Z. 145) | „alle 46 Stände … Von den 46 Planeinträgen haben 5 keinen Odoo-Kontakt“ | `FLOOR_DEALERS` in `src/lib/event-floor-plan.ts:38-84` hat exakt **45 Einträge** (40 mit `odoo`-Kontakt, 5 ohne). |
| Abschn. 10 (3D-Rundgang, Z. 224) | „Händlerstände zeigen Logo, Name, Challenge-Figur, Shop und Anzahl der Inserate“ | Ergänzung: Bei **0 aktiven Inseraten** schaltet der 3D-Rundgang Text und Knopf automatisch auf „Händlerprofil öffnen“ (öffnet Schaufenster `tab=haendler`, `public/rundgang-das-k/staende.v1.js:85-95`). Außerdem gibt es seit PR #273 im Rundgang einen eigenen **Sammelpass** (nur für illustrierte Händlerstände, lokal im Browser, getrennt vom Vor-Ort-QR-Parcours) und seit PR #275 den **Maus-Blick** am Desktop (`public/rundgang-das-k/spiel.v20.js`). |

### 1.2 Aufgelöste „unklar“-Stellen aus dem Code

1. **„eindeutig zugeordnet“ für die Händlerfigur im 3D-Rundgang (`inventar-haendler.md` Z. 226):**
   - **Geklärt** über `src/app/api/rundgang/spieler/route.ts:19-22` + `src/lib/tour-stands.ts:73-76`:
     1. Das Profil muss öffentlich sein (`profile.profile_visibility === "public"`).
     2. Je Stand hat eine freigegebene Challenge-Anmeldung (`stand_nr`) Vorrang vor dem Odoo-Kontakt der Tischbuchung (`odoo_partner_id`).
     3. Ein Konto gilt nur dann als eindeutig zugeordnet, wenn **genau ein Konto** zum Stand passt (`accounts.length === 1`) **und** das Konto insgesamt **genau einem Stand** zugeordnet ist (`own.length === 1`).
   - Im Durable Object (`workers/rundgang-room.js:59-68, 115-120`) wird `X-Tour-Stand` dann vom App-Server übergeben und gewährt Zugang zu den grauen Händlerflächen (`dealerNavigation`) sowie die Offline-Standfigur (`standfigur:<stand>`).

2. **Bleibt der QR-Code einer Händler-Challenge nach einer Änderung gleich? (`logikpruefung.md` Nr. 17):**
   - **Geklärt** über `supabase/migrations/20261213090000_haendler_challenge.sql:182-186, 224-239` und `20261213120000_haendlerkonten.sql:261-269`:
     - **Bei „Angaben ändern“ (`dealer_challenge_apply`):** Der bestehende Eintrag behält seine `station_id`, die Station wird nur vorübergehend `active = false`. Gibt das Team erneut frei (`dealer_challenge_review`), wird **dieselbe Station (`v_station`) wieder aktiviert** → der **bereits gedruckte QR-Code bleibt gültig** (nur der Stationsname wird aktualisiert).
     - **Bei „Teilnahme zurückziehen“ (`dealer_challenge_withdraw`):** Der Eintrag wird gelöscht und die alte Station auf `active = false` gesetzt. Eine spätere Neuanmeldung erzeugt eine **neue Station mit neuem QR-Code** → alte Ausdrucke funktionieren dann nicht mehr.

3. **Zählt per Etikett abgebuchte Ware (`status = 'done'`) weiter im Sammlungswert? (`logikpruefung.md` Teil 5):**
   - **Geklärt** über `supabase/migrations/20261221100000_sammlungswert_haertung.sql:70` (und Eigentümer-Abfrage in `20261221090000_sammlungswert.sql`):
     - Aktueller Sammlungswert und künftige Tages-Snapshots filtern strikt `status in ('collection', 'active', 'reserved')`. Sobald `label_sell` die Menge auf `0` senkt (`status = 'done'`), fällt die verkaufte Ware **sofort aus dem aktuellen Sammlungswert** heraus.
     - Frühere Tages-Snapshots in `collection_value_history` bleiben unverändert erhalten (echter historischer Verlauf). Das Verhalten ist fachlich sinnvoll — problematisch ist dagegen die unterschiedliche Stückpreis-Auslegung (siehe neuer Befund Nr. 34).

### 1.3 Fehlende Funktionsdetails im Händler-Inventar

- **Doppeltes Profil (`profiles` vs. `dealer_profiles`):** Im Profilkopf (`src/components/profile-view.tsx:231-254, 276`) stehen `bio`, `city`, `website`, `website2`, `instagram` aus `/einstellungen/profil` („Profil bearbeiten“). Im Reiter „Shop“ (`src/components/dealer-profile.tsx:112-119, 129`) stehen `shop.about`, `shop.link` aus `/haendler/profil` („Shop bearbeiten“). `city` und `shop_address` aus `dealer_profiles` erscheinen **nicht** im Reiter „Shop“, sondern nur im Hallenplan-Kasten (`src/components/event-floor-plan.tsx:288-289`).
- **Hallenplan bei 0 Inseraten:** `src/lib/stand-infos.ts:75` liefert `shop: { nickname, listings: 0 }`, und `src/components/event-floor-plan.tsx:298-301` rendert auch bei `0` den Primärknopf „Zum Shop in der App“ mit Ziel `/u/<nickname>?tab=inserate` (leere Seite).
- **Vorbelegung ohne Logo:** `src/app/[locale]/haendler/profil/page.tsx:64-74` füllt beim ersten Öffnen `shopName`, `link`, `tcgs` und `products` aus Odoo vor, **nicht** aber `logoUrl` (`shop?.logo ? dealerLogoUrl(shop.logo) : null`), obwohl der Reiter „Shop“ das Odoo-Logo bereits anzeigt (`dealer-profile.tsx:37`).
- **`/meine-inserate` zeigt `negotiable` nicht und behandelt Sammlung wie Inserat:** `src/app/[locale]/meine-inserate/page.tsx:73` übergibt fest `negotiable={false}` an `PriceTag` und zeigt bei Sammlungskarten den `offer`-Wert (z. B. „Tausch“) statt eines klaren Sammlungs-Hinweises.

---

## Teil 2: Prüfung von `docs/anleitung/logikpruefung.md` (Schwerpunkt Inserate vs. Shop)

### 2.1 Wichtige Korrektur zu Claudes Wortliste (Nr. 1)

Claudes Diagnose in Nr. 1 trifft den Kern: „Shop“ und „Angebot“ sind überladen. **Achtung aber beim konkreten Umbennenungsvorschlag:**

- Claude schlägt vor: `Market.offer` / `Listing.offer` („Angebot“ = Verkauf / Tausch / Verschenken) → **„Art“**.
- **Kollision im Code (`messages/de.json`):** `Market.kind` und `Listing.kind` heißen bereits **„Art“** (Werte: Einzelkarte, Slab, Sealed, Lot, Bulk, Zubehör, Sonstiges) und stehen im Marktplatz-Filter und im Inserat-Formular **direkt über** `offer`. Zwei Felder nebeneinander mit dem Namen „Art“ würden neue Verwirrung schaffen.
- **Kollisionsfreie Wortliste (Vorschlag für `de.json` und `en.json`):**
  - **Händlerprofil** = Schaufenster (Reiter „Händlerprofil“ oder „Händler“, Knopf „Händlerprofil bearbeiten“).
  - **Inserat** = einzelne Ware im Marktplatz (nie „Shop“, nie „Angebot“).
  - **Inserate ansehen (N)** = Sprung zu den Inseraten eines Händlers (statt „Zum Shop in der App“).
  - **Sortiment** = Spiele + Warenarten (statt „Was du anbietest“).
  - **Kategorie** (oder weiterhin **Art**) = `kind` (Einzelkarte, Slab, Sealed, Lot, Bulk, Zubehör, Sonstiges).
  - **Verkauf / Tausch** (im Formular) bzw. **Abgabe** / **Angebotsart** (im Filter) = `offer` (Verkaufen, Tauschen, Verkaufen oder Tauschen, Verschenken).
  - **Shop** = nur noch für den externen Online-Shop des Händlers.

### 2.2 Neue Logik-Befunde aus dem Code (Nr. 31 bis Nr. 40)

**31. Interne Standnummer erscheint für Besucher und Team bei der Händler-Challenge.**
- **Beobachtung:** `dealer_challenge_review` (`supabase/migrations/20261213090000_haendler_challenge.sql:228, 233`) schreibt `'Händler-Challenge · Stand ' || d.stand_nr || ' · ' || d.display_name` direkt in `event_stations.name`. `d.stand_nr` ist die **interne** Stand-ID aus `FLOOR_DEALERS`. Auf `/stationen/<code>` (`src/app/[locale]/stationen/[code]/page.tsx:42`) wird `<p className="font-semibold">{s.name}</p>` dem Besucher nach jedem QR-Scan groß angezeigt — direkt über der Challenge-Karte, die denselben Stand mit der **öffentlichen** Laufnummer (`standLabel`) zeigt! Auch unter `/team/stationen` steht beim QR-Ausdruck die interne Nummer.
- **Auswirkung:** Besucher stehen an Stand 1, scannen den QR-Code und lesen eine völlig andere Standnummer. Widerspricht direkt der Regel „nie interne Standnummern zeigen“.
- **Verbesserung:** In `page.tsx:42` (und `/team/stationen`) bei Challenge-Stationen den Namen über `challenge.stand_nr` mit `standLabel(...)` formatieren (sofort ohne SQL möglich!) und mittelfristig den SQL-Trigger/RPC ebenfalls ohne interne Nummer speichern (z. B. ohne Standnummer im Text oder mit Laufnummer).
- **Aufwand:** S (UI-Fix ohne SQL). **Priorität: A** (sonst falsche Standnummern bei jedem QR-Scan am 3.1.).

**32. Zwei verschiedene Stellen heißen „Meine Inserate“ und zeigen unterschiedliche Dinge.**
- **Beobachtung:**
  1. Im Reiter „Shop“ (`src/components/dealer-profile.tsx:128`): Primärknopf **„Meine Inserate“** (`DealerProfile.myShop`) → führt zu `/profil?tab=inserate#profil-inhalt` (3er-Bildraster, nur `active` + `reserved`, Filter Alle/Tausch/Verkauf/Verschenken, **kein** „+ Neues Inserat“-Knopf).
  2. Im Profilmenü (`src/components/user-menu.tsx:155`): Eintrag **„Meine Inserate“** (`Nav.myListings`) → führt zu `/meine-inserate` (Listenansicht mit `collection`, `active`, `reserved`, `done`, `removed`, **kein** Filter, **keine** Suche, **keine** Stückzahl, festes `negotiable={false}`, dafür „+ Neues Inserat“).
- **Auswirkung:** Ein Händler tippt einmal im Profil auf „Meine Inserate“ und sieht 12 Karten, tippt im Menü auf „Meine Inserate“ und sieht plötzlich 80 Einträge inkl. privater Sammlung und erledigter Karten. Im Support am Telefon unmöglich zu unterscheiden.
- **Verbesserung:** Die beiden Ansichten klar trennen und benennen: Profil-Reiter = „Öffentliche Inserate“ (mit „+ Neues Inserat“-Knopf für Eigentümer); `/meine-inserate` = „Inserate verwalten“ (mit Status-Filter und Standardfilter auf „Aktiv & Reserviert“, Sammlung standardmäßig ausgeblendet).
- **Aufwand:** S bis M. **Priorität: A** (Kern des Inserate-vs.-Shop-Chaos).

**33. Doppel-Profil-Falle: „Profil bearbeiten“ und „Shop bearbeiten“ auf derselben Seite.**
- **Beobachtung:** Auf dem eigenen Händlerprofil (`/profil`) stehen direkt übereinander zwei Bearbeiten-Knöpfe:
  - Oben im Profilkopf (`src/components/profile-view.tsx:276`): **„Profil bearbeiten“** → `/einstellungen/profil` (Profilbild, Bio, Ort, Website 1, Website 2, Instagram → Tabelle `profiles`).
  - Direkt darunter im Reiter „Shop“ (`src/components/dealer-profile.tsx:129`): **„Shop bearbeiten“** → `/haendler/profil` (Logo, Shop-Name, Beschreibung, Online-Shop-Link, Ort, Shop-Adresse, Rechnungsdaten, Spiele, Waren → Tabelle `dealer_profiles`).
- **Auswirkung:** Neue Händler tippen ganz oben auf „Profil bearbeiten“, pflegen dort Bio, Ort, Website und Bild ein — und merken nicht, dass ihr Schaufenster, ihr Stand im Hallenplan und der 3D-Rundgang weiterhin leer bleiben (`setupHint` bleibt stehen). Pflegen sie beide Stellen, sehen Besucher zwei verschiedene Bios und zwei verschiedene Website-Links untereinander.
- **Verbesserung:** Kurzfristig: deutlicher Hinweis auf `/einstellungen/profil` für Händler („Deine Stand- und Messeangaben pflegst du unter Händlerprofil bearbeiten“ mit direktem Link) und klare Beschriftung oben („Konto & Bio bearbeiten“) vs. unten („Händlerprofil & Stand bearbeiten“). Langfristig: Ort/Link/Beschreibung nicht doppelt abfragen.
- **Aufwand:** S (Hinweis & Beschriftung). **Priorität: A** (verhindert leere Hallenplan-Einträge vor dem 3.1.).

**34. Widerspruch Stückpreis vs. Gesamtpreis bei Inseraten mit Menge > 1.**
- **Beobachtung:** Im Inserat-Formular heißt das Feld nur `Preis (€)` (`Listing.price`, ohne Hinweis ob Stückpreis oder Gesamtpreis). Zwei Systeme in der App interpretieren `price_cents` entgegengesetzt:
  - **Etiketten / Verkauf scannen** (`src/components/labels/sale-form.tsx:19, 31`): `/** Preis je Stück aus dem Inserat */`, rechnet `listTotal = priceCents * qty`.
  - **Sammlungswert** (`supabase/migrations/20261221100000_sammlungswert_haertung.sql:57` und `src/lib/card-prices-shared.ts`): zählt `price_cents` **ohne** Multiplikation mit `quantity` (Gesamtpreis), während `estimated_value_cents` („pro Stück“) und Cardmarket-Preise mit `quantity` multipliziert werden.
- **Auswirkung:** Stellt ein Händler 10 Booster à 5 € (`quantity = 10`, `price = 5 €`) ein, bucht das Etikett 50 € ab, der Sammlungswert zeigt nur 5 €, und Käufer im Marktplatz wissen nicht, ob 5 € für 1 Stück oder für alle 10 gelten.
- **Verbesserung:** Eindeutige Produktentscheidung („Preis pro Stück“ bei Menge > 1), dann im Formular und in der Marktplatz-Ansicht klar ausweisen („Preis pro Stück (€)“ / „5,00 € / Stück · 10× verfügbar“) und `resolveCollectionItemValue` / SQL angleichen.
- **Aufwand:** S (Text + Klärung) / M (Sammlungswert-SQL angleichen). **Priorität: A** (wenn Etiketten aktiv sind oder Händler Mehrfachmengen einstellen), sonst **B**.

**35. Rückkehrende Händler (bereits für 1 Messe freigegeben) können auf `/haendler` keine 2. Messe beantragen.**
- **Beobachtung:** `src/app/[locale]/haendler/page.tsx:41` prüft `if (!invitedFor && me?.nickname && (await getMyDealerOverview(me)).events.length > 0) redirect({ href: "/profil", locale });`. Sobald ein Händler für mindestens eine (auch vergangene!) Messe freigegeben ist, schickt `/haendler` ihn ohne Umweg zurück aufs Profil. Und im Profil unter „Weitere Messen buchen“ (`src/components/dealer-profile.tsx:263`) führt der Knopf nur zu `/termine/<id>#haendler`, nicht zu `/haendler?messe=<id>`.
- **Auswirkung:** Ein Händler, der für eine weitere Tracacon-Messe einen Tisch bucht (ohne aktives Odoo-Portal), findet keinen Weg zum Antragsformular, solange ihm niemand einen Deep-Link `/haendler?messe=<id>` schickt.
- **Verbesserung:** Auf `/haendler` nur dann automatisch umleiten, wenn kein offener Antrag möglich ist — oder im Reiter „Händlerprofil“ bei weiteren Messen neben „Tisch buchen“ auch „Bereits gebucht? Freigabe anfragen“ → `/haendler?messe=<id>` anbieten.
- **Aufwand:** S. **Priorität: A** (spätestens direkt nach dem 3.1. für die nächste Messe, als kleiner Fix aber jetzt schon sauber).

**36. Hallenplan schickt Besucher bei 0 Inseraten auf eine leere Seite — 3D-Rundgang macht es besser.**
- **Beobachtung:** Im 2D-Hallenplan (`src/components/event-floor-plan.tsx:298-302`) führt der Knopf `toShop` („Zum Shop in der App“) **immer** auf `/u/<nickname>?tab=inserate` — auch wenn `activeInfo.shop.listings === 0`. Besucher landen auf „Keine Inserate“ statt auf dem gepflegten Händler-Schaufenster (`tab=haendler`). Im 3D-Rundgang (`public/rundgang-das-k/staende.v1.js:88-95`) ist genau das bereits sauber gelöst (`offers ? "Shop in der App öffnen" + &tab=inserate : "Händlerprofil öffnen"`).
- **Gegensätzlicher Einstieg:** Vom Marktplatz-Inserat führt der Verkäufer-Link auf `/u/<name>` (= Schaufenster `tab=haendler`, ohne Inserate), vom Hallenplan dagegen auf `?tab=inserate` (= ohne Schaufenster).
- **Verbesserung:** In `event-floor-plan.tsx:298-302` dieselbe Weiche wie im 3D-Rundgang einbauen: bei `listings > 0` → „Inserate ansehen (N)“ (`tab=inserate`), bei `listings === 0` → „Händlerprofil ansehen“ (`tab=haendler`).
- **Aufwand:** S (5 Zeilen). **Priorität: B** (sofort bessere Besuchererfahrung am 3.1.).

**37. Reiter „Inserate“ im eigenen Profil: Sackgasse bei 0 Inseraten, kein Reserviert-Zeichen, keine Stückzahl.**
- **Beobachtung:** In `src/components/profile-view.tsx:379-421` zeigt der Reiter „Inserate“ bei `listings.length === 0` nur Text (`noListingsMe`) ohne „+ Neues Inserat“-Knopf. Bei vorhandenen Inseraten zeigt das 3er-Raster weder die verfügbare Stückzahl (`×5`) noch einen Hinweis auf Status `reserved` (obwohl `reserved` dort mit ausgegeben wird).
- **Verbesserung:** Für `p.is_me` einen Knopf „+ Neues Inserat“ (auch im Leerzustand) sowie im Raster kleine Eck-Hinweise für „Reserviert“ und Menge `> 1`.
- **Aufwand:** S. **Priorität: B**.

**38. Händlerprofil-Vorbelegung übernimmt das Odoo-Logo nicht — obwohl Logo Pflichtfeld ist.**
- **Beobachtung:** Im Reiter „Shop“ sieht ein Händler mit Odoo-Profil bereits sein Logo (`dealer-profile.tsx:37` greift auf `odoo?.logo_url` zurück). Klickt er dann „Shop bearbeiten“ (`/haendler/profil`), lädt `src/app/[locale]/haendler/profil/page.tsx:73` nur `shop?.logo` und lässt `logoUrl` auf `null`. Da ein hochgeladenes Logo Pflicht ist, kann der Händler nicht speichern, ohne das Logo neu herauszusuchen und hochzuladen.
- **Auswirkung:** Unnötige Hürde beim ersten Gestalten („Mein Logo ist doch schon da, warum muss ich es nochmal hochladen?“).
- **Verbesserung:** Klarer Hinweis im Formular („Lade dein Logo einmal direkt für die App hoch“) oder Odoo-Logo als gültigen Startwert zulassen.
- **Aufwand:** S (Hinweis) / M (Übernahme). **Priorität: B**.

**39. „Registrieren“ auf `/haendler` verliert den Rücksprung und `?messe=`.**
- **Beobachtung:** Auf `/haendler` (`src/app/[locale]/haendler/page.tsx:100-101`) läuft „Anmelden“ über `/${locale}/weiter/haendler...` (setzt Rücksprung-Cookie), „Registrieren“ dagegen direkt auf `<Link href="/registrieren">` ohne Rücksprung-Cookie.
- **Auswirkung:** Ein neuer Händler, der über einen Messe-Einladungslink `/haendler?messe=<id>` kommt und sich registriert, verliert die Messe-Vorauswahl.
- **Verbesserung:** Auch „Registrieren“ über `/weiter/haendler...` (mit Ziel Registrierung) führen oder das Ziel als Cookie setzen.
- **Aufwand:** S. **Priorität: B**.

**40. Geteilte Hallenplan-Links enthalten die interne Standnummer (`?stand=<intern>`).**
- **Beobachtung:** `standPath(eventId, activeDealer.nr)` (`src/lib/event-floor-plan.ts:93`, genutzt vom Teilen-Knopf im Hallenplan `event-floor-plan.tsx:297` und von „Mein Stand im Hallenplan“ `dealer-profile.tsx:228`) schreibt die interne `nr` in die sichtbare URL (`?stand=<intern>#hallenplan`), während der 3D-Rundgang (`rundgang/page.tsx:15`) die öffentliche Standnummer nutzt.
- **Auswirkung:** Händler teilen ihren Standlink auf Instagram/WhatsApp und sehen in der URL eine andere Zahl als auf ihrem Stand-Schild.
- **Verbesserung:** Auf Wunsch auch im Hallenplan die öffentliche Standnummer als URL-Parameter akzeptieren/erzeugen (mit Rückwärtskompatibilität für bestehende interne Links oder klarem Parameter).
- **Aufwand:** S. **Priorität: B** (oder C, falls bestehende gedruckte/geteilte Links stabil bleiben müssen).

---

## Teil 3: Verständlichkeits- & Genauigkeitsprüfung von `docs/anleitung/haendler.md`

### 3.1 Konkrete Fehler in Button-Namen und Fakten (müssen korrigiert werden)

| Stelle in `haendler.md` | Aktueller Text | Problem (gegen `messages/de.json` & Code) | Änderungsvorschlag |
| --- | --- | --- | --- |
| Abschn. 5, Tabelle (Z. 92) | `Unten „Markt“` | Der Tab in der unteren Leiste heißt **`Marktplatz`** (`Nav.market`), nicht „Markt“ (`src/components/bottom-nav.tsx:41`). | `Unten „Marktplatz“` |
| Abschn. 13 (Z. 202) | `„Diese Händler stellen sich vor“` | Die Überschrift auf der Terminseite heißt **`„Diese Händler sind dabei“`** (`Events.dealersTitle`). | `„Diese Händler sind dabei“` |
| Abschn. 3, Weg 2 (Z. 40) | `Öffne /haendler (Knopf „Für Händler“ auf tracacon.de).` | `/haendler` ist ein technischer Pfad. Laien wissen nicht, wo sie `/haendler` eintippen sollen. | `Tippe auf tracacon.de auf „Für Händler“ (oder wähle nach der Anmeldung bei „Rolle wählen“ den Punkt „Händler“).` |
| Abschn. 4 (Z. 60–75) | Kein Hinweis auf „Profil bearbeiten“ vs. „Shop bearbeiten“ | Händler sehen ganz oben „Profil bearbeiten“ und pflegen dort Bio/Website statt im Händlerprofil (Befund Nr. 33). | Merkkasten ergänzen: **„Nicht verwechseln:** Ganz oben gibt es *Profil bearbeiten* (für dein normales Mitgliedsprofil). Dein Händler-Schaufenster und deinen Hallenplan-Eintrag pflegst du im Reiter **Shop** über **Shop bearbeiten**.“ |
| Abschn. 4 (Z. 75) | `Beim ersten Mal füllt die App Name, Link, Spiele und Waren aus deinem Profil auf tracacon.de vor.` | Das **Logo** wird dabei **nicht** übernommen, obwohl es Pflichtfeld ist (Befund Nr. 38). | Ergänzen: `Dein Logo musst du beim ersten Mal einmal direkt in der App hochladen.` |
| Abschn. 5 (Z. 98) & Abschn. 6 (Z. 121) | „Meine Inserate“ im Reiter Shop vs. im Profilmenü nicht abgegrenzt | Beide heißen gleich, zeigen aber verschiedene Seiten (Befund Nr. 32). | Kurz erklären: „Im Reiter **Shop** zeigt *Meine Inserate* nur deine aktiven Angebote (so wie Besucher sie sehen). Im **Profilmenü** zeigt *Meine Inserate* deine komplette Liste inkl. Sammlung und erledigter Karten.“ |
| Abschn. 6 (Z. 113) | `Spiel, Art, Preis, Zustand, Sprache, Variante, Fotos (Vorder- und Rückseite).` | Fachwörter `Sealed`, `Graded`, `Bulk`, `Variante` werden nicht kurz erklärt; Fotos sind freiwillig (bei gescannten Karten oft schon Kartenbild da). | `Spiel, Kategorie (z. B. Einzelkarte, geschlossene Packung/Sealed oder gegradete Karte), Preis, Zustand, Sprache und Fotos (freiwillig, empfohlen: Vorder- und Rückseite).` |
| Abschn. 6 (Z. 120) | `Bei Bulk gibst du die Kartenzahl an (bis 100.000).` | „Bulk“ und „bis 100.000“ sind für Einsteiger unnötig technisch. | `Bei größeren Kartenpaketen (Bulk) kannst du einfach die ungefähre Kartenzahl angeben.` |
| Abschn. 7 (Z. 133) | `Die Standnummern sind fortlaufend von 1 bis 45.` | Fest codierte Zahl gilt nur für diese eine Messe (DAS K) und veraltet bei anderen Messen (Regel: keine Zahlen ungeprüft festschreiben). | `Alle Stände im Plan sind fortlaufend nummeriert. Deine genaue Standnummer erfährst du vom Tracacon-Team.` |
| Abschn. 8 (Z. 144 & 159) | Fehlt: Bonus für Besucher (PR #276); Z. 159 klingt vage („kann die Freigabe wegfallen“) | Besucher bekommen vor Ort Extra-Scans bei Abschluss (guter Grund für Händler mitzumachen!). Und bei Ändern fällt die Freigabe **immer** vorübergehend weg, bis das Team erneut bestätigt (QR-Code bleibt dabei aber gleich; nur bei „Zurückziehen“ verfällt er). | Ergänzen: `Besucher bekommen für den Abschluss vor Ort Extra-Scans – das bringt dir mehr Laufkundschaft an den Stand.` Und bei Aufgepasst: `Wenn du deine Anmeldung nach der Freigabe änderst, muss das Team sie kurz neu freigeben (dein QR-Code bleibt dabei derselbe). Nur wenn du auf „Teilnahme zurückziehen“ tippst, wird dein Eintrag samt Bildern gelöscht.` |
| Abschn. 12 (Z. 188–194) | Fehlt: Abgrenzung 3D-Rundgang-Sammelpass vs. Vor-Ort-Challenge | Händler könnten denken, die Online-Stempel im 3D-Rundgang zählen für die Vor-Ort-Challenge. | Satz ergänzen: `Wichtig: Der Sammelpass im 3D-Rundgang ist nur eine Vorschau zum Ausprobieren. Vor Ort zählen ausschließlich die QR-Codes an den Ständen.` |
| Abschn. 14 (Z. 210) | `Scanner (mit Scan-Guthaben, keine Ausnahme für Händler)` | Nach PR #276 gilt: Check-in gibt 25 Scans (nicht mehr 100), Challenge-Abschluss vor Ort gibt Extra-Scans. Hier am besten ohne feste Zahlen auf die Besucher-Anleitung verweisen. | So lassen (ohne feste Zahlen), in `besucher.md` aber auf 25 + Challenge-Bonus abgleichen! |
| Abschn. 4 (Z. 69) | `Link zu eurem Online-Shop (nur mit https)` | „https“ ist ein Fachwort. | `Link zu eurem Online-Shop (z. B. eure Website, Cardmarket, eBay oder Instagram – normale Webadresse reicht)` (Hinweis: `instagram.com/x` ergänzt die App laut Code selbst zu `https://`). |

### 3.2 Weitere Verständlichkeits-Tipps für `haendler.md`

1. **Abschnitt 2 („Zwei Konten“) noch beruhigender formulieren:** Wenn das Händlerportal aktiv ist (`TRACACON_DEALER_PORTAL=active`), widerspricht „Das sind zwei getrennte Konten“ direkt Weg 4 („Händlerbereich per E-Mail-Code“). Besser: Erst wenn der Live-Schalter feststeht, **nur** den tatsächlich aktiven Weg nach vorne stellen, statt 4 parallele Wege aufzuzählen (4 Wege überfordern Einsteiger sofort!).
2. **Schnell-Checkliste am Ende von Abschnitt 4 („Bist du messebereit?“):**
   - [ ] Profil ist auf **Öffentlich** gestellt (sonst bist du im Hallenplan & Rundgang unsichtbar).
   - [ ] Logo, Shop-Name, Beschreibung und Rechnungsangaben gespeichert.
   - [ ] Unter „Für diese Messe anpassen“ eingetragen, was du mitbringst.
   - [ ] Erste Karten als **Inserat** eingestellt und bei „Zum Event mitbringen“ angehakt.
   - [ ] (Optional) Bei der **Händler-Challenge** angemeldet.
3. **Abschnitt 15 (Häufige Fragen) ergänzen um zwei echte Praxisfälle:**
   - **„Ich habe mein Profil oben ausgefüllt, aber im Hallenplan steht nichts.“** → Unterschied *Profil bearbeiten* vs. *Shop bearbeiten* erklären (Befund Nr. 33).
   - **„Ich war schon auf einer Tracacon und habe jetzt wieder einen Tisch gebucht – wie werde ich freigeschaltet?“** → Erklären, wie das Team freigibt (und Hinweis für uns: Befund Nr. 35 beheben).

---

## Teil 4: Gesammelte `FRAGE AN DANI` (für nach 10:00 Uhr)

*(Zusätzlich zu den offenen Fragen aus Claudes `verbesserungsliste.md`: Etiketten an/aus, Händlerportal live ja/nein, Tageslimit 30 / Scan-Guthaben für Händler)*

1. **FRAGE AN DANI (Preis bei Menge > 1, Befund Nr. 34):** Soll das Feld `Preis (€)` bei Inseraten mit mehr als 1 Stück verbindlich **Preis pro Stück** sein (wie beim Etiketten-Verkauf) oder **Gesamtpreis** (wie bisher im Sammlungswert)? Empfehlung: **Preis pro Stück** und klar am Feld + im Marktplatz anschreiben.
2. **FRAGE AN DANI (Wortliste ohne Kollision, zu Nr. 1):** Da „Art“ im Marktplatz bereits für *Einzelkarte / Slab / Sealed / Bulk* belegt ist: Bist du für folgende klare Begriffe einverstanden?
   - **Händlerprofil** (statt Reiter „Shop“)
   - **Inserate** (statt „Shop in der App“ / „Angebote“)
   - **Sortiment** (statt „Was du anbietest“)
   - **Verkauf / Tausch** bzw. **Abgabe** (statt „Angebot“ für die Filteroption Verkauf/Tausch/Verschenken)
3. **FRAGE AN DANI (Doppel-Profil, Befund Nr. 33):** Soll ein Händler künftig weiter zwei getrennte Profil-Formulare haben (*Profil bearbeiten* für Privat-Bio + *Shop bearbeiten* für Messe-Schaufenster) oder reicht vor dem 3.1. ein klarer Hinweis-Kasten und danach eine Zusammenführung?
4. **FRAGE AN DANI (Hallenplan-Link & QR-Stationsname, Befunde Nr. 31 & 40):** Darf der Stationsname bei der Händler-Challenge sofort auf die **öffentliche** Standnummer umgestellt werden (Befund Nr. 31, ohne SQL in der Anzeige lösbar), und sollen geteilte Hallenplan-Links (`?stand=`) ebenfalls die öffentliche Standnummer nutzen?
5. **FRAGE AN DANI (Live-Status für die Händler-Anleitung):** Welche der 4 Zugangswege in Abschnitt 3 sind am 3.1. wirklich aktiv (klassisches Team-Freigeben vs. Odoo-Händlerportal per E-Mail-Code)? Dann streichen wir die inaktiven Wege aus der Händler-Anleitung, damit kein Händler verwirrt wird.

---

## Teil 5: Gegenlesen von Dot (PR #279: `erklaerseite.md` & `pruefung-dot.md`)

Gelesen: `chatgpt/besucher-erklaerseite-277` (`docs/anleitung/erklaerseite.md` und `docs/anleitung/pruefung-dot.md`). Aufbau (4 klare Einstiegsziele, kurze Abschnitte, Gastlinks) und der Abgleich gegen `3dfea76` (Scan-Boni 25 + Challenge-Bonus, Messepass-Weg, Rundgang mit Maus-Blick) sind stark. Folgende 5 konkrete Korrekturen empfehle ich vor der Zusammenführung:

1. **Markenschreibweise in `erklaerseite.md` (Z. 1 & Z. 68):** `# TRACACON App: So geht’s` und `Nach Freigabe durch TRACACON` → laut Vorgabe immer **„Tracacon“** und **„Tracacon App“** (nicht komplett großgeschrieben).
2. **Sachkorrektur zu „lose Karten“ beim Sammlungswert (`pruefung-dot.md` Z. 100):** Dort steht *„lose Karten und private Binder fließen in diese Ansicht nicht ein“*. Im Code (`supabase/migrations/20261127230000_binder.sql:156`, `binder_visible(p_binder)` beginnt mit `select p_binder is null or ...`; `src/components/collection/collection-value-card.tsx:308`) gilt aber: **Lose Karten („Ohne Binder“, `binder_id IS NULL`) fließen sehr wohl mit ein**, solange das Profil sichtbar ist! Nur **private Binder** (bzw. „Nur Follower“-Binder für Fremde) werden ausgeschlossen. Formulierungsvorschlag: *„Wenn du es freigibst, sehen andere die Gesamtsumme sowie die Summen sichtbarer Binder und loser Karten („Ohne Binder“). Private Binder, Einzelwerte und Verlauf bleiben immer privat.“*
3. **Doppelter Satz in `erklaerseite.md` (Z. 29):** *„Wenn der Rundgang eine Figur anbietet, kannst du sie in der Vorschau ansehen und übernehmen. Wenn der Rundgang dir ‚Meine Figur‘ anbietet, kannst du dort eine Figur auswählen oder über die Foto-Funktion erstellen.“* → Beide Sätze sagen fast dasselbe; zusammenziehen zu einem Satz: *„Über ‚Meine Figur‘ kannst du eine Figur auswählen (oder, wenn angeboten, per Foto erstellen), in der Vorschau prüfen und übernehmen.“*
4. **Händler-Abschnitt in `erklaerseite.md` (Z. 69):** *„Über **Meine Inserate** stellst du einzelne Produkte ein.“* → Vorsicht wegen unseres Befunds Nr. 32: Der Knopf „Meine Inserate“ im Reiter **Shop** führt zu `/profil?tab=inserate`, wo es **keinen** „+ Neues Inserat“-Knopf gibt! Besser klar schreiben: *„Über **+ → Inserat** (oder im Profilmenü unter **Meine Inserate**) stellst du einzelne Produkte ein.“* Und einen kurzen Satz ergänzen: *„Lass dein Profil als Händler öffentlich – sonst bist du im Hallenplan und 3D-Rundgang nicht sichtbar.“*
5. **App-Domain in den Links von `erklaerseite.md`:** Die Entwurfslinks zeigen direkt auf `https://tracacon-app.sm-f98.workers.dev/de/...` (während der Einstieg auf `https://www.tracacon.de/app` zeigt). Vor einer Veröffentlichung nach dem 3.1. mit Dani abstimmen, ob feste `workers.dev`-Links oder eine eigene App-Domain / Weiterleitung genutzt werden sollen.
   - **FRAGE AN DANI (App-Links auf der Erklärseite):** Sollen die Direktlinks auf der neuen Erklärseite auf `tracacon-app.sm-f98.workers.dev` zeigen oder bekommen sie vorher eine eigene Adresse unter `tracacon.de`?

Antigravity
