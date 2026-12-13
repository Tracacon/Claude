# Händlerprofil und Tischbuchung

## Umgesetzt
- Profil-Feld **„Link zu eurem Online-Shop“** (eigene externe Adresse, optional). Der Shop in der App („Meine Inserate“) ist davon getrennt; er wird später ein eigener, separat verkaufbarer Zusatz (noch kein Bezahlsystem).
- **QR-Etiketten, Verkauf scannen, Verkaufsliste** sind für Händler ausgeblendet (Hinweis „Bald verfügbar“). Team und Admins sehen und nutzen sie weiter, auch in der Händler-Ansicht. Einschalten für alle: Cloudflare-Variable `STAND_WERKZEUGE_FUER_ALLE=1`. Code und Daten bleiben unverändert.

## Ein Händlerzugang für Homepage und App

Die Homepage bleibt der Einstieg für Tischbuchung, Rechnung und Händler-Stammdaten. Nach dem Zahlungseingang setzt das Team am **Verkaufsauftrag** einmal „Händler freigegeben“. Die App berücksichtigt den Auftrag beim nächsten erfolgreichen Terminabgleich. Eine Rechnung oder die Wahl der Rolle „Händler“ in der App löst keine Freigabe aus.

### Was ihr in der Vorschau sehen könnt

Unter **Team → Händlerkonten** die Buchungskontakte der Messe aufklappen. Ein Treffer in der Vorschau verleiht noch keine Rechte. Vor der ersten Aktivierung die Summen und die Zuordnung anhand einer bekannten Buchung vergleichen.

| Anzeige | Bedeutung und nächster Schritt |
| --- | --- |
| Eindeutiger Treffer | Tisch, Auftrag, Odoo-Portal und App passen zusammen. Bei aktiver Verbindung entfällt der zweite Antrag. |
| Erste Anmeldung oder Profilabschluss fehlt | Der Händler öffnet den Händlerbereich. Vorhandenes App-Konto verwenden. Bei der ersten Nutzung Spitznamen, Alter und Nutzungsbedingungen in der App bestätigen. |
| Abweichende Kontaktdaten oder mehrere Treffer | Zuordnung prüfen. Ein Teammitglied kann einen Sonderfall wie eine abweichende Buchungsadresse separat bearbeiten. |
| Vom Team abgelehnt | Die App überschreibt diese Entscheidung beim Abgleich nicht. |
| Abgleich nicht verfügbar oder älter als 24 Stunden | Odoo-Leserechte und Datenstand prüfen. Keine Buchung aus einer leeren Anzeige ableiten. |

### Einrichtung in der Testumgebung

1. Supabase → SQL Editor → New query. Mit [der lesenden Prüfung](../supabase/pruefen/fehlende-teile.sql) den Stand feststellen. Falls die Rechnungsfunktionen aus #217 fehlen, zuerst [diese Datei](../supabase/migrations/20261220090000_haendler_rechnungsangaben.sql) prüfen und ausführen. Dann [die Portal-Erweiterung](../supabase/migrations/20261220120000_haendlerportal.sql) ausführen und erneut prüfen. Erwartet werden null fehlende Teile. Das SQL allein erteilt keine neue Händlerfreigabe.
2. App mit der passenden Datenbank bereitstellen. Ohne Schalter bleiben Anmeldung und Freigabe wie bisher. Im Test-Worker die Variable `TRACACON_DEALER_PORTAL` auf `preview` setzen. Der Zugriff auf Odoo bleibt serverseitig. Für freigegebene Bestellungen braucht die Verbindung zusätzlich Leserechte auf Status und Kontakt des Auftrags sowie auf aktive Portalkonten der betroffenen Kontakte. Es werden nur Kennung, Kontakt, Login, E-Mail, Aktivstatus und Portalstatus gelesen. Keine Passwörter oder Buchhaltungsdaten. Bei fehlenden Rechten die Rechte des technischen Kontos gezielt prüfen.
3. **Team → Termine** öffnen und den Odoo-Abgleich starten. Danach die Vorschau unter **Team → Händlerkonten** prüfen. Im normalen Betrieb werden veraltete Termindaten beim Aufruf von Seiten mit Aktualitätsprüfung nach 15 Minuten im Hintergrund nachgeladen. Das ist kein fester Ausführungstakt. Nach wichtigen Änderungen den Abgleich direkt anstoßen.
4. Supabase Auth in der Testumgebung so konfigurieren, dass die Anmelde-E-Mail einen Zahlencode enthält. Vorlagen für den ersten Zugang und für wiederkehrende Mitglieder getrennt testen. Bestehende Registrierungs- und Wiederherstellungscodes erhalten. E-Mail-Bestätigung und Versandlimits prüfen. [Supabase-Anleitung](https://supabase.com/docs/guides/auth/auth-email-passwordless).
5. Nur im Test-Worker `TRACACON_DEALER_PORTAL=active` setzen und erneut abgleichen. Für Bestandskunden mit bestätigter Buchungsadresse wird das bestehende Profil verwendet. Ohne App-Zugang wird beim Anfordern des Codes ein technisches Auth-Konto für die App angelegt. Der Händler benötigt dafür kein zweites Passwort. Code und vorherige Freigabe sind getrennte Prüfungen.
6. In Odoo pro Website unter **Website → Konfiguration → Einstellungen → E-Commerce** die [Pflichtanmeldung beim Kauf](https://www.odoo.com/documentation/19.0/applications/websites/ecommerce/configuration/customer_accounts.html) prüfen. Die Pflicht gilt für den Checkout dieser Website. Vor einer Änderung die Auswirkung auf andere Produkte prüfen. Die bestehende Tischseite kann den Warenkorb bereits vor dem Anmelden zeigen. Für den direkten Einstieg vor der Tischwahl kann ein Odoo-Link auf `/web/login?redirect=/aussteller` gesetzt werden. Der Checkout bleibt die verbindliche Prüfung. EVENTIM bleibt getrennt.

### Ein gemeinsamer Anmeldevorgang

Den neuen Knopf [Mein Händlerbereich](../integrations/odoo/haendlerbereich.html) in einer Kopie der Odoo-Seite nach der Buchung und im Kundenportal einsetzen. Die Zieladresse im Test auf die Test-App ändern. Sie enthält weder E-Mail noch Freigabecode. Die Adresse `/de/haendler/start` öffnet bei bestehender App-Sitzung direkt den Händlerbereich.

Für den Wechsel **ohne neue Anmeldung** müssen Website und App denselben vertrauenswürdigen Anmeldedienst verwenden. Ein normales Odoo-Passwort stellt keine Sitzung bei Supabase her. Der Schalter `TRACACON_DEALER_PROVIDER` bleibt bis zur Einrichtung leer. Dann greift der persönliche E-Mail-Code.

- Einen gemeinsamen Anbieter in beiden Systemen einrichten und zuerst mit einem Portal-Testkonto prüfen. Für Odoo Online sind Anbieter und Bestandskontoverknüpfung in der konkreten Instanz zu prüfen. [Odoo-Beispiel](https://www.odoo.com/documentation/19.0/applications/general/users/google.html). Das Verwaltungskonto aus der Umstellung heraushalten.
- In Supabase einen [OIDC-Anbieter](https://supabase.com/docs/guides/auth/custom-oauth-providers) mit fester Ausstelleradresse und verifizierten E-Mails einrichten. Für den Worker den exakt eingerichteten Bezeichner wie `custom:tracacon` verwenden. Alternativ ist `google` möglich, sofern dieser Anbieter auch in Odoo und Supabase eingerichtet ist. Keine ungeprüfte E-Mail als verifiziert behandeln. Pflichtangaben, Datenschutztexte und Einwilligungen kontrollieren.
- Die im Supabase-Projekt angegebene Rücksprungadresse beim Anbieter eintragen. Im Worker `TRACACON_AUTH_ORIGIN` festlegen. In Supabase nur die konkreten Rückwege an dieser App-Adresse erlauben, jeweils `/de/haendler/antwort` und `/en/haendler/antwort`. Die App tauscht den einmaligen Code über die vorhandene Supabase-Bibliothek mit PKCE aus. Keine Passwörter zwischen den Diensten übertragen.
- Eine aktive Sitzung beim Anbieter kann eine weitere Anmeldung vermeiden. Ob eine Auswahl, Bestätigung oder erneute Anmeldung erscheint, entscheidet der Anbieter. Den Anmeldeweg mit dem vorhandenen Odoo-Portal im selben Browser prüfen. Beim Wechsel in einen anderen Browser oder die installierte Web-App kann eine eigene Bestätigung erforderlich sein.

### Daten und Ausnahmen

- Nur ein verkaufter Ausstellertisch mit bestätigtem Auftrag und gesetztem Haken zählt. Anmeldung, Auftrag und aktiver Odoo-Portalkontakt müssen dieselbe Kontakt-ID haben. E-Mail und Login müssen zur bestätigten Buchungsadresse passen. Ähnliche Namen reichen nie. Die interne Verknüpfung bleibt zur Vermeidung von Verwechslungen erhalten. Bei einem Kontaktwechsel vor der Neuzuordnung die Inhaberschaft beider Konten prüfen.
- Der öffentliche Name, das Logo, der Shop-Link und das Sortiment kommen aus den für diese Messe freigegebenen Angaben der Website. Ohne Zustimmung oder fehlende Angaben für den Termin bleibt ein Händler intern freigeschaltet, die öffentlichen Daten bleiben verborgen. Eigene Inserate, Nachrichten und veranstaltungsspezifische Angebote bleiben in der App. Die Rechnungsdaten werden bei verbundenen Händlern weiter in Odoo gepflegt. Es erfolgt kein Rückschreiben in Odoo. Frühere App-Daten bleiben erhalten.
- **Rücknahme** nach Entfernen des Hakens oder Storno beim nächsten erfolgreichen Abgleich. Bei abgelaufenen Daten nach 24 Stunden, abgelaufener Veranstaltung oder entfallender E-Mail-Bestätigung pausieren die automatischen Rechte. Frühere manuelle Freigaben und Einladungen bleiben selbständig. Für einen vollständigen Entzug auch diese unter Händlerkonten prüfen. Für eine sofortige Sperre kann das Team in der App die Freigabe zurücknehmen.
- **Rückweg** bei Problemen den Portal-Schalter auf `preview` zurückstellen und erfolgreich neu abgleichen. Falls dieser Abgleich nicht erreichbar ist, kann die Datenbankverwaltung [nur die automatischen Freigaben pausieren](../supabase/rollout/haendlerportal-pause.sql). Danach die Anbieter- und Portalvariablen entfernen. Keine vorhandenen Konten löschen.

### Abnahme vor dem öffentlichen Wechsel

- [ ] Gast kann keinen Tischkauf ohne Anmeldung abschließen. Ein bestehender Odoo-Kunde findet seine Buchung und muss sie in der App nicht erneut erfassen.
- [ ] Einen Testauftrag ohne Haken, mit Haken und nach Rücknahme abgleichen. Freigabe, Profil, Hallenplan und 3D prüfen. Ein zweiter Termin bleibt unberührt.
- [ ] Mit bestehendem Konto, neuem Konto und falscher E-Mail testen. Den Zugriff auf ein fremdes Profil ausschließen. Bei geänderter Kontakt-ID muss der Fall im Team landen.
- [ ] Nach Änderung von Logo, Sortiment und öffentlicher Zustimmung in Odoo aktualisieren und die Besucheransicht vergleichen. Keine Rechnungsdaten in der Besucheransicht.
- [ ] Test auf iPhone und Android mit gemeinsamer Anmeldung und E-Mail-Code, abgelaufenem Code sowie abgebrochener Anmeldung. Codes und Zugangsdaten nicht protokollieren.
- [ ] Erst nach der gemeinsamen Prüfung die Produktivumgebung nach derselben Reihenfolge aktualisieren. Daniel übernimmt den Pull Request nach Review und vorbereiteter Datenbank.

## Google-Anmeldung
Fertig im Code, Schalter `TRACACON_GOOGLE_AUTH` aus. Einrichtung: docs/GOOGLE-ANMELDUNG.md.

## Später (nur gemerkt)
Hochauflösende Händlerfiguren statt Pixel-Figur; QR mit voreingestelltem Cardmarket-Link; A4-Etikettenbögen mit Vorlage als Paket; Druck per WLAN/Bluetooth vom Handy; Marktplatz auch außerhalb der Messe zusammen mit eigenem Shop.
