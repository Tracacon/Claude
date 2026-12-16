# Tracacon App: Bedienung prüfen und entwirren

Die Überarbeitung behält die Tracacon-Farben, das Schriftbild und den Kritzelstil. Sie ändert keine Berechtigungen, Ticketpreise oder bestehenden Daten. Erst die Nutzerwege geradeziehen, dann die jeweiligen Detailseiten verbessern. Kein Bereich ist allein deshalb abgenommen, weil der Einstieg übersichtlicher ist.

## Gemeinsames Bedienmuster

- **Ankommen:** Überschrift sagt, wo man ist. Ein kurzer Satz erklärt, was man hier macht. Eine Hauptaktion gehört nach vorn.
- **Orientierung:** Die fünf Hauptziele bleiben auf kleinen Bildschirmen unten. Menüs brauchen erkennbare Links, Text neben Symbolen, und eine sichtbare Möglichkeit zum Schließen. Unerwarteten Scrollsprung vermeiden.
- **Bearbeiten:** Häufige Eingaben zuerst, zusätzliche Optionen bei Bedarf ausklappen. „Speichern“ und „Zurück“ unterscheiden. Ungespeicherte Eingaben bleiben bei Fehlern erhalten.
- **Zustände:** Leer, laden, fertig und fehlgeschlagen müssen verständlich unterschieden sein. Live-Betrieb und Probe nie wie denselben Bildschirm aussehen lassen.
- **Geräte:** 320 px als Engpass, dann iPhone-/Android-Größe, kleines Tablet und Desktop. Hell und Dunkel sowie Tastatur, sichtbarer Fokus und reduzierte Bewegung mitprüfen. Browserprofile simulieren keine echte Kamera, keinen realen Beamer und keinen mobilen Netzwechsel.

## Prüfraster nach Nutzerweg

| Bereich | Konkreter Weg für die Abnahme | Nicht durch einen Sichttest abgedeckt |
| --- | --- | --- |
| Öffentlicher Einstieg | Start, Termine, Suche, Marktplatz, Hilfe und Rechtstexte ohne Anmeldung finden | Rankings, App-Installation auf echtem Gerät |
| Anmeldung | Scanner oder tiefen Link als Gast öffnen; registrieren, bestätigen, anmelden und zum Ziel zurückkehren; Passwort-Wiederherstellung | Echte E-Mail, produktives Google-Konto |
| Event | Termine → Veranstaltung → Hallenplan → Stand → Rundgang → zum richtigen Stand im Plan zurück; Ticket separat öffnen | Kauf und Ticketentwertung |
| Messepass | Gast- und Kontoweg unterscheiden; klar sehen, ob Check-in und Los erfolgt sind; vorhandene Nummer wiederfinden | QR-Plakat, echte Ziehung, Hintergrundzustellung |
| 3D-Rundgang | Figur fotografieren/hochladen, Vorschau, übernehmen, eigene Figur im Rundgang, Händlerprofil und Rückkehr; Bedienelemente für Touch und Tastatur finden | Physische Kameras, produktive Bild-KI, reale Mehrspielerprobe |
| Marktplatz | Suchen/filtern → Inserat ansehen → Kontakt; rückwärts an der richtigen Stelle weiter; Anlegen, bearbeiten und entfernen als Eigentümer | Fremde Daten, Echtgeld, Anbieter-Verfügbarkeit |
| Sammlung und Binder | Sammlung → Binder → Seite → Kartenmenü → Ansehen/Bearbeiten → zurück zum Fach; Anzahl, Varianten, Werte und Sichtbarkeit erkennen | Marktpreisqualität und bestehende private Sammlungen |
| Scanner | Zwischen Preis, Sammlung und Binderseite unterscheiden; fehlende Berechtigung und fehlerhafte Aufnahme verständlich behandeln; Preis und Menge übernehmen | Erkennungsqualität, physisches Kameraverhalten, echte Scan-Guthaben |
| Profil und Community | Profilmenü, Reiter, Folgen, Beiträge, Nachrichten, Aktivität und Einstellungen mit klarer Rückkehr | Push-Zustellung und echte Nachrichten |
| Händler | Shop und Messetermine, Standposition, Händler-Challenge, Verkauf, Etiketten, Kundenansicht und eigener Shop | Odoo-Freigabe, Testkauf und Zahlung |
| Team | Termine & Check-in, Tageskasse und Einlass, Stationen und Gewinnspiel, Händler, Moderation, Rollen, Zahlen sowie getrennte Testbereiche | Mehrgeräte-Einsatz, echte Kasse, Monitor und Drucker |
| Admin | Team kann nicht in den Admin-Bereich; Admin findet Suche und Rollen ohne Umwege. Datenschutz und Konto-Einstellungen bleiben getrennt | Rollenänderungen am Produktionskonto |
| Beamer und Sonderseiten | Zweitbildschirm sowie schmale Ansichten für Aushang, Warteliste, QR-Einstieg und Einladung separat öffnen | HDMI, Schilder/Druck und Hallennetz |

Gezielter lokaler Test für Navigationsleiste, Profilmenü, Erstellen-Dialog und Rollen: `tests/e2e/navigation_ux.py`. Das Raster ersetzt keine dokumentierte Abnahme der Wege, die sich nur auf echten Geräten oder im Messebetrieb prüfen lassen.

## Erste Durchsicht im Browser

Mit lokalen Testdaten wurden 51 Seitenansichten bei 320 px geladen. Auf diesen 51 Ansichten lief die Seite nicht horizontal aus dem Bildschirm. Das umfasst auch Reiter und Übersichten für Sammlung, Händler, Team und Admin; es ist **keine** Funktionsabnahme jeder Unterseite. Der Aufruf des App-Installationswegs wurde in diesem Durchlauf unterbrochen; echte Installation und Start aus dem Home-Bildschirm bleiben separat zu prüfen.

Durchgespielt: Profilmenü mit Außenklick/Escape, Erstellen-Dialog mit Fokus-Rückgabe, Rollenabgrenzung, Kartenbearbeitung aus einem Binder, Seitenwechsel im Binder, Termine mit Hallenplan und 3D-Rückweg, E-Mail-Anmeldung mit Rückkehr zum Preis-Check. Layout-Tests und Produktionsdaten strikt trennen.
