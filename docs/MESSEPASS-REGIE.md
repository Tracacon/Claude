# Gewinnspiel-Regie für den Veranstaltungstag

**Profil → Gewinnspiel verwalten** ist für Team und Admins erreichbar, auch
solange der öffentliche Messepass nicht freigegeben ist. Testproben bleiben in
**Messepass testen** und werden nicht in den echten Teilnehmerzahlen mitgezählt.
Es gibt keine Verbindung zu EVENTIM.

## Einmalige Einrichtung

- Fehlen in der Datenbank die Dateien für Regie, Vor-Ort-Scan und Extra-Los, holt
  [messepass-komplett.sql](../supabase/nachholen/messepass-komplett.sql) alle drei auf einmal nach.
  Vorhandene Runden, Lose und Preise bleiben; öffentlich wird dadurch nichts.
- In Supabase zuerst die Basis-Migrationen für den Messepass und den Flyer anwenden,
  falls sie fehlen. Danach `20261212103000_event_pass_regie.sql` zuerst im Testsystem prüfen.
  Die Regie startet **nicht öffentlich**, legt keine echten Runden an und enthält
  keinen Veranstaltungstermin.
- Auf dem App-Server ist `EVENT_PASS_ENABLED=true` die technische Freigabe des
  öffentlichen Bereichs. Sie allein öffnet das Gewinnspiel nicht. Im Team könnt ihr
  auch vorbereiten, solange diese Einstellung aus ist.

## Vorbereitung und Ablauf

1. **Als Admin** Datum und pro Runde vier Zeiten eintragen: Öffnung, Anmeldeschluss,
   Beginn und Ende der Ziehung. Eingabe in deutscher Ortszeit. Die Uhrzeiten werden
   geprüft und bleiben geschützt, sobald veröffentlicht wurde oder bereits Lose
   gespeichert sind. Bei einem Fehler in den Zeiten vor dem ersten Los erst pausieren.
2. **Als Team oder Admin** Preise pro Runde eintragen. Nur bestätigte Preise für die
   Gastvorschau markieren. Die Zähler zeigen gespeicherte Lose je Runde und insgesamt
   und aktualisieren sich bei geöffneter Regie automatisch.
3. **Zuerst intern** die Handy- und Beamerprobe durchführen. Den betreuten Abholpunkt
   ebenerdig in Bühnennähe und den Blick aus der letzten Zuschauerreihe vor Ort prüfen.
4. **Als Admin** den öffentlichen Messepass ausdrücklich freigeben. Dafür müssen beide
   Runden und mindestens ein Preis pro Runde hinterlegt sein. Die Seite kann schon
   vorab erreichbar sein; Anmeldungen sind nur innerhalb der gespeicherten Zeitfenster
   möglich. Den Flyer-QR in der veröffentlichten App exportieren, mit einem Handy
   testen und erst dann zum Druck freigeben.
5. **Als Team oder Admin** Beamerfenster öffnen und zur Ziehungszeit den passenden
   Preis auswählen. Losnummer in der geöffneten App mit der gezogenen Nummer vergleichen
   und **Preis übergeben** klicken. **Nicht da** zieht für denselben Preis neu.
   Beim Pausieren verschwinden öffentliche Seite und Beameranzeige; gespeicherte
   Lose bleiben erhalten und die Teamzähler bleiben sichtbar.
