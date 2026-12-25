# Tageskasse: Zählung und Kontrolle

Unter **Profil → Team → Tageskasse → Event** (Admins: **Einlasssteuerung → Event → Tab Tageskasse**) öffnet ihr zuerst eine **Probe**. Der Tab Tageskasse vergibt Nummern, auch wenn der Schalter geschlossen ist. Nummern antippen oder eingeben ist an der Kasse nicht nötig: **Nächste Nummer rufen**, Ticketkategorien und Zahlart wählen und erst nach erfolgter Zahlung bestätigen. Danach erscheint die nächste wartende Nummer. Wartenummern und interne Buchungsnummern sind getrennt und laufen jeweils fortlaufend.

Im Tab **Einlass** seht ihr die bezahlten Gruppen. Bei geschlossenem Einlass könnt ihr weiter Tickets verkaufen; die Einlassknöpfe funktionieren trotzdem erst, wenn der Einlass wieder offen ist. Erst bestätigen, wenn die ganze Gruppe eingetreten ist. Die Zahlen zu Verkauf und Zutritt zeigen nicht die aktuelle Belegung der Halle. „Einlass“ bleibt für den normalen Ticketfluss, der Bereich „Bezahlte Tageskassen-Gruppen“ betrifft nur die hier erfassten Tickets. Die App scannt kein EVENTIM-Ticket und bucht keine Kartenzahlung.

**Nur abhaken** blendet die Aufrufknöpfe am Gerät des zweiten Teammitglieds aus. Es zeigt getrennt, wie viele Gruppen und wie viele Personen im aktuellen Block noch fehlen. Der Modus dient der Übersicht. Die Teamrechte bleiben unverändert. Spätestens beim Blockwechsel die offenen Personen mit der Einlassleitung abgleichen. Nachzügler bleiben unter dem früheren Block, bis die aktuelle Gruppe vollständig ist oder zurückgestellt wurde.

Bei voller Halle die [manuelle Sperre](EINLASS.md) einsetzen. Das Ende eines Zeitfensters allein ist keine Kapazitätsentscheidung.

Admins können Zeiten und Preise je Event speichern. Die vorgeschlagenen Preise sind erst nach Prüfung zu übernehmen. Der Abschluss weist Buchungen nach Zahlart, Stufe und Kassenkraft aus und stellt verkaufte und eingelassene Personen gegenüber. Stornos bleiben mit Betrag, Begründung, Person und Zeit erhalten. Eine stornierte Buchung vor Einlass erhält keinen Zutritt; für eine neue Buchung wird eine neue Wartenummer vergeben.

Die Echtaufzeichnung bleibt gesperrt, bis ein Admin die Preise bestätigt und sie ausdrücklich freigibt. Eine Beschriftung als „Zählung und Kontrolle“ allein entscheidet nicht, welche TSE-, Aufzeichnungs- oder Belegpflichten gelten. Vor Verwendung deshalb das konkrete Verfahren steuerlich klären. Die App ersetzt keine offiziell eingesetzte Kasse und verarbeitet selbst kein Bargeld oder Kartenentgelt.

## Reihenfolge vor dem Einsatz

Fehlen in der Datenbank Kassen-Dateien, holt [tageskasse-komplett.sql](../supabase/nachholen/tageskasse-komplett.sql) alle auf einmal nach. Vorhandene Daten bleiben.

1. Prüfen, ob die Einlass-Reparatur aus #197 bereits vorliegt. Eine ältere Reparatur nach der Kopplung nicht erneut ausführen.
2. Zuerst [Kasse und Kopplung](../supabase/migrations/20261218090000_kasse.sql), danach [Aufrufe und Rückkehr](../supabase/migrations/20261218100000_kasse_aufrufe.sql) im Testsystem anwenden. Beide Dateien sind für eine erneute Ausführung in dieser Reihenfolge ausgelegt.
3. [Prüfabfrage](../supabase/pruefen/fehlende-teile.sql) ausführen. Sie prüft vorhandene Tabellen, Spalten und Funktionsnamen. Die Abläufe zusätzlich mit Testdaten prüfen.
4. Einen Block mit einer fehlenden Gruppe proben. Vor Ablauf der fünf Minuten bleibt der nächste Block gesperrt. Danach zunächst die aktuelle Runde und erst anschließend die frühere Gruppe bearbeiten. Die Tests vor dem Einsatz mit zwei Teamgeräten und dem Besucherbildschirm wiederholen.

### Blockaufruf am Einlass

Die Tageskasse und der Einlass bleiben getrennte Steuerungen. Am Einlass steht **Einlass / Einlassstopp** zuerst. Eine erste Gruppe für die Einlass-Warteschlange ist optional; mit 0 kann der Stopp sofort gestartet werden. Darunter sind bezahlte Tageskassen-Gruppen:

1. Eine Anzahl Gruppen wählen und **Nächsten Block aufrufen** drücken. Nur bezahlte, nicht stornierte Gruppen werden in Reihenfolge aufgerufen; der Besuchermonitor zeigt die offenen Nummern des aktuellen Aufrufs.
2. **Einlass bestätigen** hakt die ganze Gruppe ab. Die Nummer verschwindet aus der Abhakliste. Mehrere Personen pro Nummer werden nicht einzeln eingelassen.
3. Sobald alle da sind oder fünf Minuten verstrichen sind, kann das Team den nächsten Block aufrufen. Offene Nummern des alten Blocks bleiben unter **Voriger Block** erreichbar; die Buchung bleibt unverändert.
4. Nachzügler erst nach Erledigung des aktuellen Blocks und nur bei freier Kapazität abhaken, bevor ein weiterer Block gestartet wird. Die Gruppenzahl ist kein Hallenbelegungszähler. Einlassstopp sperrt Aufruf und Bestätigung.

Für die reine Probe keine echten Buchungen oder Tickets verwenden. Die Migration für Blockaufrufe setzt Kasse (#200) und Aufrufkorrektur (#201) voraus. EVENTIM bleibt getrennt.

### Direktverkauf (Normalbetrieb)

- Tageskasse öffnen. Artikel antippen, Zahlart wählen und erst nach extern bestätigter Zahlung buchen. Keine Wartenummer nötig. Den Ticketcode zum Vorzeigen weitergeben, etwa abschreiben oder abfotografieren lassen. Er ist **kein Kassenbeleg**. Die jüngsten Codes bleiben im Team unter „Letzte Buchungen“ abrufbar.
- Am Einlass „Direktticket prüfen“ öffnen, den vollständigen Code eingeben und bei offener Tür die Gruppe bestätigen. Ein zweiter Einlass mit demselben Code wird abgelehnt. EVENTIM unverändert separat prüfen.
- Wartenummern sind freiwillig. Bei Andrang „Wartenummern · nur bei Andrang“ öffnen, Nummern ausgeben und aufrufen. Der Verkauf ohne Nummer geht trotzdem immer weiter (seit `20261224150000_kasse_direkt_und_probe_neustart.sql`). Ist eine Nummer aufgerufen, wählt das Team oben „Ohne Nummer“ oder „Kunde N“. Ein Verkauf ohne Nummer verändert die Warteschlange nicht.
- **Probe neu starten** (nur in der Probe, im Kopf der Seite) setzt Verkäufe, Tickets, Wartenummern und Einlass dieser Probe auf 0, auf allen Geräten. Preise bleiben. Echte Verkäufe kann die Funktion nicht löschen.
- Dafür nach der Block-Migration auch `20261218120000_kasse_direktverkauf.sql` in der Probe anwenden. Mit gemischter Gruppe, geschlossenem Einlass, Wiederöffnung und wiederholtem Ticketcode proben. Eine echte Geräteprobe bleibt nötig.

## Wer war an der Kasse?

Jede Handlung an Tageskasse und Einlass wird mit Konto und Uhrzeit festgehalten (`20261225200000_mitarbeiter_protokoll.sql`). Admins öffnen **Einlasssteuerung → Event → Protokoll**. Oben stehen die tätigen Konten mit Zeitraum, Verkäufen und Summe, darunter jeder einzelne Schritt. Einträge lassen sich nicht ändern. An der Kasse steht „Angemeldet als …“. Das Protokoll stimmt nur, wenn jede Person ihr eigenes Konto benutzt und sich beim Wechsel ab- und anmeldet. Das Team vorher über das Protokoll informieren.
