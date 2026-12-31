# Mit Google anmelden: einschalten

Der Knopf „Mit Google fortfahren“ ist in der App fertig, aber noch ausgeschaltet (Stand 31.12.2026).
Du brauchst etwa sechs Schritte in drei Diensten: Google, Supabase, Cloudflare. Am besten am Computer.

**Reihenfolge einhalten.** Der Knopf erscheint erst durch Schritt 5. Bis dahin merkt niemand etwas.

**Wichtig:** Das „Client Secret“ ist geheim. Nur in das Feld bei Supabase einfügen, nie in den Chat, nie auf GitHub.

## Vorher
Die Datenschutzerklärung enthält jetzt einen eigenen Abschnitt zur freiwilligen Google-Anmeldung (DE/EN). Der Google-Knopf zeigt vor der Weiterleitung die Altersgrenze und verlinkt den Datenschutz. Vor Schritt 5 sicherstellen, dass diese Fassung öffentlich erreichbar und vom Betreiber datenschutzrechtlich geprüft/freigegeben ist (Rechtsgrundlage, Drittlandtransfer, Speicherdauer auch bei abgebrochener Erst-Anmeldung, Betreiberangaben). Die allgemeine Entwurfskennzeichnung bleibt bis zur juristischen Prüfung bestehen. Google erstellt bei erfolgreicher OAuth-Anmeldung bereits Auth-Metadaten; die App lässt die Nutzung eines vollständigen Profils erst nach Alters- und Regelbestätigung zu. Kein Zugriff auf weitere Google-Dienste erforderlich.

Quellen zur Prüfung (31.12.2026):
- [Supabase: Google OAuth](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) und [Identity Linking](https://supabase.com/docs/guides/auth/auth-identity-linking)
- [Google: OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect), [Daten bei Google-Anmeldung](https://support.google.com/accounts/answer/12921417?hl=de)
- [Google: Datenschutz](https://policies.google.com/privacy?hl=de), [Drittlandübermittlung](https://policies.google.com/privacy/frameworks?hl=de)
- [DSGVO Art. 6 und 13](https://eur-lex.europa.eu/eli/reg/2016/679/oj/de)

## 1. Google: Tracacon vorstellen
1. [Google Auth Platform](https://console.cloud.google.com/auth/overview) öffnen und mit dem Google-Konto von Tracacon anmelden.
2. Oben ein vorhandenes Tracacon-Projekt wählen oder ein neues anlegen, Name `Tracacon`.
3. Falls Google eine Einrichtung anbietet, starten und ausfüllen:
   - Name der App: `Tracacon`
   - E-Mail für Rückfragen: die Tracacon-Adresse
   - Zielgruppe: **Extern**
4. Unter [Branding](https://console.cloud.google.com/auth/branding) eintragen:
   - Startseite: `https://tracacon-app.sm-f98.workers.dev/de`
   - Datenschutz: `https://tracacon-app.sm-f98.workers.dev/de/datenschutz`
   - Kein Logo hochladen. Ein Logo muss Google erst prüfen, das dauert.
5. Unter [Data Access](https://console.cloud.google.com/auth/scopes) nur `openid`, `userinfo.email` und `userinfo.profile` wählen.
6. Unter [Audience](https://console.cloud.google.com/auth/audience) auf **Publish app** („App veröffentlichen“) klicken.

## 2. Google: Zugangsdaten anlegen
1. [Neuen Client anlegen](https://console.cloud.google.com/auth/clients/create), Typ **Webanwendung**, Name `Tracacon App`.
2. Bei **Autorisierte JavaScript-Quellen** eintragen:

   `https://tracacon-app.sm-f98.workers.dev`
3. Bei **Autorisierte Weiterleitungs-URIs** eintragen:

   `https://kdhyutvqinjwzzcyqjgo.supabase.co/auth/v1/callback`
4. **Erstellen** klicken. Es erscheinen **Client-ID** und **Client Secret**. Das Fenster offen lassen.

## 3. Supabase: Google einschalten
1. [Supabase → Google](https://supabase.com/dashboard/project/kdhyutvqinjwzzcyqjgo/auth/providers?provider=Google) öffnen.
2. Google einschalten, **Client-ID** und **Client Secret** einfügen, **Save**.
3. Prüfen, ob dort als Callback genau die Adresse aus Schritt 2.3 steht.

## 4. Supabase: Rückwege erlauben
[Supabase → URL Configuration](https://supabase.com/dashboard/project/kdhyutvqinjwzzcyqjgo/auth/url-configuration) öffnen.
Bei **Redirect URLs** beide Adressen hinzufügen, nichts Vorhandenes löschen:
- `https://tracacon-app.sm-f98.workers.dev/de/anmelden/google/antwort`
- `https://tracacon-app.sm-f98.workers.dev/en/anmelden/google/antwort`

## 5. Cloudflare: Knopf einschalten
Cloudflare → Workers → `tracacon-app` → Settings → Variables and Secrets → **Add**.
Typ **Text**, Name `TRACACON_GOOGLE_AUTH`, Wert `1`. Speichern mit **Deploy**.

## 6. Prüfen
Jedes Mal in einem neuen privaten Browserfenster:
1. Mit einem Google-Konto anmelden, das noch kein Tracacon-Konto hat. Du landest bei „Willkommen“ und danach im Profil.
2. Mit einem Google-Konto anmelden, dessen E-Mail schon bei Tracacon registriert ist. Dein bisheriges Profil mit Bindern muss erscheinen.
3. Die Anmeldung bei Google abbrechen. Es erscheint ein Hinweis, und die Anmeldung per E-Mail geht weiter.
4. Direkt aus dem Gast-Preischeck auf „Kostenloses Konto anlegen“. Im Google-Dialog zum richtigen Konto wechseln; nach neuer Profil-Einrichtung bzw. Wiederanmeldung muss der Preischeck erneut öffnen.
5. In DE und EN prüfen: Datenschutzhinweis vor Weiterleitung sichtbar, 16+ und Community-Regeln bei einem neuen Profil nötig, keine neue Team/Admin-Rolle.

Google zeigt beim Anmelden eventuell die Adresse `kdhyutvqinjwzzcyqjgo.supabase.co` statt „Tracacon“. Das ist richtig so.

## Handy, installierte Web-App und Instagram
Die aktuelle App ist eine Web-App. Android Chrome, iOS Safari, normale Desktopbrowser und installierte Web-App verwenden denselben HTTPS-Web-OAuth-Client. Die externen Redirects funktionieren ohne eingebettetes Google-SDK; spätere native Store-Apps benötigen eigene OAuth-Clients.
Google verweigert Anmeldungen in eingebetteten Browsern. Erkannte Instagram-/Facebook-/sonstige In-App-Browser zeigen deshalb direkt einen kopierbaren Link für Safari oder Chrome und starten Google nicht. Der Link enthält nur einen festen öffentlichen App-Einstieg; nach dem Wechsel wird die Preischeck-Rückkehr im neuen Browser wiederhergestellt, **keine Cookies, Sitzungen oder OAuth-Daten werden übertragen**. Die E-Mail-Anmeldung bleibt verfügbar.
Auf dem iOS-Home-Bildschirm sind Cookies/Sitzungen von Safari getrennt. Falls der OAuth-Dialog auf einem konkreten Gerät nicht in die installierte Web-App zurückkehrt, kann der Nutzer im normalen Browser fortfahren, dann ein Tracacon-Passwort setzen und sich auch in der installierten App anmelden. Alternativ die Web-App nach erfolgreicher Browseranmeldung neu zum Home-Bildschirm hinzufügen (iOS kann beim Hinzufügen Cookies übernehmen; Gerät prüfen). Nicht behaupten, dass das ursprüngliche installierte Symbol danach automatisch angemeldet ist.

Geräte-Abnahme vor Freigabe:
- Android Chrome und iOS Safari: neues Google-Konto, 16+/Regelbestätigung, vorhandenes Konto mit gleicher bestätigter Mail, Preischeck-Link und Abbruch.
- Android installierte PWA und iOS Home-Screen: Google Dialog beendet sich, App kehrt zurück, Sitzung bleibt nach Schließen/Öffnen gültig; falls nicht, angezeigter Browser-/E-Mail-Fallback.
- Instagram auf iOS und Android: Google-Link wird nicht angeboten, sichere Link-Kopie -> externer Browser -> neu gestarteter OAuth -> Preischeck-Rückkehr; E-Mail weiterhin sichtbar. Auch direkte alte OAuth-URL muss bei erkanntem In-App Browser zurück zur Anleitung leiten.
- Bei unbekanntem In-App Browser kann der Nutzer weiterhin Googles Fehlermeldung sehen. Dann Link im echten Browser öffnen; keine User-Agent-Manipulation.
- Keine echte Anmeldung oder Speicher-/Sitzungsteilung ohne Test mit realem Gerät und dafür vorgesehenem Konto als erfolgreich markieren.

Quellen: [Google OAuth Best Practices](https://developers.google.com/identity/protocols/oauth2/resources/best-practices), [Google OAuth-Richtlinien](https://developers.google.com/identity/protocols/oauth2/policies), [Supabase PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow), [Apple Home-Screen-Apps und OAuth (WWDC23)](https://developer.apple.com/videos/play/wwdc2023/10120/?time=884), [WebKit 17.2 Login-Cookies beim Hinzufügen](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/).

## Wenn etwas nicht klappt
Bei Cloudflare `TRACACON_GOOGLE_AUTH` auf `0` setzen und mit **Deploy** speichern. Der Knopf verschwindet, die Anmeldung per E-Mail läuft weiter.
Wer sich nur mit Google angemeldet hat, kommt dann über „Passwort vergessen“ in sein Konto.
Bei einem Sicherheitsvorfall zusätzlich Google bei Supabase (Schritt 3) ausschalten.

Meldet Google `redirect_uri_mismatch`, stimmt die Adresse aus Schritt 2.3 nicht genau.

## Technik
- Code: `src/lib/google-auth.ts`, `src/app/[locale]/anmelden/google`, `src/components/google-auth-button.tsx`. Keine SQL-Migration.
- App und Homepage verwenden dasselbe Supabase-Konto. Händlerportal, Odoo-Login und EVENTIM-Kauf bleiben unverändert.
  In Odoo nur den Link **Mein TRACACON** zur [App-Anmeldung](https://tracacon-app.sm-f98.workers.dev/de/anmelden) ergänzen.
- Google-Daten schalten keine Rollen frei. Supabase ordnet Konten nur anhand bestätigter E-Mail-Adressen zu. Bei abweichender Adresse
  das bisherige Konto benutzen, keine Dubletten zusammenführen.
- Staging: eigenes Supabase-Projekt, eigene Rückwege und passendes `TRACACON_AUTH_ORIGIN`. Keine Platzhalter in den Rückwegen.
- Browsertest: `tests/e2e/google_login_flow.py` (App mit `TRACACON_GOOGLE_AUTH=1 TRACACON_AUTH_ORIGIN=http://127.0.0.1:3005`, gestartet mit `npx next start -H 127.0.0.1 -p 3005`, damit alle Adressen gleich bleiben).
