# DAS K: Rundgang mit echten App-Teamkonten

In der Tracacon-App „Termine → New Year Cardshow → Hallenplan → Team-Rundgang öffnen“ auswählen. Die Halle läuft eingebettet in der App. Alle Mitglieder mit der App-Rolle Team oder Admin betreten denselben Raum. Einladungslinks und besondere Testkonten sind nicht nötig. Normale Mitglieder und Gäste behalten den bisherigen Solo-Rundgang; Team-Ansichten, die bewusst als normaler Besucher simulieren, bleiben ausgeschlossen.

Die Anzeige unterscheidet „Verbinde …“, „Verbunden · N im gemeinsamen Rundgang“ und einen getrennten Einzelmodus. Ein erneuter Beitritt desselben Kontos ersetzt den alten Tab, statt den Spieler unbemerkt allein weiterlaufen zu lassen. Im Raum schreiben Teammitglieder überall miteinander und sehen Namen, Entfernung und Position in der Übersicht. Moderation und Blockieren bleiben auf den Teamraum begrenzt.

## Freigabe und Rückweg

- Der reguläre App-Worker bekommt die Cloudflare-SQLite-Durable-Object-Migration für den Raum. Kein Supabase-SQL. Teamrollen folgen dem vorhandenen App-Profil, keine manuell gepflegte Kontoliste.
- `RUNDGANG_TEST=1` startet den Teamraum. `RUNDGANG_TEST=0` im App-Worker ist der Abschalter. Bereits offene Verbindungen können bis zur erneuten Anmeldung bestehen. `RUNDGANG_FOTO_TEST` bleibt unset/aus; hier keine KI-Fotoverarbeitung. Hier kein Sprachchat und keine öffentliche Mehrspielerfreigabe.
- Normaler Einzelrundgang auf Sites, EVENTIM, Messepass, Check-in und Gewinnspiel bleiben getrennt. Nachrichten werden für die Zustellung nur flüchtig verarbeitet; gemeldete Nachrichten und Raumsperren bleiben begrenzt im Teamraum. Raumkapazität: 16 unterschiedliche Konten.
- Nach dem Cloudflare-Build zwei Zugriffstests: Gäste und reguläre Mitglieder dürfen weder Teamroute, HTML noch WebSocket nutzen. Drei vorhandene Teamprofile öffnen die App und prüfen Raumzahl, Bewegung, Chat und erneuten Beitritt nach Tabwechsel. Die Ordner-Integration unter `tests/walkthrough` simuliert dieselben drei Rollen; sie benutzt weder Produktionssitzungen noch Testfotos.
