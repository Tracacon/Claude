# Besucher-Monitor: Dani-Stimme, Offline-Paket

Die bisher freigegebenen Original-MP3s in `public/park/` bleiben byteidentisch.
Neue Aufnahmen wurden am 02.01.2027 in Danis verbundenem ElevenLabs-Konto mit
seinem vorhandenen, funktionsfähigen Voiceprofil **Dani 2**, Modell Eleven v4,
erstellt. Das andere gespeicherte Profil war laut ElevenLabs noch nicht fertig
trainiert. Keine Browser-Sprachsynthese, keine neue Stimme und keine API-Keys
im Client. Das Sprachpaket ist statisch und benötigt am Messetag keine
ElevenLabs-Verbindung.

218 neue MP3s: 37 feste Ansage-/Ziffernsegmente, 180 vollständige Zeitklauseln
(1–180 Minuten) und eine eigene Eröffnung zur 16-Uhr-Einlassphase. Die
Originalaufnahmen für 10/11/14 Uhr, volle Halle, Kasse und Veranstaltungsende
bleiben erhalten. Das vorliegende Offline-Paket verwendet nur exakt
zugeordnete, vorhandene Dateien; die vollständige Wortfolge wurde über die
Transkription der tatsächlichen erzeugten Aufnahmen maschinell geprüft.
Die Dateien sind an den Wortgrenzen separiert, normalisiert und mit kurzen
Randfades versehen. Das ist keine menschliche Hörabnahme; Klang, PA und
Lautsprecher vor dem Einsatz vor Ort prüfen.

Variablen E/K werden mit der gleichen Stimme ziffernweise zusammengesetzt;
vor der Wiedergabe wird der komplette Satz geladen. Bei Fehlschlag wird
keine teilweise Nummer oder fremde Stimme ausgegeben. Ein neuer bestätigter
Status bricht eine veraltete Ansage ab. Die Live-Anzeige bleibt maßgeblich.
Keine Änderung an der Vergabe-/Einlasslogik oder SQL erforderlich.

Probe: Ton testen, Einlass in jeder Phase, Pause/Weiterlauf, 1/30/180 Minuten,
E-Einzelnummer/-Bereich und K-Mehrfachaufruf, QR-Hinweis, vollständiger Abbruch
bei Zustandswechsel sowie Netzverlust. Echte PA-/iOS-Probe separat.
