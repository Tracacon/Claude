# Karten teilen und Highlights

## Für Mitglieder

* Im Preis-Check einer erkannten Karte: **In die Sammlung** speichert sie wie bisher; **Als Beitrag zeigen** öffnet den normalen Beitragseditor mit dem eigenen gerade aufgenommenen Scan-Foto (oder nach einem Neuladen mit der Fotoauswahl). Der Text ist optional. Erst „Teilen“ veröffentlicht den Beitrag. Likes und Kommentare sind die bestehenden Beitragsfunktionen.
* **Karte anbieten** öffnet das vorhandene Inserat-Formular mit Name, Spiel, Kartennummer und den bereits gewählten Angaben. Verkauf, Tausch, Verkauf oder Tausch sowie Verschenken sind die bestehenden Optionen. Es wird dabei nichts automatisch gespeichert oder veröffentlicht. Ein Suchauftrag bleibt getrennt.
* Bei einer eigenen Karte in der Sammlung oder einem eigenen Inserat: **Als Beitrag zeigen** nutzt auf Wunsch das eigene bereits gespeicherte Foto; ohne eigenes Foto kann ein neues gewählt werden. Kein Katalogbild wird in den Beitrag kopiert.
* Im eigenen Profil auf „Neu“/„Bearbeiten“ in der Highlight-Leiste tippen. Binder, Karten, Beiträge und Inserate wählen oder suchen, Beschriftung optional ändern. Alternativ einen eigenen Beitrag über das Drei-Punkte-Menü bzw. eine eigene Karte direkt ans Profil heften. Tippen auf ein Highlight öffnet den Originalinhalt. Entfernen löscht nur den Verweis, nie den Originalinhalt.
* Die Sichtbarkeit des Originals bleibt bestehen. Ändert sie sich später, wird der Verweis entsprechend ausgeblendet. Beiträge werden weiterhin ausdrücklich separat mit der gewählten Zielgruppe veröffentlicht.

## Technik

V2-Leser und Eigentümer-RPC ergänzen das bestehende Highlight-Schema abwärtskompatibel. Jeder Verweis hat genau ein Ziel mit Fremdschlüssel; keine Fotos oder Karten werden beim Anheften kopiert. Maximal 20 Highlights insgesamt. SQL-Test prüft öffentliche, Follower- und private Inhalte sowie Eigentum, Aktualisierung, Löschen des Verweises und Wiederholbarkeit. Die alte Binder-Funktion bleibt verfügbar. Der Scan speichert das echte Preis-Check-Foto nur lokal im Arbeitsspeicher bis zur ausdrücklichen Erstellung des Beitrags.

SQL vor Merge: `supabase/migrations/20261223150000_profil_highlight_inhalte.sql`.
