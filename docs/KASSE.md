# Tageskasse: Zählung und Kontrolle

Unter **Profil → Team → Tageskasse → Event** (Admins: **Einlasssteuerung → Event → Tab Tageskasse**) öffnet ihr zuerst eine **Probe**. Der Tab Tageskasse vergibt Nummern, auch wenn der Schalter geschlossen ist. Nummern antippen oder eingeben ist an der Kasse nicht nötig: **Nächste Nummer rufen**, Ticketkategorien und Zahlart wählen und erst nach erfolgter Zahlung bestätigen. Danach erscheint die nächste wartende Nummer. Wartenummern und interne Buchungsnummern sind getrennt und laufen jeweils fortlaufend.

Jede verkaufte Person bekommt eine eigene Ticketnummer (sechs Zeichen, z. B. „FTW HAA“). Nach dem Bezahlen stehen alle Nummern groß im grünen Kasten: abschreiben oder abfotografieren lassen. Sie sind **kein Kassenbeleg**. Im Tab **Einlass** prüft ein Admin sie unter **Ticket der Tageskasse prüfen** und lässt eine Person oder den ganzen Kauf ein, aber nur bei offenem Einlass. Die Tageskasse verkauft auch während einer Einlasspause weiter: Oben steht dann ein gelber Hinweis („Bitte vor dem Bezahlen sagen“), und Käufer bekommen automatisch Einlass-Nummern („E 1–3“), die im grünen Kasten stehen. Kassennummern heißen „K 12“. Die App scannt kein EVENTIM-Ticket und bucht keine Kartenzahlung. Die Belegung der Halle zeigt nur der [Hallenzähler](EINLASS.md).

Bei voller Halle die [manuelle Sperre](EINLASS.md) einsetzen. Das Ende eines Zeitfensters allein ist keine Kapazitätsentscheidung.

Admins können Zeiten und Preise je Event speichern. Die vorgeschlagenen Preise sind erst nach Prüfung zu übernehmen. Der Abschluss weist Buchungen nach Zahlart, Stufe und Kassenkraft aus und stellt verkaufte und eingelassene Personen gegenüber. Stornos bleiben mit Betrag, Begründung, Person und Zeit erhalten. Eine stornierte Buchung vor Einlass erhält keinen Zutritt; für eine neue Buchung wird eine neue Wartenummer vergeben.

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

## Zugang zur echten Tageskasse

Seit `20261226090000_kasse_zugang.sql` brauchen Teammitglieder für die **echte** Tageskasse eine Freigabe. Die Probe bleibt frei, Admins brauchen nie ein Passwort.

1. Das Teammitglied öffnet mit dem eigenen Konto **Team → Tageskasse → Echte Tageskasse** und tippt „Zugang anfragen“.
2. Alle Admins bekommen eine Benachrichtigung (in der App unter Aktivität, mit Handy-Mitteilung, wenn eingerichtet) mit **Freigeben** und **Ablehnen**.
3. Bei Freigabe bekommt das Teammitglied ein **Einmal-Passwort** (6 Ziffern) in seine Benachrichtigungen. Der Admin sieht es nach dem Freigeben auch, falls er es weitergeben muss. Es gilt 12 Stunden, nach 5 falschen Versuchen ist es gesperrt.
4. Mit dem Passwort ist die echte Tageskasse dieses Events für dieses Konto offen, bis 4 Stunden nach Ende. Für das nächste Event wird neu angefragt.

Ohne Freigabe lehnt die Datenbank echte Verkäufe ab. Anfrage, Freigabe, Ablehnung und Freischalten stehen im Protokoll.

## Wer war an der Kasse?

Jede Handlung an Tageskasse und Einlass wird mit Konto und Uhrzeit festgehalten (`20261225200000_mitarbeiter_protokoll.sql`). Admins öffnen **Einlasssteuerung → Event → Protokoll**. Oben stehen die tätigen Konten mit Zeitraum, Verkäufen und Summe, darunter jeder einzelne Schritt. Einträge lassen sich nicht ändern. An der Kasse steht „Angemeldet als …“. Das Protokoll stimmt nur, wenn jede Person ihr eigenes Konto benutzt und sich beim Wechsel ab- und anmeldet. Das Team vorher über das Protokoll informieren.
