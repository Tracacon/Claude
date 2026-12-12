# Gemeinsame Tracacon-Anmeldung
Die Homepage verlinkt **Mein TRACACON** auf
[die vorhandene App-Anmeldung](https://tracacon-app.sm-f98.workers.dev/de/anmelden).
Beide Einstiege verwenden dasselbe Supabase-Konto. Händlerportal, Odoo-Login und EVENTIM-Kauf unverändert lassen.
Facebook ist nicht Teil dieser Änderung.

## Vor der Freischaltung
1. Im vorhandenen Tracacon-Projekt in [Google Auth Platform](https://console.cloud.google.com/auth/clients)
   eine Webanwendung einrichten: Name, öffentliche Homepage und Datenschutzerklärung von Tracacon,
   nur OpenID, E-Mail und Profil. Als Google-Weiterleitungs-URI genau den Callback eintragen, den
   [Supabase für Google anzeigt](https://supabase.com/docs/guides/auth/social-sign-in/auth-google).
2. In Supabase → Authentication → Sign In / Providers → Google die Client-ID und das Secret speichern.
   Secrets nur in den vorgesehenen Feldern eingeben, nicht per Chat oder in GitHub.
   In Authentication → URL Configuration die beiden exakten App-Rückwege zulassen:
   - `https://tracacon-app.sm-f98.workers.dev/de/anmelden/google/antwort`
   - `https://tracacon-app.sm-f98.workers.dev/en/anmelden/google/antwort`

   Für einen Staging-Test separate Rückwege, separates Supabase-Projekt und den passenden
   `TRACACON_AUTH_ORIGIN` verwenden. Keine Wildcards nötig.
3. **Vor Aktivierung in der Live-App:** Neue Testperson, bestehende E-Mail-Testperson, Abbruch und Rückweg aus
   dem Messepass mit echten Google-Testkonten prüfen. Bestehende Profil-ID und Binder müssen gleich bleiben.
   Google-Daten schalten keine Rollen frei; Supabase ordnet die Konten nur anhand verifizierter
   Identitäten zu. Bei abweichender Adresse erst das bisherige Konto benutzen, keine Dubletten zusammenführen.
4. App-Variable `TRACACON_GOOGLE_AUTH=1` erst nach erfolgreichem Test setzen. Ohne diesen Schalter bleiben
   App und Homepage-Einstieg bei E-Mail. Keine SQL-Migration. Bei Problemen den Schalter wieder ausschalten;
   bei einem Sicherheitsvorfall zusätzlich den Google-Provider bei Supabase deaktivieren.
5. In Odoo nur den neuen Link **Mein TRACACON** ergänzen; vorhandenen Händler-Login und Ticketlinks beibehalten.
