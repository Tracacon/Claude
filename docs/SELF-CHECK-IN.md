# Self-Check-in – gekennzeichnete Probe

Team → Einlass → Self-Check-in (PROBE). Zwei Scanplätze, ein Bildschirm, ausschließlich
fiktive Probetickets (QR oder Knöpfe), simulierte Uhrzeit 10:00/11:00/14:00, Altersklassen,
Einlassstopp, Verbindungsausfall, Doppelentwertung und Rücksetzen. Die Kamera
öffnet erst nach Antippen. Kamerabilder und QR-Werte verlassen das Gerät nicht.
Die gemeinsame Entwertung lebt ausschließlich im Speicher der **einen** Probe-Steuerung.
Großbildschirm im selben Browser öffnen und auf den zweiten Monitor ziehen.
Die Anzeige verliert ein positives Ergebnis nach fünf Sekunden; ohne Nachricht
der Steuerung erscheint nach 2,5 Sekunden „Keine Verbindung“. Kein Scan wertet
echte Tickets, Kassenbuchungen, Messepass, Gewinnspiel oder Besucherzähler aus.
Echte Codes sind unbekannt. Keine Datenbankänderung.

## Nächster Schritt: tatsächliche Zutrittskontrolle
Für den 3. Januar zuerst EVENTIM.Access in einem festen Handyhalter prüfen, USB-Spiegelung 
auf dem Mac / separatem Bildschirm mit **keiner Aufnahme**. Test mit vom Veranstalter
freigegebenen Probetickets bzw. einem Testevent, nicht bereits verkauften Tickets:
gültig, falsch gestartete Preisstufe, falsch, bereits eingelöst, storniert, Ausfall,
simultane Vorlage an zwei Geräten. Der tatsächliche Scannerstatus, Einlasszeit und
Altersklasse müssen stimmen. Testbedingungen und Gerätezuordnung mit EVENTIM klären;
eine öffentlich dokumentierte Schreib-/Validierungsschnittstelle für EVENTIM.Light
ist bislang nicht bestätigt. Keine UI-/OCR-Automatisierung als Zutrittsautorität.
System muss prüfen UND atomar entwerten, bevor ein echter Zutritt angezeigt wird.

Für später: autorisierte serverseitige Integration mit zentraler Entwertung,
unique Ticket-ID pro Veranstaltung, idempotenter Scan-Anfrage, getrenntem
Messepass (freiwillig), kein Klartext-Ticketcode auf öffentlichen Displays.
Einlassstopp aus echtem Teamzustand ohne lokale Freigabe-Überschreibung.
Entwertung nur bei erlaubter Eintrittszeit, gültiger Kategorie, offenem Einlass und
bestätigter zentraler Antwort. Bei unbekanntem Status oder Verbindungsausfall
nicht öffnen; keine parallelen Offline-Scanner. Einlösestatus ist kein Beweis für
Betrug, für Streitfälle gesonderten betreuten Platz und Prüfung der Buchung.
Alterskontrolle und Besucher mit Assistenz benötigen Personal. Keine selbstgebaute
physische Sperre; Rettungswege und barrierefreie Durchgänge bleiben frei.
Tageskasse und Wiedereinlass über kontrollierte Bänder separat.
Quellen: https://www.eventim-light.de/haeufige-fragen/ (Einlasskontrolle) und
https://www.eventim-light.de/funktionen/einlass-management/.
