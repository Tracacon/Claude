# Standnummern New Year Cardshow 3.1.

Im Plan, in der App, im 3D-Rundgang und auf dem Homepage-Planbild stehen fortlaufende Standnummern 1 bis 40 (Weg vom Eingang durch die Halle, siehe `FLOOR_STAND_ORDER` in `src/lib/event-floor-plan.ts`).
Die **interne Nummer** ist die Zeile in Tracacons Händlerliste (Odoo → Dokumente, Tabelle „Händler / Tische / Bezahlt“). Sie bleibt der feste Schlüssel für Buchung, Konten und Datenbank; nur die Anzeige nutzt die neue Nummer (`standLabel`).
Planbild neu erzeugen: `node --experimental-strip-types scripts/hallenplan/planbild.mjs`.

| Interne Nummer | Standnummer im Plan | Händler |
|---|---|---|
| 2 | 5 | Alexander Ro. |
| 3 | 15 | Hooked Cards |
| 4 | 13 | Robin Gi. |
| 5 | 14 | Dejan |
| 6 | 11 | Nick3Corners |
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
