# Eigene Legetrick-Figur im Rundgang

Unter „Meine Figur“ können angemeldete Besucher und Händler mit vollständigem Profil
ein eigenes Foto aufnehmen oder auswählen. Nach ausdrücklicher Freigabe schlägt Workers AI
Haarfarbe, Frisur, Oberteil und Brille vor. Figurenfarbe bleibt eine manuelle Wahl.
Vorschlag drehen, ändern, erneut versuchen oder übernehmen. Die bestätigte Figur
wird für diesen Browser gespeichert und über das vorhandene Mehrspielerformat angezeigt;
sie ist kein neues Profilbild und ändert keinen Händlerstand.

Nur eine verkleinerte, neu als JPEG gespeicherte Fassung ohne Bild-Metadaten wird
für die Auswertung übertragen. Die App speichert das Foto nicht; an den Raum gehen
nur bestätigte Farben, Formen und Brille. Der Anbieter beschreibt die Verarbeitung
unter [Your Data and Workers AI](https://developers.cloudflare.com/workers-ai/platform/data-usage/).
Als Gast bleibt die manuelle Figur verfügbar; bei Fehler oder Limit ebenso.

## Freigabe
- Keine SQL-Datei. Der Schalter `RUNDGANG_FOTO_TEST=1` bleibt für Produktion ohne bewusste
  Aktivierung aus. Rate Limits in der Worker-Konfiguration gelten pro Cloudflare-Standort.
- Zuerst im Staging mit dem bestehenden Rundgang und echtem Workers-AI-Aufruf prüfen:
  eigenes Einzelbild, Gruppe, kein Bild, schlechtes Bild, mehrere Hautfarben manuell,
  Hochladen in Safari/iPhone und Chrome/Android, zwei Geräte im Raum.
- Vor öffentlicher Aktivierung den Datenschutzhinweis zu diesem freiwilligen Foto-Upload prüfen.
- Händlerflächen, Standbilder, Odoo, Händlerprodukte und Routen aus #172 bleiben unverändert.
