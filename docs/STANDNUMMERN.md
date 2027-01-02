# Standnummern New Year Cardshow 3.1.

Im Plan, in der App, im 3D-Rundgang und auf dem Homepage-Planbild stehen fortlaufende Standnummern 1 bis 46 (zeilenweise wie beim Lesen, von links nach rechts und oben nach unten: erst linke Wand, dann der linke/mittlere Block, dann der rechte Teil; siehe `FLOOR_STAND_ORDER` in `src/lib/event-floor-plan.ts`).
Die **interne Nummer** ist der stabile Planschlüssel. Für die bisherigen Händler entspricht sie der Zeile in der Odoo-Datei „Händlerliste 01.03.“. Interne Nummern 43 bis 45 (Emre Il., Sabrinas Poke-Lädle, Robin St.) und 47 (TRACACON) entsprechen den Zeilen der Odoo-Liste, 46 bezeichnet den neu eingetragenen Stand rechts im Festsaal (finaler Aufbauplan 01.01., Blätter 4–6). Nur die Anzeige nutzt die neue Nummer. Die vor #211 vorbereitete Reihenfolge und der Entwurf #210 sind überholt.

Über die Standkarte im Hallenplan lässt sich ein Link teilen. Der Parameter `stand` enthält immer die interne ID. So führt `?stand=42#hallenplan` zu Ahmet Is. an Stand 28 und `?stand=34#hallenplan` zu About Mew an Stand 6. Michael Be. hat jetzt das Schild 44. Die Links mit Odoo-Partnernummern zu befüllen wäre falsch.

Maximilian Sc. (12; zuvor TRACACON) und Nick 3 Corners (13) haben jeweils zwei Tische an der Trade Area, Robin Gi. einen. Stand 46 hat zwei Tische (senkrecht und schräg darüber); Stand 2 (interne Nr. 7) hat jetzt zwei Tische in L-Form. Der Veranstalter hat den Kurznamen Burak Ko. für Stand 46 bestätigt; keine Odoo-ID oder Logo-Zuordnung ohne eindeutige Quelle. Am 19.12. haben Dejan (jetzt 45) und Tims Pokéladen die Plätze getauscht, beide mit zwei Tischen. Tims Pokéladen heißt neu „Franken Cards“ (jetzt 17, Odoo-Kontakt 390; der alte Kontakt 335 „Franken Cards“ hat keine Buchung). Das alte Logo „Tims Pokémon Laden“ wurde entfernt, ein neues Franken-Cards-Logo steht noch aus. Ahmet Is. (28) hat zwei Tische.
Am 02.01.2027 bestätigte der Veranstalter die Nachbesetzung: Danijel Be. (26, interne Nr. 36, ein Tisch) und Maximilian Sc. (12, interne Nr. 47, zwei Tische). Keine alten Logo- oder Profilzuordnungen übernehmen; Tischgeometrie unverändert.
Planbild neu erzeugen: `node --experimental-strip-types scripts/hallenplan/planbild.mjs`.

| Interne Nummer | Standnummer im Plan | Händler |
|---|---|---|
| 33 | 1 | Game-Shop |
| 7 | 2 | Tayfun |
| 18 | 3 | Reiskanzler |
| 11 | 4 | Theo Ge. |
| 19 | 5 | 7-Eleven Games |
| 34 | 6 | About Mew |
| 31 | 7 | CardToon |
| 2 | 8 | Alexander Ro. |
| 9 | 9 | Schwaben TCG |
| 40 | 10 | Atelier Love Murrat |
| 35 | 11 | Strongvision |
| 47 | 12 | Maximilian Sc. |
| 6 | 13 | Nick 3 Corners |
| 4 | 14 | Robin Gi. |
| 17 | 15 | Theodoros Pa. |
| 43 | 16 | Emre Il. |
| 5 | 17 | Franken Cards |
| 3 | 18 | Hooked Cards |
| 37 | 19 | Dream Cards |
| 10 | 20 | Tobis Pokémon Shop |
| 24 | 21 | Verleihnix |
| 21 | 22 | Slabline |
| 27 | 23 | Nick Kö. |
| 12 | 24 | RoCollector |
| 8 | 25 | Pascal Be. |
| 36 | 26 | Danijel Be. |
| 30 | 27 | Pokémago & DOCA CARDS |
| 42 | 28 | Ahmet Is. |
| 25 | 29 | Poke J J J |
| 14 | 30 | Pierre Kü. |
| 29 | 31 | BeNguyen |
| 13 | 32 | Emre Er. |
| 45 | 33 | Robin St. |
| 44 | 34 | Sabrinas Poke-Lädle |
| 15 | 35 | ZensMansion |
| 16 | 36 | Daniel Sw. |
| 23 | 37 | Devid De. |
| 26 | 38 | Ignazio Ba. |
| 28 | 39 | CardStorage |
| 32 | 40 | Luke |
| 38 | 41 | Mirco La. |
| 39 | 42 | Manuel Ha. |
| 41 | 43 | Patriks Trödelladen |
| 20 | 44 | Michael Be. |
| 22 | 45 | Dejan |
| 46 | 46 | Burak Ko. |
(node:910) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file:///home/user/claude/src/lib/event-floor-plan.ts is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to /home/user/claude/package.json.
(Use `node --trace-warnings ...` to show where the warning was created)

## Name und Logo nach Freigabe

Der Odoo-Haken am bestätigten Tischauftrag aktualisiert beim erfolgreichen Terminabgleich auch Name und öffentlich freigegebenes Logo für eindeutig zugeordnete Stände im **interaktiven** Hallenplan, Messepass und App-Rundgang. Dafür muss der Händler noch kein App-Konto angelegt haben. Ein Profil- oder Shop-Link bleibt dagegen an ein gültiges App-Profil gebunden. Ohne öffentliche Zustimmung, bei nicht eindeutiger Zuordnung oder wenn kein Logo hochgeladen ist, bleiben die bestehenden freigegebenen Planangaben bzw. die Standnummer sichtbar. Privatnamen bleiben gekürzt, der geteilte Stand wird nicht überschrieben.

Das JPG auf der Homepage und gedruckte Pläne sind Momentaufnahmen. Für tagesaktuelle Angaben auf den interaktiven Hallenplan verlinken; extern veröffentlichte Solo-Rundgänge ohne App-Anbindung erhalten diese Daten ebenfalls nicht automatisch.
