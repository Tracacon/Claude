# Standnummern New Year Cardshow · 3. Januar 2027

Im Hallenplan der App und im 3D-Rundgang stehen die öffentlichen Standnummern **1 bis 43** (siehe `FLOOR_STAND_ORDER` in `src/lib/event-floor-plan.ts`). Die bisherigen Nummern 1–40 sind unverändert. Damit sind keine Änderungen an QR-Codes, Links oder Buchungen verbunden.

## Bestehende Zuordnung zur Odoo-Liste

In Odoo unter „Dokumente“ nach „01.03. Händlerliste“ suchen. Die Bezeichnung ist missverständlich; diese Liste gehört zur Messe am 3. Januar. Links in der App verwenden die interne Plan-ID und nicht die sichtbare Standnummer, etwa `stand=34` für Stand 4. In der folgenden Bestandsliste entspricht die interne Nummer der Odoo-Zeile.

| Interne Nummer | Standnummer im Plan | Händler |
|---|---|---|
| 2 | 5 | Alexander Ro. |
| 3 | 15 | Hooked Cards |
| 4 | 13 | Robin Gi. |
| 5 | 14 | Dejan |
| 6 | 11 | Nick’s Three Corners |
| 7 | 6 | Tayfun |
| 8 | 22 | Pascal Be. |
| 9 | 9 | Schwaben TCG |
| 10 | 17 | Tobis Pokémon Shop |
| 11 | 23 | Theo Ge. |
| 12 | 21 | RoCollector |
| 13 | 25 | Emre Er. |
| 14 | 24 | Pierre Kü. |
| 15 | 30 | ZensMansion |
| 16 | 31 | Daniel Sw. |
| 17 | 12 | Theodoros Pa. |
| 18 | 7 | Reiskanzler |
| 19 | 2 | 7-Eleven Games |
| 20 | 39 | Michael Be. |
| 21 | 19 | Slabline |
| 22 | 40 | Tims Pokéladen |
| 23 | 32 | Devid De. |
| 24 | 16 | Verleihnix |
| 25 | 27 | Poke J J J |
| 26 | 33 | Ignazio Ba. |
| 27 | 20 | Nick Kö. |
| 28 | 34 | CardStorage |
| 29 | 26 | BeNguyen |
| 30 | 28 | Pokémago & DOCA CARDS |
| 31 | 8 | CardToon |
| 32 | 36 | Luke |
| 33 | 1 | Game-Shop |
| 34 | 4 | About Mew |
| 35 | 3 | Strongvision |
| 36 | 29 | Hey, Tze! |
| 37 | 18 | Dream Cards |
| 38 | 37 | Mirco La. |
| 39 | 35 | Manuel Ha. |
| 40 | 10 | Atelier Love Murrat |
| 41 | 38 | Patriks Trödelladen |

## Ergänzungen zum aktualisierten Hallenplan

Die internen IDs in dieser Tabelle sind **Plan-IDs**, noch keine bestätigten Zeilen der Odoo-Liste.

| Öffentliche Standnummer | Interne Plan-ID | Stand und Lage |
|---|---|---|
| 41 | 44 | TRACACON: zwei türkis markierte Tische an der Trade Area |
| 42 | 42 | Zwei Tische. Händlername noch nicht bestätigt. |
| 43 | 43 | Franken Cards: zwei Tische gegenüber den WCs, am früheren Platz von Nick’s Three Corners |

**Stand 11 · Nick’s Three Corners (interne Nummer 6):** zwei Tische an der Trade Area neben TRACACON. Daneben bleibt ein Tisch frei, ohne Standnummer.

Planbild neu erzeugen: `node --experimental-strip-types scripts/hallenplan/planbild.mjs`.
