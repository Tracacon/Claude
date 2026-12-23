# Verbesserungsliste für Dani (Händler, Inserate, Shop)

Kurzfassung der [Logikprüfung](logikpruefung.md) (30 Punkte). A = vor dem 3.1. nötig, B = vor dem 3.1. wünschenswert und klein, C = danach.

## Das Kernproblem in einem Satz
Es gibt in der App **keinen Shop**. Der Reiter „Shop“ im Händlerprofil ist nur ein Schaufenster ohne Ware. Die Ware steht als **Inserate** im Marktplatz. Händler und Besucher verstehen das nicht, weil „Shop“, „Angebot“ und „Mitbringen“ jeweils mehrere Dinge heißen.

## Vor dem 3.1. (A)
1. **Etiketten/Verkauf für Händler: an oder aus?** Entscheidung bis 24.12. Aus: Seiten zeigen „Bald verfügbar“ statt stiller Weiterleitung. An: Drucker-Test und Limit 30 Inserate/Tag beheben (Nr. 11, 8).
2. **Händlerportal (Odoo-Freigabe) live?** Wenn ja, können Händler Beschreibung, Ort und Adresse nicht mehr ändern (Nr. 20).
3. **Alle Händler vorher manuell freigeben.** Sonst verlieren automatisch Freigegebene am Sonntag die Rechte, wenn der Odoo-Abgleich länger als 24 Stunden ausfällt (Nr. 27).
4. **Texte „Tischbuchung“ auf „Freigabe“ ändern**, mit Link zum Antrag (Nr. 4).
5. **Hinweis bei privatem Profil**: Sonst sind Händler im Plan und im Rundgang unsichtbar, ohne es zu merken (Nr. 21).
6. **Warnung bei Challenge-Änderung**: Eine Änderung nimmt die Freigabe weg (Nr. 17).
7. **Meldung beim Inserat-Limit** („warte kurz“ stimmt nicht, es sind bis zu 24 Stunden) (Nr. 8).

8. **Falsche Standnummer nach QR-Scan:** Besucher sehen an der Challenge-Station die interne Nummer statt der öffentlichen (Nr. 31, ohne SQL behebbar).
9. **Zwei Stellen „Meine Inserate“** mit verschiedenem Inhalt trennen und benennen (Nr. 32).
10. **„Profil bearbeiten“ und „Shop bearbeiten“** klar erklären, sonst bleibt der Hallenplan-Eintrag leer (Nr. 33).
11. **Preis bei mehreren Stück:** pro Stück oder gesamt? Einheitlich festlegen (Nr. 34).
12. **Zweite Messe beantragen:** Rückkehrende Händler kommen nicht zum Antrag (Nr. 35).

## Vor dem 3.1., klein (B)
- Einheitliche Wörter: **Händlerprofil** (Schaufenster), **Inserat** (Ware), **Sortiment**. Achtung: „Art“ ist schon für Einzelkarte/Slab/Sealed vergeben, deshalb „Angebot“ nicht in „Art“ umbenennen (Nr. 1, Antigravity).
- Händlerzeichen und „Alle Inserate von X“ auf dem Inserat (Nr. 10).
- „Meine Inserate“ mit Filter, Suche und Menge (Nr. 7).
- Einladung zu Messe ohne Hallenplan führt nicht mehr auf Fehlerseite (Nr. 15), Rücksprung nach Anmeldung (Nr. 16).
- Menüpunkte für Händler (Nr. 2), Beschreibungsfeld klarer (Nr. 3), Stand-Prüfung im Team (Nr. 18), Antrag leichter finden (Nr. 23), Team-Ansicht „Händler“ ehrlicher (Nr. 25), „Fragen ans Team“ (Nr. 29).

## Nach dem 3.1. (C)
Händler-Shop 2.0 mit Produktentscheidung: Standware getrennt vom Marktplatz? Bezahlter Shop? Händlerliste auf Terminseite mit App-Profil verknüpfen, einheitliche Zählung „N Inserate“, Scan-Guthaben für Händler, getrennte Rechnungsangaben, Standtabelle statt fest im Code.

## Entschieden von Dani am 18.12.
- Etiketten und Verkauf bleiben für Händler **ausgeschaltet** und werden nur angeteasert (Seiten zeigen „Bald verfügbar“).
- Preis pro Stück: Entscheidung steht, Umsetzung folgt separat (Altbestand unverändert, neue Preise als Stückpreis kennzeichnen; Vorschlag von Dot).
- Händler bekommen **50 Gratis-Scans je freigegebener Messe**. Eine Stufe „Pro“ mit 100 Scans gibt es im System noch nicht; offen, was „Pro“ genau ist.
- Limit 30 Inserate pro Tag: unverändert (Dani hat nicht geantwortet).

## Erledigt am 23.12. (Messe-Paket Händler)
- Nr. 8 (Meldung beim Inserat-Limit), Nr. 32 („Meine Inserate“ führt überall zur selben Seite, getrennt nach Inserate, Erledigt, Nur Sammlung), Nr. 35 („Weitere Messe beantragen“).

## Fragen an dich (Stand 17.12., teils beantwortet, siehe oben)
- Etiketten am 3.1. an oder aus?
- Ist das Händlerportal schon produktiv?
- Mehr als 30 Inserate pro Tag und freie Scans für freigegebene Händler?
- Wortliste (Händlerprofil / Inserat / Sortiment, „Angebot“ bleibt als Verkauf/Tausch/Verschenken) einverstanden?
- Preis bei mehreren Stück: pro Stück (Empfehlung) oder gesamt?
- Nach der New Year Cardshow: DAS-K-Rundgang als Beispiel behalten oder auf die nächste Messe umstellen? (Dot)
- Welcher Name soll für das Händler-Schaufenster gelten? (Dot)
