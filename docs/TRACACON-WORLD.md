# TRACACON WORLD – gemeinsamer Map-Standard
Stand: 25. Dezember 2026 (Konzept von Daniel bestätigt). Erste Stufe, keine Änderung an den bestehenden Spiel-Assets oder an der SQL-Datenbank.

## Besucherweg
Start → TRACACON WORLD → sofort im Spiel: 1. Figur einrichten → 2. Map wählen → Halle (Auftrag von Daniel, 27.12.2026).
- `/messewelt` zeigt keine eigene Seite mehr davor, sondern `TourFrame` mit `welt=1`. Nur ohne spielbare Map (z. B. nach der Messe) erscheint die bisherige Übersicht.
- Die Map-Auswahl lädt `/api/rundgang/welten` (nur öffentliche Termine). Geplante Hallen stehen dort als „Bald“ und führen zur Terminseite.
- Direktlinks aus Termin und Hallenplan: Figur einrichten → direkt in die Halle, ohne Map-Auswahl.
- Gestaltung in `public/rundgang-das-k/welt.css`, Figuren-Auswahl in `avatar-builder.js`. Regel: Bilder und Symbole statt Text, ein Hauptknopf je Schritt.

Der Messepass steht bei Vor-Ort-Verknüpfung weiterhin ganz oben. Die fünf Hauptbereiche und die Direktlinks vom Event/Hallenplan bleiben unverändert. Gastzugang verwendet die bestehende Rundgangslogik, kein neues Konto. Der neue Einstieg verwendet den bisherigen DAS-K-Rundgang; Rückkehr aus diesem Einstieg zur Startseite, bei einem Stand-Direktlink wie bisher zum Hallenplan.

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

## Rendering-Standard nach DAS-K-Grafikrebuild
- Physische Geometrie und visuelle Oberflächen sind getrennt. Bestehende Grundrisskoordinaten, Öffnungen, Möbel, Laufwege, Spieler- und Standdaten bleiben bei einem Grafikrebuild unverändert.
- Boden-/Deckenflächen als disjunkte Flächenvereinigung bauen; identische Wandabschnitte zusammenführen. Fensterrahmen und Türportale aus nicht überlappenden Feldern aufbauen, nicht mehrere deckungsgleiche Quads stapeln. Sichtbare Vorder-/Rückflächen dürfen keine gleich tiefen überlappenden Polygone enthalten. Beschilderung und Türdetails mit realem Abstand von der Wand befestigen.
- Einheitliche Materialien in Weltmaßen und gefilterte Fugen/Details: Ableitungen für adaptive Kantenglättung nutzen, mit konservativem Fallback. Sanftes Tageslicht, Raumlicht und Kontaktschatten statt hochfrequenten Rauschens. Spielfiguren und gedruckte TRACACON-Grafiken behalten ihre Originalfarben; niedrige Grafikstufe bleibt verfügbar. Illustrative Kartendetails sind keine Zusage über den Bestand eines Händlers.
- Perspektivischer und Papier-Renderer nutzen die echten Wand-/Türsegmente derselben Map. Freie Passagen, Markierungen, Standzuordnung und öffentliche Navigation unverändert lassen. Keine zusätzliche UI über dem Rundgang.
- Regression: Flächenüberlappung aller Türportale und Glasfelder per Geometrietest ausschließen; durchgehende Ansicht mit kleinen Kameraschritten, auch bei schrägem Blick, für alle erreichbaren Türseiten prüfen. Separat echte Geräte und unterschiedliche Grafikstufen für Bildruhe, Framerate und Kaltstart testen. Lokales Software-WebGL ist ein reproduzierbarer Qualitätscheck, kein Nachweis der physischen Geräteperformance.
