# Schutz vor Bots (Cloudflare Turnstile)

Beim Registrieren, Anmelden, „Passwort vergessen“, „Code erneut senden“ und beim Händlerzugang per E-Mail prüft Cloudflare,
ob ein Mensch das Formular ausfüllt. Meist sieht man davon nichts, nur bei Verdacht erscheint ein Kästchen.
Anmelden mit Google ist nicht betroffen.

**Ohne Eintrag bei Cloudflare ist alles wie vorher.** Der Schutz wirkt erst, wenn auch Schritt 4 erledigt ist.
Die Reihenfolge ist wichtig: Schritt 4 zu früh würde die Anmeldung für alle sperren.

## Einschalten
1. **App übernehmen:** Pull Request übernehmen und warten, bis die neue Version live ist.
2. **Schlüssel anlegen:** [Cloudflare → Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile) öffnen, **Add widget** klicken.
   - Widget name: `Tracacon App`
   - Hostname: `tracacon-app.sm-f98.workers.dev`. Hat die App eine weitere Adresse, diese auch eintragen.
   - Region (falls gefragt): **Rest of World**
   - Widget mode: **Managed**
   - **Create** klicken. Es erscheinen zwei Schlüssel: **Sitekey** (öffentlich) und **Secret key** (geheim, nie weitergeben, nie in den Chat).
   Die Seite offen lassen.
3. **Sitekey in der App eintragen:** Cloudflare → Workers → `tracacon-app` → Settings → Variables and Secrets → **Add**.
   Typ **Text**, Name `TURNSTILE_SITE_KEY`, Wert = der **Sitekey**. Speichern mit **Deploy**.
   Danach in der App **abmelden und neu anmelden**. Das muss klappen, bevor es weitergeht.
4. **Secret key bei Supabase eintragen:** [Supabase → Authentication → Bot and Abuse Protection](https://supabase.com/dashboard/project/_/auth/protection).
   **Enable CAPTCHA protection** einschalten, Anbieter **Turnstile by Cloudflare** wählen, den **Secret key** einfügen, **Save**.
5. **Prüfen:** In einem privaten Browserfenster anmelden und einmal „Passwort vergessen“ ausprobieren.

## Wenn etwas nicht klappt
Zuerst bei Supabase (Schritt 4) **Enable CAPTCHA protection** wieder ausschalten und speichern. Dann läuft die Anmeldung sofort wieder wie vorher.
Danach erst die Variable bei Cloudflare entfernen. Nie nur die Variable entfernen, solange Supabase die Prüfung verlangt.

## Technik
- `src/components/bot-check.tsx` (Formular), `src/lib/bot-check.ts` (Schlüssel, Ergebnis), Übergabe als `captchaToken` an Supabase.
- Supabase prüft das Ergebnis selbst. So helfen auch direkte Anfragen an Supabase an der App vorbei nicht. Ein Ergebnis gilt nur einmal,
  deshalb prüft die App es nicht zusätzlich.
- `TURNSTILE_SITE_KEY` wird beim Aufruf gelesen, ein neuer Bau ist nicht nötig.
- Neue Formulare, die `signUp`, `signInWithPassword`, `signInWithOtp`, `resend` oder `resetPasswordForEmail` nutzen, brauchen `BotCheck` und `captchaToken`.
- Browsertest: `tests/e2e/bot_check_flow.py`.
