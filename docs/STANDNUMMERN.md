# Standnummern New Year Cardshow 3.1.

Im Plan, in der App, im 3D-Rundgang und auf dem Homepage-Planbild stehen fortlaufende Standnummern 1 bis 43 (zeilenweise wie beim Lesen, von links nach rechts und oben nach unten: erst linke Wand, dann der linke/mittlere Block, dann der rechte Teil; siehe `FLOOR_STAND_ORDER` in `src/lib/event-floor-plan.ts`).
Die **interne Nummer** ist der stabile Planschlüssel. Für die bisherigen Händler entspricht sie der Zeile in der Odoo-Datei „Händlerliste 01.03.“. Die zusätzlichen IDs 42, 43 und 44 vor einer Kontoverknüpfung gesondert mit den Buchungen abgleichen. Nur die Anzeige nutzt die neue Nummer. Die vor #211 vorbereitete Reihenfolge und der Entwurf #210 sind überholt.

Über die Standkarte im Hallenplan lässt sich ein Link teilen. Der Parameter `stand` enthält immer die interne ID. So führt `?stand=42#hallenplan` zu Ahmet Is. an Stand 27 und `?stand=34#hallenplan` zu About Mew an Stand 6. Michael Be. hat jetzt das Schild 42. Die Links mit Odoo-Partnernummern zu befüllen wäre falsch.

TRACACON (12) und Nick’s Three Corners (13) haben jeweils zwei Tische an der Trade Area. Dort bleibt ein Tisch frei. Franken Cards (4) steht gegenüber den WCs. Ahmet Is. (27) hat zwei Tische.
Planbild neu erzeugen: `node --experimental-strip-types scripts/hallenplan/planbild.mjs`.

| Interne Nummer | Standnummer im Plan | Händler |
|---|---|---|
| 33 | 1 | Game-Shop |
| 7 | 2 | Tayfun |
| 18 | 3 | Reiskanzler |
| 43 | 4 | Franken Cards |
| 19 | 5 | 7-Eleven Games |
| 34 | 6 | About Mew |
| 31 | 7 | CardToon |
| 2 | 8 | Alexander Ro. |
| 9 | 9 | Schwaben TCG |
| 40 | 10 | Atelier Love Murrat |
| 35 | 11 | Strongvision |
| 44 | 12 | TRACACON |
| 6 | 13 | Nick's Three Corners |
| 17 | 14 | Theodoros Pa. |
| 4 | 15 | Robin Gi. |
| 5 | 16 | Dejan |
| 3 | 17 | Hooked Cards |
| 37 | 18 | Dream Cards |
| 10 | 19 | Tobis Pokémon Shop |
| 24 | 20 | Verleihnix |
| 21 | 21 | Slabline |
| 27 | 22 | Nick Kö. |
| 12 | 23 | RoCollector |
| 8 | 24 | Pascal Be. |
| 36 | 25 | Hey, Tze! |
| 30 | 26 | Pokémago & DOCA CARDS |
| 42 | 27 | Ahmet Is. |
| 25 | 28 | Poke J J J |
| 14 | 29 | Pierre Kü. |
| 29 | 30 | BeNguyen |
| 13 | 31 | Emre Er. |
| 11 | 32 | Theo Ge. |
| 15 | 33 | ZensMansion |
| 16 | 34 | Daniel Sw. |
| 23 | 35 | Devid De. |
| 26 | 36 | Ignazio Ba. |
| 28 | 37 | CardStorage |
| 32 | 38 | Luke |
| 38 | 39 | Mirco La. |
| 39 | 40 | Manuel Ha. |
| 41 | 41 | Patriks Trödelladen |
| 20 | 42 | Michael Be. |
| 22 | 43 | Tims Pokéladen |
