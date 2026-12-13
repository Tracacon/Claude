# Händlerkonzept (Stand 13.12.)

## Umgesetzt
- Profil-Feld **„Link zu eurem Online-Shop“** (eigene externe Adresse, optional). Der Shop in der App („Meine Inserate“) ist davon getrennt; er wird später ein eigener, separat verkaufbarer Zusatz (noch kein Bezahlsystem).
- **QR-Etiketten, Verkauf scannen, Verkaufsliste** sind für Händler ausgeblendet (Hinweis „Bald verfügbar“). Team und Admins sehen und nutzen sie weiter, auch in der Händler-Ansicht. Einschalten für alle: Cloudflare-Variable `STAND_WERKZEUGE_FUER_ALLE=1`. Code und Daten bleiben unverändert.

## Ein Konto für Homepage und App
Ist-Stand: Odoo (tracacon.de) und App (Supabase) haben getrennte Passwörter. Der Eindruck „ein Konto“ bei René entsteht, weil die App Odoo-Anmeldungen nur über die gleiche, bestätigte E-Mail-Adresse zuordnet.

- **Vorschlag A (empfohlen, klein):** Supabase ist das einzige Konto. Homepage-Knöpfe „Anmelden/Registrieren“ führen zur App-Anmeldung (`/de/anmelden`, vorbereitet, siehe GOOGLE-ANMELDUNG.md). Odoo-Login bleibt nur für Team, Ticketkauf und Händlerportal. Aufwand: ein Odoo-Menülink, ca. 1 Stunde; Registrierung in Odoo nach dem 3.1. abschalten.
- **Vorschlag B (echtes Single Sign-on, groß):** Odoo meldet über OAuth bei Supabase an. Etwa 1–2 Tage plus Tests, Risiko für Ticketkauf und Händlerportal. Nicht vor dem 3.1.

## Google-Anmeldung
Fertig im Code, Schalter `TRACACON_GOOGLE_AUTH` aus. Einrichtung: docs/GOOGLE-ANMELDUNG.md.

## Später (nur gemerkt)
Hochauflösende Händlerfiguren statt Pixel-Figur; QR mit voreingestelltem Cardmarket-Link; A4-Etikettenbögen mit Vorlage als Paket; Druck per WLAN/Bluetooth vom Handy; Marktplatz auch außerhalb der Messe zusammen mit eigenem Shop.
