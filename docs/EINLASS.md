# Einlasssteuerung

**Profil → Team → Einlasssteuerung → Event.** Die Einlasssteuerung sehen und bedienen nur Admins. Das Team hat an derselben Stelle nur die **Tageskasse**. Tickets prüfen und bezahlte Gruppen einlassen geht deshalb nur mit einem Admin-Konto. Zuerst „Probe starten“. Die Probe hat eigene Nummern und ist nur für Team/Admin sichtbar. „Echter Einlass“ läuft erst im Zeitraum vier Stunden vor dem Event bis vier Stunden nach dem veröffentlichten Ende. Beide verwenden dieselbe App und denselben Bildschirmablauf.

## Eigene Figuren der Gäste auf dem Monitor

1. Gäste melden sich an, öffnen beim Termin den 3D-Rundgang. Als Erstes kommt die Figur. Der Schalter „Meine Figur auf den Messe-Monitoren zeigen“ ist freiwillig und anfangs aus.
2. Das Team prüft unter **Profil → Team → Figuren auf dem Monitor** Bild und Nickname und gibt frei oder lehnt ab. Vorher ist nichts öffentlich.
3. Freigegebene Figuren kommen nach höchstens etwa einer Minute in die zufällige Schleife beider Monitore. Je mehr Gäste mitmachen, desto öfter, höchstens etwa jedes zweite Mal.
4. „Herunternehmen“ durch das Team oder ein entferntes Häkchen wirkt auf den Monitoren ebenfalls nach etwa einer Minute. Eine geänderte Figur muss neu freigegeben werden.

Eine Woche nach dem Messe-Ende löscht der nächste Terminabgleich alle Einträge samt Bildern. Braucht `20261225180000_monitorfiguren.sql`; ohne die Datei bleibt das Häkchen verborgen. Regeln: `tests/db/monitorfiguren.test.ts`, Ablauf: `tests/e2e/monitorfigur_flow.py` (mit `entry_desk_mock.py`).

## So läuft der Einlass (ein System für alles)

Seit `20261225220000_einlass_ordnen.sql` gilt eine einfache Ordnung:

- **Drei Zustände:** Oben in **Einlass steuern** stehen nur **Offen**, **Pause** und **Geschlossen**. Bei **Pause** wählt ihr einen Grund für den Monitor (Halle verteilt sich, Stau an der Garderobe, Halle voll, kurze Pause) und eine Dauer (5 bis 60 Min.) oder **Bis zur Freigabe**. „Bis zur Freigabe“ wählt von selbst den Grund „Halle voll“. Läuft die Pause schon, lässt sich der Grund antippen und ändern; Gäste sehen ihn auf dem Monitor und am Handy. Jeder bestätigte Pausengrund hat eine passende Ansage; „Halle voll“ wird nur beim gleichnamigen Grund gesprochen.
- **Eine Schlange:** Es gibt nur noch die Einlass-Schlange. Während einer Pause bekommen Neuankömmlinge eine Einlass-Nummer, Käufer an der Tageskasse automatisch (so viele Nummern wie Personen). Die getrennten „bezahlten Gruppen in Blöcken“ gibt es nicht mehr.
- **K und E:** Nummern der Tageskasse heißen „K 12“, Nummern am Einlass „E 12“. So verwechselt niemand die beiden Schlangen.
- **Ein Ticket pro Person:** Jede verkaufte Person bekommt eine eigene Ticketnummer aus sechs Zeichen (z. B. „FTW HAA“). Am Einlass unter **Ticket der Tageskasse prüfen** eintippen: **Diese Person einlassen** oder **Alle … einlassen** für den ganzen Kauf. Jede Nummer geht nur einmal. Alte Codes „TK-…“ gelten weiter für den ganzen Kauf. EVENTIM-Tickets wie gewohnt extra scannen.
- **Menüpunkt Belegungsmonitor:** In der Teamübersicht steht der Belegungsmonitor als eigener Punkt (`/team/hallenzaehler`). Dort Event wählen, dann **Probe starten** oder **Echter Messetag**. Der echte Zähler öffnet erst 4 Stunden vor Beginn; davor zeigt die Seite einen Hinweis mit Link zur Probe.
- **Belegungsmonitor mit Zählstellen** (seit `20261225230000_hallenzaehler_stationen.sql`): Die Belegung setzt sich zusammen aus **gescannten Tickets** (Gesamtzahl vom Ticketscanner, regelmäßig nachtragen, bei vollem Einlass alle 5 bis 10 Minuten) **+ Personen mit Bändchen** am Eingang (Tageskasse, Wiedereinlass) **− Personen am Ausgang**, dazu eine Korrektur durch Admins. Auf der Handyseite (**Einlass-Termine → Belegungsmonitor**) wählt jedes Teammitglied seine Zählstelle: „Eingang · Bändchen“, „Ausgang“ oder „Ticketscanner“. Mehrere Leute können an derselben Stelle zählen; jeder Tipp bleibt mit Konto gespeichert, „−1 · vertippt“ nimmt einen eigenen Tipp zurück. Das Handy merkt sich die Zählstelle auch nach dem Neuladen. Gescannte Tickets nie zusätzlich tippen. Die zentrale Übersicht steht in der Einlasssteuerung und unten auf der Handyseite: Belegung, Höchstzahl mit Warnung ab 90 %, woraus sich die Zahl zusammensetzt, wer gerade wo zählt (grüner Punkt) und der rote Hinweis „Belegung unsicher“, wenn der Scannerstand fehlt oder älter als 10 Minuten ist oder das Gerät keine Verbindung hat. Tageskassen-Käufer stehen dort nur als Hinweis; sie zählen am Bändchen-Zähler. Höchstzahl und Korrektur setzen nur Admins; Scannerstände und Korrekturen stehen im Protokoll.
  - **Die Zahl ist eine Schätzung.** Der Scannerstand wird von Hand nachgetragen, ist also nicht live. Bei 800 Personen in 30 Minuten fehlen nach 15 Minuten ohne Nachtragen schnell 400 Vorverkaufs-Tickets. Deshalb steht unter der Zahl immer „Schätzung · Scannerstand von … Uhr“. Ist der Stand älter als 10 Minuten oder fehlt er, wird der Balken grau statt grün und ein roter Hinweis „Belegung unsicher“ erscheint. Das gilt auch, wenn das Gerät länger als 15 Sekunden keine Antwort bekommt: Dann steht dort „Keine Verbindung“, und der Stand altert auf dem Gerät trotzdem weiter.
  - **Eine verantwortliche Person plus Vertretung** zählt die Gesamtzahl aller Scanner zusammen und trägt sie ein, bei vollem Einlass alle 5 bis 10 Minuten.
  - **Keine automatische Freigabe.** Die App öffnet den Einlass nie von selbst. Vor einer Freigabe nach einer Einlasspause: Stand aller Scanner zusammenzählen, frisch nachtragen, dann entscheidet die Einlassleitung.
  - **Korrektur erst nach frischem Scannerstand** (jünger als 10 Minuten). Sonst würde eine Korrektur noch nicht erfasste Scans ausgleichen, und beim nächsten Nachtragen zählten sie doppelt. Die Höchstzahl lässt sich immer ändern.
  - Ein eigener Zähler der Halle oder des Sicherheitsdienstes bleibt als Rückfallebene getrennt. Wer Tickets einlassen und Pausen setzen darf, regeln weiter die bestehenden Rollen.
  - **Probe vor der Messe:** Scannerstand eintragen, 15 Minuten warten (Hinweis „Belegung unsicher“ prüfen), ein paar Bändchen rein und Leute raus tippen, dann den aktuellen Gesamtstand nachtragen und erst danach eine Korrektur testen.
- **Frühe Gäste:** Ab einer Stunde vor der ersten Öffnung zeigt der Monitor eine große Uhr mit Tipps (Early Access zuerst, App holen), in den letzten zehn Minuten die Uhr bildschirmfüllend. In der Probe gibt es dafür den Knopf **1 Stunde vor Beginn**.

## Monitor am Eingang

Ein Monitor für alles: Einlasszeiten, Einlasspause mit Uhr, „Halle voll“ und Wartenummern. Gesteuert wird nur im Menü unter **Profil → Team → Einlasssteuerung → Event**. Auf dem Monitor selbst gibt es nichts zu bedienen.

1. **Monitor öffnen** öffnet ein eigenes Fenster für die Besucher. In Chrome und Edge landet es nach einmaliger Erlaubnis gleich auf dem zweiten Bildschirm, sonst dorthin ziehen.
2. **Vollbild auf dem Monitor** und **Ton an** im Menü drücken. Lehnt der Browser ab, einmal direkt auf den Monitor klicken.
3. Die **Vorschau** im Menü zeigt dasselbe Bild wie der Monitor. Oben steht, ob der Monitor läuft, ohne Internet ist oder noch etwas anderes zeigt, zum Beispiel die Probe. Dann lässt er sich mit einem Knopf umschalten.
4. Der Monitor läuft weiter, wenn im Menü die Seite gewechselt oder neu geladen wird, und wird danach wiedergefunden. Einlass und Tageskasse haben je ein eigenes Fenster. Für beide gleichzeitig auf eigenen Bildschirmen braucht der Rechner zwei zusätzliche Bildschirme.
5. **Einlasszeiten für den Monitor** aufklappen, Early Access und Late Access an- oder abwählen, **Zeiten speichern**. Ohne Zeiten zeigt der Monitor nur den Stand des Teams.
6. In der **Probe** lässt sich im Menü zusätzlich die Uhr verstellen. Alles dort wirkt nur auf die Probe.
7. **Lautstärke und Musik:** Eigene Musik bleibt nur auf diesem Rechner, läuft in Schleife und wird bei Ansagen leiser.

Vorschau und Einlasssteuerung gehen auch vom Handy oder Tablet aus. Ob ein Monitor offen ist, Vollbild und Ton erkennt und steuert das Menü nur auf demselben Rechner im selben Browser (`src/lib/monitor-link.ts`).

Das Team geht immer vor den Zeiten:

- **Einlasspause mit Timer:** „Booster-Pause“ mit großer Uhr, dem gewählten Grund und QR-Code fürs Handy. Korrekturen laufen sichtbar auf der Uhr mit.
- **Pause bis zur Freigabe:** „Booster-Pause“ mit Grund, ohne Uhr.
- **Wartenummern:** Sobald Nummern vergeben sind, zeigt die Tafel „Einlass nach Nummern“ und beim Aufruf groß die aufgerufenen Nummern, mit kurzem Gong.
- **Einlass schließen:** „Kein Einlass mehr“.

Öffnet oder schließt die Tageskasse, sagt der Monitor am Eingang das von allein an: eine Durchsage (`kasse-auf.mp3`, `kasse-zu.mp3`, nur bei eingeschaltetem Ton) und rund 25 Sekunden lang ein breiter Balken unten. Nummern und Uhr bleiben sichtbar. Läuft gerade eine Ansage oder der Countdown, wartet die Durchsage.

Fehlt die Verbindung länger als etwa 45 Sekunden, steht auf der Tafel nur noch „Bitte auf das Team achten“. Rund um eine Öffnung passiert das sofort, damit der Monitor nie ohne bestätigten Teamstand eine Öffnung ankündigt. Eine Einlasspause bleibt auch nach dem eingetragenen Messe-Ende stehen. Die Zeiten sind ein Fahrplan, keine Kapazitätsentscheidung. Die Tageskasse behält ihre eigene Monitoransicht.

Bilder und Töne liegen in `public/park`, die Rechnung in `src/lib/park-monitor.ts`. Die Gestaltung folgt den Instagram-Beiträgen (Kritzelwand, Montserrat kursiv, Pinselstreifen, Comicfiguren). Schrift, Uhr und QR-Code stehen still. Dahinter läuft eine Szene ohne festen Ablauf: Strichzeichnungen und Papierschnipsel steigen auf, das Axolotl wiegt sich ruhig, neigt sich zu vorbeikommenden Freunden und hüpft kurz. Die Originalzeichnungen werden nur als Ganzes bewegt und nie verbogen. Wer mitmacht, steht in `src/lib/park-friends.ts` (`PARK_FRIENDS`), die Bewegung in `src/lib/park-scene.ts`. Eine Person oder ein Logo kommt mit einer Zeile und einem Bild dazu und verschwindet mit der Zeile wieder. Die Reihenfolge ist zufällig; wer lange nicht zu sehen war, kommt wahrscheinlicher dran. Ohne Grafikbeschleunigung oder bei „Bewegung reduzieren“ steht das Axolotl still. Pikachu an der Pausenuhr stammt vom Messeplakat, gezeichnet von Zebi Art. Braucht die Datenbank-Datei `20261224160000_einlasszeiten.sql`.

## Volle Halle

**Pause → Bis zur Freigabe** funktioniert auch während eines Countdowns und bei leeren Eingabefeldern. Das setzt den geplanten automatischen Aufruf auf null. Die Wartenummern und die offenen bezahlten Gruppen bleiben erhalten. Die Kasse lässt sich separat steuern. Die eingestellte Zeit und die tatsächliche Personenzahl sind voneinander unabhängig.

Die Einlassleitung gleicht Ein- und Ausgänge, offene Ticketansprüche und Wiedereinlass ab. Erst dann auf **Offen** und **Plätze bestätigt · Einlass öffnen** tippen. Vorherige Aufrufe werden wieder sichtbar. Neue Nummern werden erst auf ausdrücklichen Aufruf freigegeben. Bei Verbindungsverlust die Tür vor Ort geschlossen halten.

## Zeitlich begrenzte Pause

1. **Pause** antippen, Grund und Dauer wählen. Unter „Mehr“ lassen sich eine eigene Dauer und die Anzahl für den ersten Aufruf einstellen (0 = kein automatischer Aufruf). Dann „Einlasspause starten“ drücken. **Erst dann** Wartenummern einzeln ausgeben und je einer Person mitgeben. Gepäck, Tickets und Drehkreuze bleiben unberührt.
2. „Monitor öffnen“ und „Vollbild auf dem Monitor“ drücken. Escape beendet Vollbild. Die Ansicht zeigt die Schätzung und in Rot den Stopp. Das Maskottchen bewegt sich zum Ziel. Die Farbe der Zahl geht von Rot über Orange zu Grün; Zeitkorrekturen behalten die ursprüngliche Skala. Bei null wird die Anzeige **automatisch grün** und ruft die vorab festgelegte Gruppe auf. Es werden nur tatsächlich ausgegebene Nummern aufgerufen. Die Gruppengröße lässt sich bis zum Ablauf ändern.
3. Sobald die Türbesetzung das passende Kontingent vor Ort bestätigt, unter „Aufrufen“ die Zahl eingeben und den automatisch berechneten Bereich bestätigen. „Einlass schließen“ bricht einen etwaigen Timer ab und zeigt Gästen „Kein Einlass mehr. Es tut uns leid.“ Ein zweites Gerät kann eine überholte Vorschau nicht versehentlich bestätigen. Die Anzeige zeigt den aktuellen Bereich und bis wohin aufgerufen ist. Erst nach gültiger Ticketprüfung eine Person als eingelassen markieren. Später eintreffende aufgerufene Personen beim Team prüfen; die Nummern werden nicht gelöscht.
4. Der QR-Code steht bei Stopp und Wartenummern auf dem Monitor. Er öffnet den öffentlichen Status, nicht die Nummernvergabe und nicht den Messepass. Gäste merken sich auf dem Handy ihre Nummer und können in derselben geöffneten App einen Ton aktivieren. Der Hinweis erscheint über anderen App-Ansichten, nicht als Push bei geschlossener App. Namen, Tickets und Telefonnummern werden nicht gespeichert.
5. Sind Netzwerk oder Monitor weg, keine zweite digitale Nummernfolge beginnen. Ein Teammitglied übernimmt die zuletzt bestätigte Nummernliste, Papier/Ansage verwenden und die digitale Ausgabe bis zum Abgleich stehen lassen. Vor dem Event mit zwei Teamgeräten, einem Gastgerät und echtem HDMI-Bildschirm testen. Im Hallen-WLAN mit vielen gleichzeitig wartenden Geräten prüfen: Der Status ist anonym und wird kurz am Rand zwischengespeichert, Änderungen können auf Handys einige Sekunden später ankommen. Eine Person entscheidet die Hallenfreigabe; der Timer allein prüft weder Kapazität noch Tickets.

Nach der Grundmigration `20261217100000_einlass_warteschlange.sql` das Update `20261217110000_einlass_erste_gruppe.sql` vor dem Merge anwenden. Keine Änderung an bestehenden Gewinnspiel-, Händler- oder Ticketdaten.

### Tageskasse und Abhaken
Der Kassenmonitor ist aufgebaut wie der am Eingang, oben rechts steht „Tageskasse“. Er zeigt offen, die gerufene Nummer, Warten, Pause und geschlossen (`src/components/entry/desk-stage.tsx`). Sind alle gerufenen Nummern bedient, steht dort wieder „Tageskasse offen“.

Unter **Profil → Team → Einlasssteuerung → Event** wählt ihr oben **Einlass** oder **Tageskasse**. Beide starten bei Nummer 1, haben getrennte Proben, QR-Codes, Timer, Kontingente und Beameransichten. Ein Kauf oder der tatsächliche Einlass wird erst am Schalter bestätigt. Den Tageskassen-QR nicht als Einlass-QR aushängen.

Unter **Noch offen** eine bereits aufgerufene Nummer antippen oder eingeben. Nach Ticketprüfung **Als eingelassen markieren**, an der Tageskasse nach dem Bezahlen **Ticket verkauft**. Falls jemand nicht mehr kommt: **Nicht erschienen**. Die Zahl der noch nachzubesetzenden Plätze erscheint darunter; **Anzahl fürs Nachrücken übernehmen** füllt die nächste Gruppe vor. Nach dem Aufruf sinkt der Zähler. Eine als nicht erschienen markierte Nummer nur vor dem nächsten Aufruf wieder aktivieren, damit kein Platz doppelt belegt wird.

Zusätzliche Migration vor dem Update: `20261217120000_einlass_tageskasse.sql`. Die vorhandenen Nummern bleiben in der Schlange **Einlass**.

### Reparatur bei „column q.closed does not exist“
Wenn das Tageskassen-SQL im Supabase SQL Editor an `q.closed` abbricht, nicht die ursprüngliche Datei erneut ausführen. Stattdessen nach der Grundmigration das vollständige Skript `20261217130000_einlass_tageskasse_reparatur.sql` in einer neuen Abfrage ausführen. Es ergänzt die fehlenden Schritte der beiden Folge-Dateien, lässt Nummern stehen und kann auch erneut ausgeführt werden. Die Ergebnistabelle zeigt **Einlass und Tageskasse bereit**.


## Aktualisierung nach dem Direktverkauf

Zunächst die [lesende Prüfung](../supabase/pruefen/fehlende-teile.sql) durchführen. Nach [Blockaufrufen](../supabase/migrations/20261218110000_kasse_einlassbloecke.sql) und [Direktverkauf](../supabase/migrations/20261218120000_kasse_direktverkauf.sql) die [Kapazitätssperre](../supabase/migrations/20261219100000_einlass_kapazitaet.sql) installieren. Nur fehlende Schritte anwenden. Alle Geräte neu laden und die manuelle Sperre vor dem echten Einsatz im Probebetrieb prüfen. Der Server verhindert während der Sperre auch die Buchung eines Zutritts auf einem zweiten Gerät. Neu verkaufte Karten bleiben gültig.

### Belegungsmonitor – Security-Gastzugang
- Das Team öffnet den Belegungsmonitor des Events (Probe oder Live) und erzeugt je Gastgerät genau einen Einmal-QR. Einladung 5 Minuten, Sitzung maximal 2 Stunden in der Probe bzw. 12 Stunden am Messetag, spätestens eine Stunde nach Veranstaltungsende. Zugang jederzeit durch ausstellendes Teammitglied oder Admin beendbar.
- Kein Konto, keine Team-/Adminrechte, kein Zugriff auf Eintrittspreise, Scanner-Gesamtstände, Kasse oder Kapazitätskorrektur. Nur Wahl der Zählstelle, bestätigte Tipps, Korrektur eigener Fehltipps und Beenden. Kein automatischer Einlassentscheid.
- DAS K (03.01.2027): ausschließlich Haupteingang und Hauptausgang als reguläre Zählstellen. Bändchen nur am Hauptausgang nach bestätigter Hallenregel; Wiedereinlass nur am Haupteingang. Die Seitentüren und Notausgänge werden überwacht, nicht regulär genutzt. Gescannte Erstbesucher gehen ausschließlich in den Scanner-Gesamtstand; Bändchen-Eintritte, die nicht zusätzlich vom Scanner erfasst werden (inkl. Tageskasse/Wiedereinlass), in die Eingangs-Zählung. Jeder echte Abgang zählt am Ausgang; vorhandene Bändchen nicht erneut ausgeben.
- Notausgänge bleiben jederzeit frei. Tatsächliche Sonderabgänge an anderen Türen unverzüglich der Einlassleitung melden und bei sicherer Gelegenheit getrennt dokumentieren; die Leitung gleicht die Belegung zentral ab. Keine Bändchen an Seitentüren und keine Zählung bei internen Durchgängen. Eine Evakuierung niemals für Zählung verzögern. Die interne Karte nutzt eine schematische Orientierung, keinen veröffentlichten Security-Aufstellungsplan.
- Jeder Gast-Tipp landet mit Gastkennung, Position und idempotenter Operations-ID im bestehenden Zähl-Ledger. Nur bestätigte Tipps gelten; bei Verbindungsverlust den gleichen Tipp erneut versuchen, sonst Einlassleitung informieren und manuellen Abgleich führen. Probe und Live bleiben getrennt. Bestehende Scannerfrische- und Korrekturregeln unverändert.
- Migration `20261229100000_belegungsmonitor_gast.sql` nach Zählstellen-Migration. Vor dem Event mit echten Handys einen Probe-QR, zwei Zählstellen, Reentry/Tageskassen-Gruppen, Sonderabgang, Verbindungsabbruch und Widerruf testen. Keine echte Buchung oder Einlassfreigabe durch den Test.

### Durchsagen und Tonsignale (Einlassmonitor)
Bei eingeschaltetem Monitor-Ton werden bestätigte öffentliche Statuswechsel angesagt: alle vier Pausengründe (auch vor Öffnung), Zeitkorrektur und Wechsel zur manuellen Pause, Wiederaufnahme, Schließung, neue Wartenummern und bezahlte Tageskassen-Aufrufe, Wartelisten-QR-Übergabe, Verbindungsverlust. Die bestehenden Phasen- und Abschlussansagen bleiben erhalten. Kurze, unterscheidbare Signale werden vor den neuen Ansagen abgespielt, die Musik wird abgesenkt. Nur bestätigte Zustandswechsel, keine Wiederholung beim Neuladen und keine Ansage von alten Aufrufen nach Netzverlust. Die Sprache für neue/dynamische Ansagen kommt vom deutschen Sprachsystem des Monitor-Browsers; bei deaktivierter/fehlender Sprachausgabe bleibt die Anzeige maßgeblich. Eine neue Meldung ersetzt eine laufende nicht mehr passende Ansage. Im Probemodus jede Pause mit Ton und echten Lautsprechern testen, einschließlich einer geänderten Wartezeit, neuen Nummer, manuellen Freigabe und Netzunterbrechung. Kein Ton wird von der Handy-Gastansicht oder Team-Vorschau abgespielt. Ein Sprachsignal oder eine Uhr ersetzt niemals Ticketprüfung oder Kapazitätsentscheidung.
