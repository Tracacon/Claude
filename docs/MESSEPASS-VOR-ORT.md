# Flyer → Vor-Ort-QR → Event-Check-in und Gewinnspiel

- Der gemeinsame Flyer verlinkt auf den Eventbereich, nicht auf einen
  Check-in-Code. Am Eingang erst nach dem normalen Einlass ausgeben.
- Unter **Profil → Gewinnspiel verwalten** den veröffentlichten Termin
  ausdrücklich mit dem Messepass verbinden und den Zeitplan wie in der
  [Regie-Anleitung](./MESSEPASS-REGIE.md) einstellen. EVENTIM bleibt getrennt.
- Das Team druckt den Check-in-Aushang über die Terminverwaltung und
  die QR-Codes unter **Messe-Stationen**. Die aktiven Stations-QRs
  gehören zum selben verknüpften Event. Keine Check-in-Codes auf dem
  öffentlichen Hallenplan anzeigen. Der versteckte Code erhält keinen Pin.
- **Einchecken & Los holen** öffnet die Handykamera. Jede gültige
  Messestation und der A3-Aushang können beim ersten Scan den Besuch
  bestätigen. Ist ein Anmeldefenster geöffnet, wird automatisch höchstens
  ein Los pro Browser beziehungsweise verknüpftem Konto erstellt.
  Außerhalb des Anmeldefensters bleibt es beim Check-in. Der A3-Aushang
  erlaubt den Check-in wie gewohnt bis zu zwei Stunden vor und nach dem
  Termin. Außerhalb der Veranstaltungszeit prüfen Messestationen nur
  ihre normalen Belohnungsregeln. Andere Termine und Probestationen
  bleiben vollständig in ihren bisherigen Abläufen.
- Angemeldete lösen die normale Stationsbelohnung beim Scan ein. Gäste
  können erst teilnehmen und ihr Konto später im selben Browser anlegen.
  Der bisherige Besuch und die gespeicherten Scans lassen sich dann
  übernehmen, soweit die jeweilige Belohnung noch verfügbar ist.
- Die Stationstypen im Plan sind zunächst Platzhalter, keine bestätigten
  Standorte. Physisch präsentierte QR-Codes können fotografiert oder
  geteilt werden. Ein solcher Scan ist kein Nachweis einer Ticketkategorie.
- Datenbankmigration zuerst in der Testumgebung prüfen. Dann auf einem
  iPhone und Android-Gerät mit und ohne Konto probieren: Flyer allein
  erzeugt kein Los, erster Stationsscan erzeugt eins, zweite Station
  erzeugt kein weiteres. Die echte Auslosung nicht für die Probe öffnen.

## Extra-Los der Händler-Challenge

- Mit Konto alle teilnehmenden Händlerstationen einsammeln, bevor die Anmeldung
  zur eigenen Verlosungsrunde schließt. Ein rechtzeitig abgeschlossenes Konto
  mit gültigem Los erhält automatisch einen zweiten Eintrag unter derselben Nummer.
  Danach gibt es weiterhin das Abzeichen, aber kein Extra-Los für diese Runde.
- Gäste ohne Konto behalten ihre normale Teilnahme. Die Regie zählt weiterhin
  registrierte Personen, nicht die Einträge im Lostopf. Dieselbe Nummer wird
  höchstens einmal aufgerufen und in der App wie bisher per Sicht abgeglichen.
- Vor der Übernahme die Migration der Händler-Challenge aus #153 ausführen,
  danach `20261213100000_messepass_challenge_bonus.sql`. Keine Runde wird dadurch
  öffentlich gestartet. Für die Probe einen getrennten Datenbestand verwenden.
