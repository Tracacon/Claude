# App-first: Eventseiten, Suchmaschinen und Veröffentlichung

## Jetzt live
Die Startseitenkarten für Odoo-Events 9 (Kornwestheim), 10 (Reutlingen) und 11 (Nürtingen) öffnen die passenden App-Eventseiten. Unbekannte Events behalten als Rückfall ihren Odoo-Link. „Besuchertickets“, Händler-Tischbuchung, Karten, gedruckte QR-Codes (einschließlich `/app`) und die bisherigen öffentlichen Odoo-Eventseiten bleiben unverändert.

## Domain-Stand am 12. Dezember
Die öffentliche DNS-Abfrage zeigt STRATO-Nameserver für `tracacon.de` und keinen A- oder CNAME-Eintrag für `app.tracacon.de`. Ein [normaler Worker-Custom-Domain-Eintrag](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) setzt eine aktive Zone bei Cloudflare voraus. Deshalb vor der Messe keine Nameserver oder Mail-Einträge ändern und keinen Tarif buchen. Nach der Messe zuerst die DNS-Zone einschließlich Website-, Mail- und Verifizierungseinträgen sichern und mit den vorhandenen Domain-/Cloudflare-Rechten den kleinsten geeigneten Weg wählen. Die jetzigen App-Verlinkungen funktionieren auch ohne eigene Subdomain.

## Vor der Freigabe
1. Erst `app.tracacon.de` als eigenen Host am bestehenden Worker `tracacon-app` mit gültigem TLS bereitstellen. Vorher DNS-Zuständigkeit und vorhandene Einträge prüfen. **Nicht** `www.tracacon.de`, Root-Domain, Mail-DNS oder EVENTIM umstellen.
2. Auf dieser Domain ohne Indexfreigabe echte Tests durchführen: eventgenaue Links, Gast, Login und Links aus Bestätigungsmails, Rückkehr zum Event, Händlerbuchung, Ticketlink, 3D-Rundgang, Preis-Check und Installation auf iOS/Android. Bestehende Konten nicht migrieren; Browser-Sitzungen wechseln nicht automatisch den Host. Erlaubte Auth-Rücksprungziele, CORS und vorhandene QR-Routen nicht unbesehen ändern.
3. SEO-Umzug nach der Messe. Alte Odoo-URLs vorab einzeln abgleichen und bei einem echten Umzug dauerhaft auf das jeweilige neue Gegenstück weiterleiten. Händler-Registrierung mit `?tisch=1`, `/app`, Rechtstexte und gedruckte QR-Pfade niemals pauschal auf den Feed umleiten. Bis zur tatsächlichen Umstellung bleiben die Odoo-Eventseiten die Suchziele.
4. Erst dann `TRACACON_EVENT_INDEX=1` am Produktions-Worker setzen. Nur veröffentlichte deutsche App-Eventseiten auf exakt `app.tracacon.de` dürfen dann in die Suche. Der technische Worker-Host, englische Pilotseiten, Login, QR, Team- und Profilbereiche bleiben auf `noindex`. Danach `https://app.tracacon.de/sitemap.xml` und die drei Event-URLs ohne Login prüfen und in Search Console kontrollieren. Zurückschalten: Variable entfernen.
5. Sichtbare Daten mit Eventim und Veranstaltungsort abgleichen. Der New-Year-Termin hat widersprüchliche Angaben zum Ende. Keine Endzeit oder Angebotspreise für Suchmaschinen aus unbestätigten Quellen übernehmen. Der Pilot liefert bei vollständiger Anschrift Name, Start, Ort und Veranstalter; keine Garantie für Rich Results oder Ranking.

## Separates Store-Projekt
Kein Store-Konto, keine Zahlung und kein Store-Release sind Teil dieser Änderung. Für den späteren Direktstart: iOS Universal Links und Android App Links auf dem bestätigten eigenen Host; auf beiden Geräten mit und ohne installierte App testen. Native Kamera-, Mitteilungs- und Check-in-Erfahrung prüfen, statt eine Website unverändert als Store-App einzureichen. Odoo bleibt die Datenquelle für Termine und Buchungen, Supabase für App-Konten. Store-Anmeldung oder Produktionseinreichung erst nach gesonderter Entscheidung über Betreiberkonto und Rechte.

## Von der Veranstaltungsseite zur Tauschverabredung

- Homepage im Gastmodus öffnen. Auf den drei Terminkarten müssen Name, Datum, EVENTIM-Ziel und die App-Seite zum selben Termin gehören. Auf iPhone und Android außerdem den Link aus Instagram und aus der installierten Web-App aufrufen.
- Auf der App-Terminseite führt „Karte mitbringen“ zum Bereich mit den angekündigten Inseraten. Direkter Einstieg in diesen Abschnitt über `#mitbringen`. Lesen bleibt ohne Anmeldung möglich. Erst die Wahl einer eigenen Karte benötigt ein Profil.
- Bei Anmeldung über diesen Knopf bleibt die Event-ID für bis zu 30 Minuten im selben Browser erhalten. Check-in, Stationsscan und Preis-Check haben weiter Vorrang. Bei einem neuen Profil folgt die Rolle, dann die Auswahl. Eine andere App oder ein anderer Browser übernimmt diesen Cookie nicht.
- Unter „Aus meiner Sammlung und meinen Inseraten“ eine eigene Karte suchen, Fotos, Tauschoption, Übergabe und Termin prüfen. Vor dem Speichern mit einem zweiten Konto kontrollieren, dass die private Karte weiterhin privat ist. Nach dem Speichern das Inserat vom Event aus öffnen, Kontakt aufnehmen und einen Treffpunkt in der Trade Area vereinbaren. Nach dem Tausch das Inserat abschließen.
- Unter Team → Termine → Messe prüfen die öffentlichen Ziele und die tatsächlich erkannten Händlerprofile prüfen. Die Anzeige liest Daten. Ein fehlendes App-Profil bedeutet keinen freien Tisch. Mehrdeutige Konten per Händlerfreigabe klären. Für DAS K außerdem Terminverknüpfung, Stationen und Zeitfenster in der Regie prüfen. Die Anzahl aktiver Stationen bestätigt weder die Aufstellung noch einen gedruckten QR-Code.

## Drei Terminkarten für die Generalprobe

Unter **Team → Termine → Messe prüfen** gibt es für den gewählten Termin getrennte Wege zur Startseite, zur App, zum Odoo-Termin, zu den Händlertischen und zum Ticketshop. Die App prüft den deutschen Kalendertag gegen die folgende Momentaufnahme. Sie fragt dabei keine fremden Webseiten ab und ändert keine Preise oder Buchungen. Nach einer bestätigten Verlegung auch die Vergleichsdaten in `src/lib/event-review.ts` und die Tests aktualisieren.

| Odoo | Datum und Veranstaltung | Vergleichsseite | Was zu prüfen ist |
| --- | --- | --- | --- |
| 9 | 03.01.2027 · Kornwestheim | [DAS K](https://www.tracacon.de/event/new-year-cardshow-stuttgart-03-01-2027-9/register) | Early, regulär und Late getrennt abgleichen. Auch Endzeit im Kalender und bei EVENTIM prüfen. |
| 10 | 03.04.2027 · Reutlingen | [Stadthalle](https://www.tracacon.de/event/reutlingen-cardshow-2027-03-04-2027-10/register) | Der Gast bleibt beim April-Termin. Er sieht keinen Kornwestheimer Hallenplan. |
| 11 | 09.05.2027 · Nürtingen | [K3N](https://www.tracacon.de/event/tracacon-nurtingen-2027-09-05-2027-11/register) | Der Ticketlink gehört zum Mai-Termin. Die Händleransicht zeigt die Tische dieser Veranstaltung. |

Vergleichsstand vom 13.12.2026 nach den öffentlich auffindbaren Veranstaltungsseiten. Ein passendes Datum bestätigt weder die Verfügbarkeit noch die Funktion der Links. [Startseite](https://www.tracacon.de/) und [Flyereinstieg](https://www.tracacon.de/app) gesondert auf beiden Handys öffnen. Von dort aus die Veranstaltung auswählen und mit der Besucheransicht vergleichen. Vor der Zahlung abbrechen. Wenn ein Ticketziel unklar ist, die Datenquelle in Odoo prüfen.

### Probe im DAS K

- Mit einem freigegebenen Händler an Stand 9 einsteigen, mit dem Gast das Profil öffnen und zurückkehren. Die Figur bleibt beim berechtigten Konto. Abmelden und erneut verbinden. Auf dem zweiten Handy den Status vergleichen. Im 2D-Plan die Schilder mit der [Zuordnung](STANDNUMMERN.md) und dem [Bild der Homepage](../public/hallenplan/new-year-cardshow-2027.jpg) abgleichen. Die internen IDs 42 bis 44 mit den Buchungen prüfen.
- Anmeldung und Tausch mit zwei Testkonten proben. Der zweite Sammler sieht das Angebot erst nach Freigabe. Beim Wechsel der Privatsphäre auch den Bildzugriff prüfen. Eine bloß ausgeblendete Vorschau reicht dafür nicht.
- Mit Testdaten Station, Gastübernahme und Wiederholung proben. Die vollständige Händler-Challenge gibt genau ein zusätzliches Los. Die 3D-Probe darf kein echtes Los erzeugen.
- Mit zwei Teamgeräten und Anzeige die [Kasse](KASSE.md) und den [Einlass](EINLASS.md) proben. Direktverkauf, doppelten Einlassversuch, Blockwechsel, verspätete Gruppe und manuellen Stopp durchspielen. Vorverkauf und tatsächliche Personenzahl getrennt erfassen. Bei Verbindungsverlust keine Freigabe aus einem alten Bildschirm ableiten.
- Offene Punkte mit Datum, Gerät und betroffener Funktion festhalten. Keine echten QR-Inhalte, Zugangsdaten oder Besucherlisten in den Prüfbericht kopieren.
