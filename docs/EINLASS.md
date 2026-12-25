# Einlasssteuerung

**Profil → Team → Einlasssteuerung → Event.** Zuerst „Probe starten“. Die Probe hat eigene Nummern und ist nur für Team/Admin sichtbar. „Echter Einlass“ läuft erst im Zeitraum vier Stunden vor dem Event bis vier Stunden nach dem veröffentlichten Ende. Beide verwenden dieselbe App und denselben Bildschirmablauf.

## Monitor am Eingang

Ein Monitor für alles: Einlasszeiten, Einlassstopp mit Uhr, „Halle voll“ und Wartenummern. Gesteuert wird er auf der Einlassseite unter **Profil → Team → Einlasssteuerung → Event**.

1. **Einlasszeiten für den Monitor** aufklappen. Early Access und Late Access an- oder abwählen, Zeiten eintragen, **Zeiten speichern**. Offene Monitore übernehmen Änderungen in etwa einer halben Minute. Ohne Zeiten zeigt der Monitor nur den Stand des Teams.
2. **Monitoransicht öffnen**, einmal **Ton an** drücken, dann Vollbild. Nach jedem Neuladen muss der Ton neu angeschaltet werden (Vorgabe der Browser).
3. **Ausprobieren (Probe)** öffnet denselben Monitor mit Knöpfen für jede Öffnung, Einlassstopp, „Halle voll“ und Wartenummern. Das wirkt nur auf die Probe und ist nur für Team und Admins.
4. **Eigene Musik wählen** speichert die Datei nur auf diesem Gerät. Sie läuft in Schleife und wird bei Ansagen leiser.

Das Team geht immer vor den Zeiten:

- **Einlassstopp mit Timer:** „Booster-Pause“ mit großer Uhr, Hinweis auf Wartenummern und QR-Code fürs Handy. Korrekturen laufen sichtbar auf der Uhr mit.
- **Halle voll:** „Booster-Pause“ ohne Uhr bis zur Freigabe.
- **Wartenummern:** Sobald Nummern vergeben sind, zeigt die Tafel „Einlass nach Nummern“ und beim Aufruf groß die aufgerufenen Nummern, mit kurzem Gong.
- **Einlass schließen:** „Kein Einlass mehr“.

Fehlt die Verbindung länger als etwa 45 Sekunden, steht auf der Tafel nur noch „Bitte auf das Team achten“. Rund um eine Öffnung passiert das sofort, damit der Monitor nie ohne bestätigten Teamstand eine Öffnung ankündigt. Ein Einlassstopp bleibt auch nach dem eingetragenen Messe-Ende stehen. Die Zeiten sind ein Fahrplan, keine Kapazitätsentscheidung. Die Tageskasse behält ihre eigene Monitoransicht.

Bilder und Töne liegen in `public/park`, die Rechnung in `src/lib/park-monitor.ts`. Pikachu und Gengar stammen vom Messeplakat, gezeichnet von CB-Art. Braucht die Datenbank-Datei `20261224160000_einlasszeiten.sql`.

## Volle Halle

**Halle voll · bis zur Freigabe stoppen** funktioniert auch während eines Countdowns und bei leeren Eingabefeldern. Das setzt den geplanten automatischen Aufruf auf null. Die Wartenummern und die offenen bezahlten Gruppen bleiben erhalten. Die Kasse lässt sich separat steuern. Die eingestellte Zeit und die tatsächliche Personenzahl sind voneinander unabhängig.

Die Einlassleitung gleicht Ein- und Ausgänge, offene Ticketansprüche und Wiedereinlass ab. Erst dann auf **Freigabe prüfen** und **Plätze bestätigt · Einlass öffnen** tippen. Vorherige Aufrufe werden wieder sichtbar. Neue Nummern werden erst auf ausdrücklichen Aufruf freigegeben. Bei Verbindungsverlust die Tür vor Ort geschlossen halten.

## Zeitlich begrenzte Pause

1. „Einlass (Grün)“ zeigt den normalen Einlass. Bei Bedarf Dauer in Minuten und Größe der ersten Gruppe wählen (0 = kein automatischer Aufruf) und „Einlassstopp mit Timer“ drücken. **Erst dann** Wartenummern einzeln ausgeben und je einer Person mitgeben. Gepäck, Tickets und Drehkreuze bleiben unberührt.
2. Monitoransicht öffnen, HDMI-Bildschirm wählen oder das Fenster darauf ziehen und „Vollbild hier“ verwenden. Escape beendet Vollbild. Die Ansicht zeigt die Schätzung und in Rot den Stopp. Das Maskottchen bewegt sich zum Ziel. Die Farbe der Zahl geht von Rot über Orange zu Grün; Zeitkorrekturen behalten die ursprüngliche Skala. Bei null wird die Anzeige **automatisch grün** und ruft die vorab festgelegte Gruppe auf. Es werden nur tatsächlich ausgegebene Nummern aufgerufen. Die Gruppengröße lässt sich bis zum Ablauf ändern.
3. Sobald die Türbesetzung das passende Kontingent vor Ort bestätigt, die Zahl für „Weitere freigeben“ eingeben und den automatisch berechneten Bereich bestätigen. „Einlass schließen“ bricht einen etwaigen Timer ab und zeigt Gästen „Kein Einlass mehr. Es tut uns leid.“ Ein zweites Gerät kann eine überholte Vorschau nicht versehentlich bestätigen. Die Anzeige zeigt den aktuellen Bereich und bis wohin aufgerufen ist. Erst nach gültiger Ticketprüfung eine Person als eingelassen markieren. Später eintreffende aufgerufene Personen beim Team prüfen; die Nummern werden nicht gelöscht.
4. Den Einlass-QR aus der Teamansicht separat ausgeben. Er öffnet den öffentlichen Status, nicht die Nummernvergabe und nicht den Messepass. Gäste merken sich auf dem Handy ihre Nummer und können in derselben geöffneten App einen Ton aktivieren. Der Hinweis erscheint über anderen App-Ansichten, nicht als Push bei geschlossener App. Namen, Tickets und Telefonnummern werden nicht gespeichert.
5. Sind Netzwerk oder Monitor weg, keine zweite digitale Nummernfolge beginnen. Ein Teammitglied übernimmt die zuletzt bestätigte Nummernliste, Papier/Ansage verwenden und die digitale Ausgabe bis zum Abgleich stehen lassen. Vor dem Event mit zwei Teamgeräten, einem Gastgerät und echtem HDMI-Bildschirm testen. Im Hallen-WLAN mit vielen gleichzeitig wartenden Geräten prüfen: Der Status ist anonym und wird kurz am Rand zwischengespeichert, Änderungen können auf Handys einige Sekunden später ankommen. Eine Person entscheidet die Hallenfreigabe; der Timer allein prüft weder Kapazität noch Tickets.

Nach der Grundmigration `20261217100000_einlass_warteschlange.sql` das Update `20261217110000_einlass_erste_gruppe.sql` vor dem Merge anwenden. Keine Änderung an bestehenden Gewinnspiel-, Händler- oder Ticketdaten.

### Tageskasse und Abhaken
Unter **Profil → Team → Einlasssteuerung → Event** wählt ihr oben **Einlass** oder **Tageskasse**. Beide starten bei Nummer 1, haben getrennte Proben, QR-Codes, Timer, Kontingente und Beameransichten. Ein Kauf oder der tatsächliche Einlass wird erst am Schalter bestätigt. Den Tageskassen-QR nicht als Einlass-QR aushängen.

Unter **Noch offen** eine bereits aufgerufene Nummer antippen oder eingeben. Nach Ticketprüfung **Als eingelassen markieren**, an der Tageskasse nach dem Bezahlen **Ticket verkauft**. Falls jemand nicht mehr kommt: **Nicht erschienen**. Die Zahl der noch nachzubesetzenden Plätze erscheint darunter; **Anzahl fürs Nachrücken übernehmen** füllt die nächste Gruppe vor. Nach dem Aufruf sinkt der Zähler. Eine als nicht erschienen markierte Nummer nur vor dem nächsten Aufruf wieder aktivieren, damit kein Platz doppelt belegt wird.

Zusätzliche Migration vor dem Update: `20261217120000_einlass_tageskasse.sql`. Die vorhandenen Nummern bleiben in der Schlange **Einlass**.

### Reparatur bei „column q.closed does not exist“
Wenn das Tageskassen-SQL im Supabase SQL Editor an `q.closed` abbricht, nicht die ursprüngliche Datei erneut ausführen. Stattdessen nach der Grundmigration das vollständige Skript `20261217130000_einlass_tageskasse_reparatur.sql` in einer neuen Abfrage ausführen. Es ergänzt die fehlenden Schritte der beiden Folge-Dateien, lässt Nummern stehen und kann auch erneut ausgeführt werden. Die Ergebnistabelle zeigt **Einlass und Tageskasse bereit**.


## Aktualisierung nach dem Direktverkauf

Zunächst die [lesende Prüfung](../supabase/pruefen/fehlende-teile.sql) durchführen. Nach [Blockaufrufen](../supabase/migrations/20261218110000_kasse_einlassbloecke.sql) und [Direktverkauf](../supabase/migrations/20261218120000_kasse_direktverkauf.sql) die [Kapazitätssperre](../supabase/migrations/20261219100000_einlass_kapazitaet.sql) installieren. Nur fehlende Schritte anwenden. Alle Geräte neu laden und die manuelle Sperre vor dem echten Einsatz im Probebetrieb prüfen. Der Server verhindert während der Sperre auch die Buchung eines Zutritts auf einem zweiten Gerät. Neu verkaufte Karten bleiben gültig.
