# Neue Mitglieder auf den Startseiten

Die App zeigt auf der Startseite höchstens acht Mitglieder mit öffentlichem Profil und aktivem „Neu dabei“. Die bisherige Laufschrift und die genaue Beitrittszeit entfallen. Kein Anmeldeverlauf und kein Online-Status werden neu veröffentlicht.

Die öffentliche Homepage zeigt einen Nickname nur dann, wenn dessen Mitglied zusätzlich in **Einstellungen → Privatsphäre** „Auch auf tracacon.de als neues Mitglied erscheinen“ aktiviert. Das ist zunächst für alle aus, gilt höchstens für die ersten 14 Tage und ist widerrufbar. Ein privates Profil bzw. ein ausgeschaltetes „Neu dabei“ bleibt auch mit separater Freigabe ausgeschlossen.

## Anschluss für tracacon.de

- **GET** `https://tracacon-app.sm-f98.workers.dev/api/community/new-members`
- Ohne Cookies oder Zugangsargumente. Freigegebene Website-Ursprünge: `https://www.tracacon.de`, `https://tracacon.de`.
- Erfolgsformat: `{"members":[{"nickname":"Beispiel"}]}` (höchstens acht). Keine Zeitangaben, Profil-IDs, Fotos, Anzeigenamen oder E-Mail-Adressen.
- Bei leerer Liste oder Störung nur den allgemeinen App-Hinweis und Button behalten. Nicknames stets als Text einsetzen; keine HTML-Einfügung aus der Antwort.
- Der Button „Tracacon App entdecken“ führt zu `https://www.tracacon.de/app`.

Vor dem Übernehmen des Pull Requests die neue SQL-Datei `20261215110000_website_new_members.sql` in Supabase ausführen. Bis zur Freigabe der Nutzer bleiben nur der Hinweis und der Button sichtbar. Es werden keine Produktionskonten angelegt und keine Einwilligungen vorausgewählt.
