# Tageskasse: Zählung und Kontrolle

Unter **Profil → Team → Einlasssteuerung → Event** öffnet ihr zuerst eine **Probe**. Der Tab Tageskasse vergibt Nummern, auch wenn der Schalter geschlossen ist. Nummern antippen oder eingeben ist an der Kasse nicht nötig: **Nächste Nummer rufen**, Ticketkategorien und Zahlart wählen und erst nach erfolgter Zahlung bestätigen. Danach erscheint die nächste wartende Nummer. Wartenummern und interne Buchungsnummern sind getrennt und laufen jeweils fortlaufend.

Im Tab **Einlass** seht ihr die bezahlten Gruppen. Bei geschlossenem Einlass könnt ihr weiter Tickets verkaufen; die Einlassknöpfe funktionieren trotzdem erst, wenn der Einlass wieder offen ist. Erst bestätigen, wenn die ganze Gruppe eingetreten ist. Die Zahlen zu Verkauf und Zutritt zeigen nicht die aktuelle Belegung der Halle. „Einlass“ bleibt für den normalen Ticketfluss, der Bereich „Bezahlte Tageskassen-Gruppen“ betrifft nur die hier erfassten Tickets. Die App scannt kein EVENTIM-Ticket und bucht keine Kartenzahlung.

**Wenn eine Gruppe fehlt**, tippt auf „Zurückstellen“. Die Buchung bleibt erhalten und der Platz auf der Anzeige wird frei. Ist die Gruppe wieder da, tippt auf „Erneut aufrufen“. Einlass erst nach dem neuen Aufruf bestätigen. Die Anzeige erlaubt 20 gleichzeitige Aufrufe. Bei voller Anzeige bleibt die nächste Gruppe sichtbar und wartet auf einen freien Platz.

Admins können Zeiten und Preise je Event speichern. Die vorgeschlagenen Preise sind erst nach Prüfung zu übernehmen. Der Abschluss weist Buchungen nach Zahlart, Stufe und Kassenkraft aus und stellt verkaufte und eingelassene Personen gegenüber. Stornos bleiben mit Betrag, Begründung, Person und Zeit erhalten. Eine stornierte Buchung vor Einlass erhält keinen Zutritt; für eine neue Buchung wird eine neue Wartenummer vergeben.

Die Echtaufzeichnung bleibt gesperrt, bis ein Admin die Preise bestätigt und sie ausdrücklich freigibt. Eine Beschriftung als „Zählung und Kontrolle“ allein entscheidet nicht, welche TSE-, Aufzeichnungs- oder Belegpflichten gelten. Vor Verwendung deshalb das konkrete Verfahren steuerlich klären. Die App ersetzt keine offiziell eingesetzte Kasse und verarbeitet selbst kein Bargeld oder Kartenentgelt.

## Reihenfolge vor dem Einsatz

1. Prüfen, ob die Einlass-Reparatur aus #197 bereits vorliegt. Eine ältere Reparatur nach der Kopplung nicht erneut ausführen.
2. Zuerst [Kasse und Kopplung](../supabase/migrations/20261218090000_kasse.sql), danach [Aufrufe und Rückkehr](../supabase/migrations/20261218100000_kasse_aufrufe.sql) im Testsystem anwenden. Beide Dateien sind für eine erneute Ausführung in dieser Reihenfolge ausgelegt.
3. [Prüfabfrage](../supabase/pruefen/fehlende-teile.sql) ausführen. Sie prüft vorhandene Tabellen, Spalten und Funktionsnamen. Die Abläufe zusätzlich mit Testdaten prüfen.
4. Eine bezahlte Gruppe zurückstellen, die nächste einlassen und die erste erneut aufrufen. Aufruf 21 darf bei voller Anzeige erst nach einer Bestätigung oder dem Zurückstellen einer Gruppe möglich sein. Die Tests vor dem Einsatz mit zwei Teamgeräten und dem Besucherbildschirm wiederholen.
