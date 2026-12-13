# Tageskasse: Zählung und Kontrolle

Unter **Profil → Team → Einlasssteuerung → Event** öffnet ihr zuerst eine **Probe**. Der Tab Tageskasse vergibt Nummern, auch wenn der Schalter geschlossen ist. Nummern antippen oder eingeben ist an der Kasse nicht nötig: **Nächste Nummer rufen**, Ticketkategorien und Zahlart wählen und erst nach erfolgter Zahlung bestätigen. Danach erscheint die nächste wartende Nummer. Wartenummern und interne Buchungsnummern sind getrennt und laufen jeweils fortlaufend.

Im Tab **Einlass** seht ihr die bezahlten Gruppen. Bei geschlossenem Einlass könnt ihr weiter Tickets verkaufen; die Einlassknöpfe funktionieren trotzdem erst, wenn der Einlass wieder offen ist. Gruppe aufrufen und nach tatsächlichem Eintritt bestätigen. „Einlass“ bleibt für den normalen Ticketfluss, der Bereich „Bezahlte Tageskassen-Gruppen“ betrifft nur die hier erfassten Tickets. Die App scannt kein EVENTIM-Ticket und bucht keine Kartenzahlung.

Admins können Zeiten und Preise je Event speichern. Die vorgeschlagenen Preise sind erst nach Prüfung zu übernehmen. Der Abschluss weist Buchungen nach Zahlart, Stufe und Kassenkraft aus und stellt verkaufte und eingelassene Personen gegenüber. Stornos bleiben mit Betrag, Begründung, Person und Zeit erhalten. Eine stornierte Buchung vor Einlass erhält keinen Zutritt; für eine neue Buchung wird eine neue Wartenummer vergeben.

Die Echtaufzeichnung bleibt gesperrt, bis ein Admin die Preise bestätigt und sie ausdrücklich freigibt. Eine Beschriftung als „Zählung und Kontrolle“ allein entscheidet nicht, welche TSE-, Aufzeichnungs- oder Belegpflichten gelten. Vor Verwendung deshalb das konkrete Verfahren steuerlich klären. Die App ersetzt keine offiziell eingesetzte Kasse und verarbeitet selbst kein Bargeld oder Kartenentgelt.

**Deployment:** Die Einlass-Reparatur aus #197 muss vorliegen. Neue, wiederholbare SQL: `20261218090000_kasse.sql`. Nicht später die ältere Einlass-Reparatur erneut ausführen, sie überschreibt die Schnittstellen der Kopplung. Mitgliedschaft ist der nachgelagerte Arbeitsschritt.
