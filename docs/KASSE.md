# Tageskasse: Zählung und Kontrolle

Unter **Profil → Team → Tageskasse → Event** (Admins: **Einlasssteuerung → Event → Tab Tageskasse**) öffnet ihr zuerst eine **Probe**. Der Tab Tageskasse vergibt Nummern, auch wenn der Schalter geschlossen ist. Nummern antippen oder eingeben ist an der Kasse nicht nötig: **Nächste Nummer rufen**, Ticketkategorien und Zahlart wählen und erst nach erfolgter Zahlung bestätigen. Danach erscheint die nächste wartende Nummer. Wartenummern und interne Buchungsnummern sind getrennt und laufen jeweils fortlaufend.

Jede verkaufte Person bekommt eine eigene Ticketnummer (sechs Zeichen, z. B. „FTW HAA“). Nach dem Bezahlen stehen alle Nummern groß im grünen Kasten: abschreiben oder abfotografieren lassen. Sie sind **kein Kassenbeleg**. Im Tab **Einlass** prüft ein Admin sie unter **Ticket der Tageskasse prüfen** und lässt eine Person oder den ganzen Kauf ein, aber nur bei offenem Einlass. Die Tageskasse verkauft auch während einer Einlasspause weiter: Oben steht dann ein gelber Hinweis („Bitte vor dem Bezahlen sagen“), und Käufer bekommen automatisch Einlass-Nummern („E 1–3“), die im grünen Kasten stehen. Kassennummern heißen „K 12“. Die App scannt kein EVENTIM-Ticket und bucht keine Kartenzahlung. Die Belegung der Halle zeigt nur der [Hallenzähler](EINLASS.md).

Bei voller Halle die [manuelle Sperre](EINLASS.md) einsetzen. Das Ende eines Zeitfensters allein ist keine Kapazitätsentscheidung.

Admins können Zeiten und Preise je Event speichern. Die vorgeschlagenen Preise sind erst nach Prüfung zu übernehmen. Die echte Tageskasse zeigt den Kassenrechner nur mit gespeicherten und bestätigten Tageskassenpreisen des Events; die Beispielpreise der Startseite gibt es nur in der Probe (mit Hinweis). Der Abschluss weist Buchungen nach Zahlart, Stufe und Kassenkraft aus und stellt verkaufte und eingelassene Personen gegenüber. Stornos bleiben mit Betrag, Begründung, Person und Zeit erhalten. Eine stornierte Buchung vor Einlass erhält keinen Zutritt; für eine neue Buchung wird eine neue Wartenummer vergeben.

Die Echtaufzeichnung bleibt gesperrt, bis ein Admin die Preise bestätigt und sie ausdrücklich freigibt. Eine Beschriftung als „Zählung und Kontrolle“ allein entscheidet nicht, welche TSE-, Aufzeichnungs- oder Belegpflichten gelten. Vor Verwendung deshalb das konkrete Verfahren steuerlich klären. Die App ersetzt keine offiziell eingesetzte Kasse und verarbeitet selbst kein Bargeld oder Kartenentgelt.

## Reihenfolge vor dem Einsatz

Fehlen in der Datenbank Kassen-Dateien, holt [tageskasse-komplett.sql](../supabase/nachholen/tageskasse-komplett.sql) alle auf einmal nach. Vorhandene Daten bleiben.

1. Prüfen, ob die Einlass-Reparatur aus #197 bereits vorliegt. Eine ältere Reparatur nach der Kopplung nicht erneut ausführen.
2. Zuerst [Kasse und Kopplung](../supabase/migrations/20261218090000_kasse.sql), danach [Aufrufe und Rückkehr](../supabase/migrations/20261218100000_kasse_aufrufe.sql) im Testsystem anwenden. Beide Dateien sind für eine erneute Ausführung in dieser Reihenfolge ausgelegt.
3. [Prüfabfrage](../supabase/pruefen/fehlende-teile.sql) ausführen. Sie prüft vorhandene Tabellen, Spalten und Funktionsnamen. Die Abläufe zusätzlich mit Testdaten prüfen.
4. Einen Verkauf mit mehreren Personen proben, eine Nummer einzeln und den Rest mit „Alle … einlassen“ einlassen, dann eine Einlasspause starten und einen weiteren Verkauf machen (Einlass-Nummern im grünen Kasten). Die Tests vor dem Einsatz mit zwei Teamgeräten und dem Besucherbildschirm wiederholen.

Die früheren Blockaufrufe für bezahlte Gruppen sind seit `20261225220000_einlass_ordnen.sql` aus der Oberfläche entfernt. Alle Wartenden stehen in einer Schlange; Käufer während einer Pause bekommen Einlass-Nummern.

### Direktverkauf (Normalbetrieb)

- Tageskasse öffnen. Artikel antippen, Zahlart wählen und erst nach extern bestätigter Zahlung buchen. Keine Wartenummer nötig. Die Ticketnummern (eine pro Person) zum Vorzeigen weitergeben. Die jüngsten bleiben im Team unter „Letzte Buchungen“ abrufbar.
- Am Einlass „Ticket der Tageskasse prüfen“: eine Nummer eintippen, Leerzeichen und Kleinbuchstaben sind egal. Ein zweiter Einlass mit derselben Nummer wird abgelehnt. EVENTIM unverändert separat prüfen.
- Wartenummern sind freiwillig. Bei Andrang „Wartenummern · nur bei Andrang“ öffnen, Nummern ausgeben und aufrufen. Der Verkauf ohne Nummer geht trotzdem immer weiter (seit `20261224150000_kasse_direkt_und_probe_neustart.sql`). Ist eine Nummer aufgerufen, wählt das Team oben „Ohne Nummer“ oder „Kunde N“. Ein Verkauf ohne Nummer verändert die Warteschlange nicht.
- **Probe neu starten** (nur in der Probe, im Kopf der Seite) setzt Verkäufe, Tickets, Wartenummern und Einlass dieser Probe auf 0, auf allen Geräten. Preise bleiben. Echte Verkäufe kann die Funktion nicht löschen.
- Dafür nach der Block-Migration auch `20261218120000_kasse_direktverkauf.sql` in der Probe anwenden. Mit gemischter Gruppe, geschlossenem Einlass, Wiederöffnung und wiederholter Ticketnummer proben. Eine echte Geräteprobe bleibt nötig.

## Kassensystem = Kassenrechner (nur Bargeld)

Entscheidung von Daniel am 26.12.2026: **keine Kartenzahlung, nur Bargeld.** Das Kassensystem (`?tageskasse=1`) ist ein Kassenrechner (`src/components/kasse/kasse-rechner.tsx`) und **speichert nichts**:

- Oben die Kategorie wählen: Early Access, Regulär oder Late Access. Vorausgewählt ist die Kategorie, die gerade gilt. Die Preise kommen aus den gespeicherten und bestätigten Tageskassenpreisen des Events. Die Preise der Startseite gibt es als Ersatz **nur in der Probe**; an der echten Tageskasse erscheint ohne bestätigte Preise kein Rechner.
- Tickets antippen (Erwachsene, Jugendliche, Kinder), dann wird „Zu zahlen“ angezeigt.
- „Gegeben“: Passend, 5, 10, 20, 50, 100 € oder ein anderer Betrag. Dann erscheint das Rückgeld groß.
- Der Korb gehört fest zu dem Kunden, für den das erste Ticket angetippt wurde (Direktkunde oder Wartenummer). Ruft die Steuerung währenddessen auf, springt der Korb nicht um; ist die Nummer an der Steuerung schon erledigt, wird nichts abgeschlossen.
- Abschließen geht erst mit Tickets und genug „Gegeben“. Bei Wartenummer: „Kunde K … hat bezahlt“ (`pos_cash_open`, ohne Betrag), sonst „Bezahlt, nächster Kunde“.
- Die Eintrittskarte kommt von der Rolle. Am Abend kommt alles in den Kassenbericht.

Der Verkauf mit Ticketnummern pro Person (`KasseDesk`, Modus `pos`) bleibt für später mit Sicherheitsmodul erhalten, aber nur in der Probe unter `?probe=1&tageskasse=verkauf`. Er ist nicht verlinkt.

## Bargeld: offene Kasse, nicht in der App

**Gültiger Ablauf an der Messe (seit 26.12.2026):** Es gibt nur Bargeld. Kartenzahlung, PayPal und Kartenleser gibt es nicht.

- **Kassieren:** im Kassenrechner Kategorie und Tickets wählen, „Gegeben“ wählen, Rückgeld herausgeben. Das Geld kommt in die offene Kasse. Der Gast bekommt eine durchnummerierte Eintrittskarte von der Rolle. In der App wird kein Betrag und kein Verkauf gespeichert.
- **Wartenummer:** Ist der Gast aufgerufen, schließt „Kunde K … hat bezahlt“ die Nummer ab (`pos_cash_open`, ohne Betrag, im Protokoll als „Bar an offener Kasse“). Danach ist die nächste Nummer dran.
- **Kassenbericht am Abend:** Anfangsbestand, Endbestand (gezählt), erste und letzte Kartennummer der Rolle, Entnahmen. Mit Datum und Unterschrift aufbewahren.
- **Einlass:** mit der Eintrittskarte, am Hallenzähler als Bändchen zählen.

Technisch lehnt die Datenbank Bar-Buchungen im Echtbetrieb weiter ab (`20261226140000_kasse_ohne_bar.sql`, Fehler `cash_off`), damit die App keine Barzahlungen aufzeichnet. Die alte Verkaufsversion mit Ticketnummern ist nur noch Probe bzw. Archiv (siehe oben). Diese Anleitung ist keine steuerliche Freigabe: Ob die offene Kasse für Eintrittsgelder passt, soll ein Steuerberater bestätigen.

## Geräte: Steuerung und Kassensystem getrennt

Jede Aufgabe läuft auf einem eigenen Gerät (Reiter oben auf der Seite eines Events):

- **Einlass** (`/team/einlass/<id>`): Einlasssteuerung, nur Admins. Der Einlass-Monitor läuft auf einem eigenen Gerät über „Monitor öffnen“ oder seinen Link.
- **Tageskassen-Steuerung** (`?tageskasse=steuerung`): Kasse öffnen und schließen, Wartenummern ausgeben, aufrufen, „Nicht erschienen“, Tageskassen-Monitor, Letzte Buchungen, Kasseneinstellungen. Im Echtbetrieb nur Admins, in der Probe auch das Team.
- **Kassensystem** (`?tageskasse=1`): nur verkaufen. Ruft die Steuerung eine Nummer auf, steht hier von selbst „Kunde K …“. „Ohne Nummer“ bleibt wählbar; wer schon ohne Nummer Tickets im Korb hat, wird nicht unterbrochen.

## Zugang zur echten Tageskasse

Seit `20261226090000_kasse_zugang.sql` und `20261226120000_kasse_zugang_ohne_passwort.sql` brauchen Teammitglieder für die **echte** Tageskasse eine Freigabe. Ein Passwort gibt es nicht. Die Probe bleibt frei, Admins brauchen keine Freigabe.

1. Das Teammitglied öffnet mit dem eigenen Konto **Team → Tageskasse → Echte Tageskasse** und tippt „Zugang anfragen“.
2. Alle Admins bekommen eine Benachrichtigung (in der App unter Aktivität, mit Handy-Mitteilung, wenn eingerichtet) mit **Freigeben** und **Ablehnen**.
3. Nach dem Freigeben öffnet sich die Tageskasse beim Teammitglied von selbst. Admin-Rechte bekommt es dadurch nicht, nur diese Tageskasse.
4. Die Freigabe gilt, bis das Teammitglied **„Tageskasse verlassen“** tippt oder sich abmeldet, höchstens bis 4 Stunden nach Ende des Events. Danach wird neu angefragt.

Ohne Freigabe lehnt die Datenbank echte Verkäufe ab. Anfrage, Freigabe, Ablehnung und Verlassen stehen im Protokoll.

## Wer war an der Kasse?

Jede Handlung an Tageskasse und Einlass wird mit Konto und Uhrzeit festgehalten (`20261225200000_mitarbeiter_protokoll.sql`). Admins öffnen **Einlasssteuerung → Event → Protokoll**. Oben stehen die tätigen Konten mit Zeitraum, Verkäufen und Summe, darunter jeder einzelne Schritt. Einträge lassen sich nicht ändern. An der Kasse steht „Angemeldet als …“. Das Protokoll stimmt nur, wenn jede Person ihr eigenes Konto benutzt und sich beim Wechsel ab- und anmeldet. Das Team vorher über das Protokoll informieren.

## Digitale Wartenummern (optionaler Zusatz, standardmäßig aus)

Nach `20270101000000_tageskasse_warteplatz.sql` und `20270101010000_warteliste_monitor_uebergabe.sql` kann ein Admin in der Tageskassen-Steuerung die digitalen Warteplätze je Event ausdrücklich aktivieren. Vor Freigabe mit Testdaten in der Probe auf echten iPhone-/Android-Geräten prüfen; keine echten Pushs in der Probe. Monitor nach Aktivierung neu öffnen. Kein statischer Kassen-QR und kein Wartelisten-QR auf dem Einlassmonitor. Ausschließlich der Tageskassenmonitor desselben Rechners zeigt nach Nummernerstellung den einmalig einlösbaren Übergabe-QR. Die nächste Nummer ersetzt ihn; Öffnen/Schließen/Aufrufen oder „QR ausblenden“ entfernen ihn aus der Anzeige. Die Probe erfordert wie bisher eine Team-Sitzung.

Das Team gibt je anwesender Gruppe eine **digitale K-Nummer** und einen einmalig einlösbaren Übergabe-QR/Code aus. Der QR ist nur für die anwesende Gruppe bestimmt; ein Foto des eingelösten QR kann den Platz nicht erneut übernehmen. Papiernummern bleiben möglich. Der Gast sieht Anzahl Gruppen und eigenen Status sowie eine optional manuell eingestellte ungefähre Wartezeit in Minuten, keine Eintrittsgarantie. Die Gruppe darf ihren Platz vor dem eigentlichen Kassenaufruf freiwillig freigeben. Sobald die Nummer aufgerufen wurde, kann nur das Team weiterhelfen (Bargeld könnte bereits angenommen worden sein). Absagen wirken auf die K-Queue und niemals auf Einlass-/Hallenbelegung oder Verkäufe.

Optional: nach Google-/E-Mail-Login und bestätigtem Profil ab 16 Rückruf einschalten; anschließend die normalen Handy-Mitteilungen erlauben. iPhone/iPad benötigt Home-Screen-Web-App und Berechtigung. Der persönliche Code bleibt lokal, nicht in der öffentlichen Monitor-URL. Nach abgeschlossenem Login führt die App zurück zum Event-Warteplatz; bei anderem Browser/Gerät privaten Code erneut eingeben. Ohne Push bzw. ohne Konto bleiben Papiernummer, Monitor und Live-Status gültig. „Nächste Gruppe vorwarnen“ benachrichtigt nur bei manueller Entscheidung und offener Kasse/Einlass; „Nächste Nummer rufen“ ist weiterhin der alte Kassenablauf. Push ist optional und kurzlebig, niemals ein Einlassticket.

Voraussetzungen: bestehende Kassen- und Einlassmigrationen bereits vollständig angewendet; kein Alter-Neulauf des Kassenbundles nötig. Rollout: erst SQL, danach getesteter Code, danach per Event freiwillig aktivieren. Bei Deaktivierung bleibt die Warteschlange/Papiernummer erhalten, bestehende digitale Status-/Push-Funktion wird abgeschaltet. Alte Kassenreparatur kann keine abgesagte Nummer erneut aufrufen, weil derselbe vorhandene Skip-Marker genutzt wird. Keine Speicherung von Zahlungen oder Änderung an Eintrittskarten/Kassenbericht. Daten sind an das Event und an die Nummer gebunden; Probe-Reset löscht sie mit, Status/Push spätestens zum Eventende inaktiv.

Löschjob `desk_wait_purge_expired()` löscht geheime Code-Hashes und Kontoverknüpfungen ab einer Stunde nach Eventende. Migration richtet den Job über pg_cron ein, falls verfügbar; vor Aktivierung muss entweder der Cronjob oder ein gleichwertiger Dienst nachweislich laufen. Der Skip-Marker bleibt auch nach dem Löschen bestehen. Die private Statusabfrage nutzt einen nicht cachebaren Read-only-POST ohne Code in der URL und mit separater IP-Flutgrenze; Polling etwa alle 12–15 Sek. (sichtbarer Tab).

Die Tageskassen-Monitorsteuerung bietet bei geschlossenem Verkauf zwei Anzeigen: „Kasse geschlossen“ oder „Warteliste anzeigen“ (Besucher sehen „Warteliste“). Die Wahl ändert ausschließlich die Anzeige auf dem Rechner, nicht die tatsächliche Kassenfreigabe. Bei Offline-Status, geöffnetem Verkauf oder außerhalb des Eventzeitfensters hat die bestätigte Regie Vorrang; Probe und echtes Event sind getrennt.

Ist die digitale Warteliste aktiv, werden neue K-Nummern ausschließlich über „Wartelistennummer erstellen“ in der Tageskassensteuerung vergeben. Der Gast scannt den persönlichen QR und sieht seinen Platz ohne Eingabe automatisch. Den Gast vor Erstellung der nächsten Nummer scannen lassen; der nächste QR ersetzt den vorherigen auch ohne Zusatzklick. Jeder QR wird genau einmal gegen den privaten Handycode eingetauscht. Papiernummer oder manuelle Eingabe des Übergabecodes bleiben möglich. Ein alter Steuerungs-Tab kann bei aktiver digitaler Warteliste keine Papiernummer ohne QR neu ausgeben; bei bewusst abgeschalteter Funktion steht die bisherige Ausgabe wieder zur Verfügung. Benachrichtigungen werden ausschließlich nach freiwilliger Kontoverknüpfung und Freigabe auf dem Handy versendet.

Die tatsächliche Kassenregie (Öffnen/Schließen, Nummer aufrufen, Vorwarnung) und die Anzeige des QR sind getrennt. Die geschätzte Wartezeit kann auf der Steuerung gesetzt, geändert oder ausgeblendet werden. Sie gilt als unverbindliche allgemeine Orientierung, nicht als individueller Countdown oder Einlasszusage.

## Verknüpfte Einlass- und Tageskassen-Warteliste

Nach `20270101020000_einlass_warteliste_verknuepft.sql` kann der Admin die digitale Einlass-Warteliste separat aktivieren (standardmäßig aus; Probe isoliert). In einer Einlasspause oder laufenden E-Warteliste entsteht **eine E-Nummer pro Person**, aber nur ein persönlicher Einmal-QR je Gruppe. Eingang und Tageskasse besitzen getrennte lokale Monitor-Kanäle; die neue E-Nummer ersetzt nur den Einlass-QR. Bei aktiver digitaler Einlass-Warteliste wird der alte allgemeine Einlass-QR ausgeblendet.

Bei bestätigter Bezahlung einer K-Gruppe an der offenen Kasse werden ausschließlich K-Nummer und tatsächliche Personenzahl, keine Beträge, in die Einlass-Warteliste übernommen. Digitale Verkäufe verknüpfen die vorhandenen E-Nummern anhand der ursprünglichen Request-ID, statt zusätzliche Nummern auszugeben. Der Gast sieht nach Bezahlung auf seiner K-Warteseite den E-Nummernbereich und einen getrennten Prüf-QR; bei leerem, geöffnetem Eingang geht es mit gültigem Ticket regulär weiter. Bei geschlossener Tür bleibt die bezahlte Gruppe vorgemerkt, ohne die Sperre aufzuheben. Bei aktiver Schlange werden Gruppen hinten eingereiht. Nummernlose Käufer an der offenen Kasse erhalten bei Bedarf nach tatsächlicher Kaufbestätigung den persönlichen E-QR am Kassengerät, ohne finanzielle Buchung.

Teammitglieder öffnen „Wartelisten-QR prüfen“ auf ihrem Scanner-Handy. Der QR ist ausschließlich eine Wartelisten-Identifikation: Status, aufgerufene Personen, E-Nummernbereich und Kassenbestätigung. Team kann nach separater Ticketprüfung „als angetroffen markieren“; das zählt keine Person, gibt keinen Eintritt frei, verbraucht kein Ticket und verbucht nichts. Die vorhandene E-Regie, tatsächliche Ticketprüfung (EVENTIM bzw. Tageskassen-Ticket) und physische Hallenzählung behalten ihre eigene Aufgabe. Die Vorwarnung/der Aufruf sendet optional nur an das zuvor zugeordnete Konto; bei Teilaufruf zeigt die Seite die Zahl bereits freigegebener E-Nummern. Probe versendet keine Nachrichten. Physische Geräte- und Gesamtabnahme vor Live-Freigabe.

### Zwei Rechner / Handy-Regie und öffentliche Live-Ansicht (01.01.2027)

- Auf Mac mini und MacBook jeweils mit berechtigtem Team-/Admin-Konto anmelden, im richtigen Event den Einlass- bzw. Tageskassenmonitor öffnen und einmal vor Ort Vollbild/Ton freigeben. Die Admin-Einlass- und Kassensteuerung am Handy nutzt dasselbe Event und denselben Probe-/Echtmodus; keine zweite Warteliste. Aktuelle Nummer, QR, Kassenhinweis und Ton/Lautstärke werden serverseitig getrennt je Bildschirm synchronisiert. Vollbild, Fensterverschiebung und eigene Musikdatei bleiben gerätespezifisch (Browser-Schutz).
- Migration `20270101030000_monitor_fernsteuerung.sql` nach den drei Wartelisten-SQLs. Übergabe-QR nur für angemeldetes Team/Admin, einlösbar wie bisher, ersetzt bei neuer Ausgabe, entfernt bei Aufruf/Wechsel und nach Ablauf. Keine echten Buchungen oder Einlassfreigaben durch die Monitorsteuerung.
- QR „Live-Einlass aufs Handy“ am Einlassmonitor sowie Eventkarte „Live-Einlass“ führen zum öffentlichen Lesemodus. Der QR ist bewusst nicht die persönliche Wartelistenzuteilung. Die öffentliche Ansicht zeigt den Einlassstatus und Countdown, nicht die persönlichen Übergabecodes oder freigegebenen Gastfiguren. Bei einer persönlichen Ausgabe hat der individuelle QR auf dem großen Monitor vorübergehend Vorrang.
- Geräteprobe: drei getrennte Browserprofile/Rechner, beide Monitorarten, WLAN/Handynetz; auf dem Handy in Probe ausgeben, anzeigen, aufrufen, Kassenhinweis und Lautstärke wechseln, prüfen ob die andere Station unverändert bleibt. Dann öffentliche Ansicht über QR und Eventkarte ohne Anmeldung testen. Keine echte Zahlung, kein tatsächlicher Einlass im Probemodus.
