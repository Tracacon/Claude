# TRACACON WORLD – gemeinsamer Map-Standard
Stand: 25. Dezember 2026 (Konzept von Daniel bestätigt). Erste Stufe, keine Änderung an den bestehenden Spiel-Assets oder an der SQL-Datenbank.

## Besucherweg
Start → Terminleiste → TRACACON WORLD → Weltenübersicht → freigegebene Map.
Der Messepass steht bei Vor-Ort-Verknüpfung weiterhin ganz oben. Die fünf Hauptbereiche und die Direktlinks vom Event/Hallenplan bleiben unverändert. Gastzugang verwendet die bestehende Rundgangslogik, kein neues Konto. Der neue Einstieg verwendet den bisherigen DAS-K-Rundgang; Rückkehr aus diesem Einstieg zur Weltenübersicht, bei einem Stand-Direktlink wie bisher zum Hallenplan.

## Map-Katalog
- `src/lib/world-maps.ts`: fest zugeordnete Odoo-Event-IDs (keine Namens-/Ortssuche), Venue-ID, getrennte Versionen für Hallengeometrie und Eventaufbau, Freigabe und Renderer. Aktuell ausschließlich DAS K (Odoo 9) als spielbar.
- Filderhalle (23), Karlsruhe (22), Reutlingen (10) und Nürtingen (11) sind geplante Welten, **keine** veröffentlichten 3D-Maps. Unveröffentlichte/unbekannte Termine werden ausgeblendet. Daten und Termine stammen aus Odoo/Supabase; keine doppelt gepflegten Termine oder Preise.
- `RUNDGANG_TEST=1` ist derselbe Schalter wie beim bisherigen 3D-Rundgang. Bei fehlender Konfiguration wird kein Startseiten-Einstieg angezeigt; der übrige Feed funktioniert unverändert.
- Abgelaufene bereits freigegebene Events werden als Rückblick angeboten; kein Startbutton zum Live-Multiplayer in der Weltübersicht. Ein eigener echter, ruhender Archiv-Renderer ist später zu bauen. Unfertige Karten vergangener Events werden ausgeblendet.
- Freigaben zunächst bewusst per geprüftem Code-PR, **kein** neuer Admin-Schalter und keine neue Datenbankmigration. Admin-UI für Freigaben, weiterer Renderer und gemeinsame Charakter-/Präsenzdienste sind spätere Schritte. Keine Aktivierung des privaten Filderhalle-Entwurfs.
- Vorschaubild: eigener bereits veröffentlichter, synthetisch aufgenommener DAS-K-Rundgang von [tracacon.de/so-gehts](https://www.tracacon.de/so-gehts), [Original](https://www.tracacon.de/web/image/6459); verkleinert als 36-KB-WebP. Keine reale User- oder Kundendaten, keine privaten Panoramen.

## Qualitätsstandard bei neuen Hallen
1. Grundrisse, Bild **und** Audiokommentare aus Videos sowie freigegebene 360-Grad-Fotos abgleichen. Wege/Türen/Ebenen vor Dekoration. Vorläufige Eventmöbel und echte Lage getrennt halten.
2. Einheitliche Bau- und Asset-Bibliothek: Tür-/Wandmaße, Bodenmaterial, Licht, Glas, Möbel, Standbeschriftung und Agenten/Avatar-Konvention. Keine DAS-K-Geometrie für andere Locations wiederverwenden.
3. Pro Venue getrennte Hallengeometrie; pro Event versionierter Aufbau mit öffentlichen Standnummern, Logos, Händlerprofilen und öffentlicher Map. 2D/3D verwenden dieselbe freigegebene Zuordnung.
4. App-Theme verwenden: #5CE5E9, #120D17, #FBF8F3, #F6C430, Barlow Condensed und Nunito. Kontrast in Tag/Nacht prüfen. Reale Architektur farblich nicht verfälschen.
5. Legetrick-Figuren einheitlich; ein Avatar für verschiedene Maps als zukünftiger gemeinsamer Dienst. Echter Mehrspielerstatus; Offline-Händler kenntlich. Desktop WASD/Pfeile, linke Maustaste halten zum Umsehen (Filder-Präferenz), Touch auf Handy, gleiche Karten-/Kamera-/Rückkehrlogik. Bestehende DAS-K-Steuerung wird bei diesem PR nicht verändert.
6. Freigabe erst nach Tests auf echten Mobilgeräten und Desktop: korrekte Wege/Kollisionen, Wiederkehr vom Profil, zwei echte Benutzer (Bewegungen/Chat), Wiederverbindung, Datenschutz, Ladezeit und niedrige Grafikstufe. Gast, Ticketshop, 2D-Plan, Check-in und übrige App müssen unabhängig funktionieren. Filderhalle ist grafische Referenz; private Map ist noch nicht abgenommen.

Diese Stufe stellt den Einstieg und eine erweiterbare, sichere Zuordnung bereit. Neue Maps und Admin-Freigabe bekommen eigene PRs, die bestehende Live-Messeconfig nicht überschreiben.

## Virtuelle Tauschtische (DAS K)
- Drei Tische und acht vorhandene Stühle in der Trade Area. Jeder Stuhl hat eine ausschließlich virtuelle ID und ein legales Ziel im Gang. Keine Zuordnung zu Händlerständen, keine Veränderung des realen Hallenplans, keine echte Tischreservierung.
- Im Bereich erscheinen Tischwahl und freie Plätze; „Hinsetzen“ oder „Dazusetzen“ führt zum freien Platz. Sitzplatz und Aufstehen werden vom bestehenden Mehrspielerraum bestätigt; ein Platz ist nur einmal belegt. Bei Verbindungsverlust oder Tabwechsel wird er frei, Wiederbeitritt startet am begehbaren Punkt.
- Tischchat wird ausschließlich an andere aktuell sitzende, nicht blockierte Teilnehmer desselben Tisches zugestellt. Die vorhandenen Melde-/Blockierfunktionen bleiben erhalten. Binder werden bewusst vom eigenen Konto ausgewählt: nur öffentliche Binder eines öffentlichen Profils; keine neue private Freigabe und kein öffentlicher Beitrag. Ist die Sichtbarkeit inzwischen eingeschränkt, entscheidet die bestehende Binder-Seite erneut über den Zugriff. Andere am Tisch sehen eine Schaltfläche, die den aktuellen Binder im Spiel öffnet. Einbettung ist nur für diese Same-Origin-Ansicht zulässig, nicht für fremde Webseiten.
- Die neue Sitzfunktion enthält keine Standortdaten, kein GPS, keine Anwesenheitsbehauptung und keine SQL-Migration. Treffen vor Ort und native Standort-Ortung sind ausdrücklich nicht Teil dieser Stufe.
- Abnahme: mit zwei Konten/Gästen in der Trade Area an denselben Tisch setzen, Chat und freigegebenen Binder öffnen/schließen, Aufstehen, freien Platz und Wiederverbindung prüfen. Tests mit lokalen synthetischen Konten/Mehrspielerraum unter `tests/walkthrough/trade-tables.cjs` und `trade-seats-room.cjs`. Vor der Messe zusätzlich auf tatsächlichen Geräten prüfen.
