# Registrierungsmail mit Bestätigungslink

Seit 26.12.2026 enthält die Registrierungsmail einen Knopf **„E-Mail bestätigen“**. Ein Tipp darauf bestätigt die Adresse und meldet direkt in der Tracacon App an. Der Code steht weiter darunter, falls der Knopf nicht klappt.

- Ziel des Links: `/de/registrieren/bestaetigen?token_hash=…` (englisch `/en/…`, je nach Sprache bei der Registrierung).
- Die Seite bestätigt erst im Browser (`confirmRegistrationLink` in `src/lib/actions/auth.ts`, `verifyOtp` mit `token_hash`). Mail-Programme, die Links vorab aufrufen, verbrauchen den Link so nicht.
- Danach wie beim Code: Nickname aus der Registrierung übernehmen, weiter zum Profil (bei Problemen zur Begrüßungsseite).
- Abgelaufener oder schon benutzter Link: Hinweis mit „Zur Anmeldung“ und „Neu registrieren“.

## Vorlage in Supabase eintragen (einmalig, macht Daniel)

Die Vorlage liegt in [`supabase/emails/registrierung-bestaetigen.html`](../supabase/emails/registrierung-bestaetigen.html).

1. Supabase öffnen, Projekt wählen.
2. Links **Authentication**, dann **Emails** (bzw. **Email Templates**).
3. Reiter **Confirm signup** wählen.
4. Betreff z. B.: `Bestätige deine E-Mail für Tracacon`
5. Den ganzen Inhalt im Feld **Body** (bzw. **Message body**) löschen und den Inhalt der Vorlagendatei einfügen.
6. Unten **Save** klicken.
