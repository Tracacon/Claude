# Eigene Legetrick-Figur im Rundgang

Unter „Meine Figur“ können angemeldete Besucher und Händler mit vollständigem Profil
ein eigenes Foto aufnehmen oder auswählen. Nach ausdrücklicher Freigabe zeichnet Google Nano Banana 3 (Gemini API) die Figur; Workers AI schlägt
Haarfarbe, Frisur, Oberteil und Brille vor. Figurenfarbe bleibt eine manuelle Wahl.
Vorschlag drehen, ändern, erneut versuchen oder übernehmen. Die bestätigte Figur
wird für diesen Browser gespeichert und über das vorhandene Mehrspielerformat angezeigt;
sie ist kein neues Profilbild und ändert keinen Händlerstand.

Nur eine verkleinerte, neu als JPEG gespeicherte Fassung ohne Bild-Metadaten wird
für die Auswertung übertragen. Die App speichert das Foto nicht; an den Raum gehen
nur bestätigte Farben, Formen und Brille. Die Bildfigur (`?bild=1`) erzeugt Google Nano Banana 3 über die Gemini API (bezahlte Stufe, dort werden Inhalte laut Google nicht zur Produktverbesserung genutzt, vor Start prüfen). Der Vorschlag ohne Bild nutzt weiter Cloudflare Workers AI.
Als Gast bleibt die manuelle Figur verfügbar; bei Fehler oder Limit ebenso.

## Freigabe
- Neu nötig: Geheimnis `GEMINI_API_KEY` in Cloudflare (bezahlter Google-AI-Studio-Zugang, ca. 0,03 bis 0,07 $ je Bild). Optional `GEMINI_BILD_MODELL` (Standard `gemini-nano-banana-3`; die ID stammt aus Drittquellen, Googles eigene Modellseite listete sie bei der Prüfung noch nicht: vor Aktivierung prüfen). Ohne Schlüssel liefert die Bildfigur einen Dienstfehler, die Standardfigur bleibt.
- Keine SQL-Datei. Der Schalter `RUNDGANG_FOTO_TEST=1` bleibt für Produktion ohne bewusste
  Aktivierung aus. Die Minutenbremsen gelten je Cloudflare-Standort. Zusätzlich
  begrenzt ein zentraler, atomarer Cloudflare-Zähler die KI-Aufrufe auf 30 je Konto
  und 100 insgesamt (in der Testphase angehoben, später wieder senken) pro UTC-Tag und Umgebung. Auch ein erfolgloser KI-Aufruf belegt
  einen Versuch, ungültige Dateianfragen nicht. Das Kontingent ist keine Zusage
  über das verbleibende Karten-Scanner-Budget. Staging und Produktion verwenden
  getrennte Zähler und können trotzdem ein Cloudflare-Konto teilen.
- Wrangler legt die neue Cloudflare-Speicherklasse beim Deploy an. Keine Supabase-Änderung.
  Bei deaktiviertem Schalter bleiben Foto-Angebot und Fehlermeldungen unsichtbar;
  vorhandene Figuren, der Hand-Editor und die Stände ändern ihr Aussehen nicht.
- Zuerst im Staging mit dem bestehenden Rundgang und echtem Workers-AI-Aufruf prüfen:
  eigenes Einzelbild, Gruppe, kein Bild, schlechtes Bild, mehrere Hautfarben manuell,
  Hochladen in Safari/iPhone und Chrome/Android, zwei Geräte im Raum.
- Vor öffentlicher Aktivierung den Datenschutzhinweis zu diesem freiwilligen Foto-Upload prüfen.
- Händlerflächen, Standbilder, Odoo, Händlerprodukte und Routen aus #172 bleiben unverändert.

## Entwurf für den Datenschutzhinweis (vor Veröffentlichung prüfen)

**Freiwillige Foto-Figur im 3D-Rundgang.** Wenn du ein eigenes Foto auswählst und
der Auswertung zustimmst, verkleinert dein Browser das Bild und entfernt dessen
Metadaten. Die verkleinerte Datei wird zum Zeichnen der Figur an Google (Gemini API, Nano Banana 3) übertragen. Google zeichnet daraus eine Spielfigur
mit sichtbarer Frisur, Haarfarbe, Oberteil und Brille. Wir nutzen dafür keine Gesichtserkennung und speichern das Foto
nicht in der Tracacon App. Erst wenn du die Figur übernimmst, ist sie im Rundgang für
andere als Spielfigur sichtbar; sie sehen nicht dein Foto. Deine Figur wird in
diesem Browser gespeichert und kann dort geändert oder über die Browserdaten
entfernt werden. Du kannst die App und den Rundgang auch ohne Foto nutzen. Zur
Missbrauchsbegrenzung speichern wir für den zuletzt genutzten UTC-Tag die Anzahl
der Versuche und einen tagesbezogenen Hash der Konto-ID; der Zähler wird beim
ersten zulässigen Abruf am Folgetag ersetzt.

Vor der Übernahme in die Datenschutzerklärung: Rechtsgrundlage, Empfänger,
Verarbeitungsorte und anwendbare Garantien sowie Löschung und Widerruf anhand
der tatsächlichen Cloudflare-Vertrags- und Kontoeinstellungen prüfen und ergänzen.

## HEIC vom iPhone

Der Rundgang nutzt zuerst die Bildunterstützung des Browsers. Andernfalls wird
ein echtes HEIC/HEIF im Browser-Worker dekodiert. Nur das neu aus dem Canvas
kodierte, verkleinerte JPEG wird nach Einwilligung an die bisherige Foto-API
gesendet; das Original (auch Name und Metadaten) wird nicht übertragen.
Der Decoder wird nur beim Bedarf geladen, ohne CDN und ohne Änderung der CSP.

Der Build kopiert die unveränderte, gepinnte Emscripten-Distribution
[libheif-js 1.23.7](https://github.com/catdad-experiments/libheif-js),
basierend auf [libheif](https://github.com/strukturag/libheif),
samt Lizenz- und Urheberhinweisen in die Rundgang-Assets. Der generierte
Ordner wird nicht eingecheckt. Lokal: `npm run prepare:tour-heic`; bei
Browserprüfung zusätzlich die erzeugte synthetische HEIC-Datei im Testordner
verwenden, niemals ein Nutzerfoto.

## Figur auf den Messe-Monitoren

Angemeldete können ihre fertige Figur freiwillig für die Messe-Monitore anmelden (`monitor-figur.js`).
Übertragen wird nur die fertige Figur, nie das Originalfoto. Dafür ist `20261225180000_monitorfiguren.sql`
nötig. Freigabe, Anzeige und Löschung stehen in `docs/EINLASS.md`.
