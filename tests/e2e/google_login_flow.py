"""Lokaler Browsertest für beide Einstiege, PKCE und die Begrüßung (ohne echtes Google-Konto)."""
import os
import re
import sys
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
chrome = os.environ.get("CHROME_PATH", "/usr/bin/chromium")
google = "Mit Google fortfahren"

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=chrome, args=["--no-sandbox", "--disable-gpu"])
    mobile = {"viewport": {"width": 390, "height": 844}, "locale": "de-DE"}

    with browser.new_context(**mobile) as context:
        page = context.new_page()
        page.goto(f"{base}/de/anmelden/google/antwort?code=abbruch")
        expect(page.get_by_text("Die Google-Anmeldung wurde nicht abgeschlossen.", exact=False)).to_be_visible()
        expect(page.get_by_label("E-Mail-Adresse")).to_be_visible()
        page.goto(f"{base}/de/registrieren")
        expect(page.get_by_role("link", name=google)).to_be_visible()
        expect(page.get_by_label("E-Mail-Adresse")).to_be_visible()
        expect(page.get_by_text("Konto ab 16 Jahren.", exact=False)).to_be_visible()
        expect(page.get_by_role("link", name="Datenschutz", exact=True).first).to_have_attribute("href", "/de/datenschutz")
        page.goto(f"{base}/de/datenschutz")
        expect(page.get_by_role("heading", name="Anmeldung mit Google (freiwillig)")).to_be_visible()
        expect(page.get_by_role("link", name="Google-Datenschutzerklärung")).to_have_attribute("href", "https://policies.google.com/privacy?hl=de")
        page.goto(f"{base}/en/datenschutz")
        expect(page.get_by_role("heading", name="Sign-in with Google (optional)")).to_be_visible()
        page.goto(f"{base}/en/registrieren")
        expect(page.get_by_text("Accounts are for ages 16 and up.", exact=False)).to_be_visible()

        # Der Flyer darf vor dem Anlegen des Profils schon zum Preischeck führen.
        page.goto(f"{base}/de/messepass/preis?konto=login")
        expect(page).to_have_url(re.compile(r"/de/anmelden\?weiter=preis$"))
        # „next start“ leitet lokal auf „localhost“ um. Der Rückweg braucht dieselbe Adresse wie der Start.
        page.goto(f"{base}/de/anmelden?weiter=preis")
        page.get_by_role("link", name=google).click()
        expect(page).to_have_url(re.compile(r"/de/willkommen$"))
        expect(page.locator('input[type="password"]')).to_have_count(0)
        page.get_by_label("Nickname").fill("GoogleSammler")
        page.locator('button[type="submit"]').first.click()
        expect(page).to_have_url(re.compile(r"/de/willkommen$"))
        expect(page.get_by_text("Bitte akzeptiere die Community-Regeln.")).to_be_visible()
        page.locator('input[name="acceptTerms"]').check()
        page.locator('button[type="submit"]').first.click()
        expect(page.get_by_text("Ein eigenes Konto ist ab 16 Jahren. Bitte bestätige dein Alter.")).to_be_visible()
        expect(page).to_have_url(re.compile(r"/de/willkommen$"))
        page.locator('input[name="confirmAge"]').check()
        page.locator('button[type="submit"]').first.click()
        expect(page).to_have_url(re.compile(r"/de/scannen\?modus=preis$"), timeout=15_000)

    # Website und App landen bei derselben Anmeldung. Ein neuer Browser sieht
    # über denselben OAuth-Nutzer das vorhandene Profil, ohne zweite Begrüßung.
    with browser.new_context(**mobile) as context:
        page = context.new_page()
        page.goto(f"{base}/de/anmelden")
        page.get_by_role("link", name=google).click()
        expect(page).to_have_url(re.compile(r"/de/profil$"))
        expect(page.get_by_role("heading", name="GoogleSammler", exact=True)).to_be_visible()
        page.goto(f"{base}/de/admin")
        expect(page).not_to_have_url(re.compile(r"/de/admin$"))

    # Vorhandenes Passwort-Konto behält Profil und ID. Die Kontozuordnung ist
    # hier nachgebildet; echte Provider-Zuordnung zusätzlich in Staging prüfen.
    with browser.new_context(**mobile) as context:
        page = context.new_page()
        page.goto(f"{base}/de/registrieren")
        page.get_by_label("E-Mail-Adresse").fill("stammgast@example.test")
        page.get_by_label("Nickname").fill("Stammgast")
        page.get_by_label("Passwort", exact=True).fill("Messekarten!2026")
        page.locator('input[name="confirmAge"]').check()
        page.locator('input[name="acceptTerms"]').check()
        page.get_by_role("button", name="Konto erstellen").click()
        page.get_by_label("Bestätigungscode").fill("123456")
        page.get_by_role("button", name="Konto aktivieren").click()
        expect(page).to_have_url(re.compile(r"/de/profil$"))

    with browser.new_context(**mobile) as context:
        context.add_cookies([{"name": "tc_oauth_test_account", "value": "stammgast@example.test", "url": base}])
        page = context.new_page()
        page.goto(f"{base}/de/anmelden")
        page.get_by_role("link", name=google).click()
        expect(page).to_have_url(re.compile(r"/de/profil$"))
        expect(page.get_by_role("heading", name="Stammgast", exact=True)).to_be_visible()

    # Ohne vorgemerktes Ziel geht es nach der Begrüßung direkt ins Profil, ohne Frage nach der Rolle.
    with browser.new_context(**mobile) as context:
        context.add_cookies([{"name": "tc_oauth_test_account", "value": "neu@example.test", "url": base}])
        page = context.new_page()
        page.goto(f"{base}/de/anmelden")
        page.get_by_role("link", name=google).click()
        expect(page).to_have_url(re.compile(r"/de/willkommen$"))
        page.get_by_label("Nickname").fill("GoogleNeu")
        page.locator('input[name="confirmAge"]').check()
        page.locator('input[name="acceptTerms"]').check()
        page.locator('button[type="submit"]').first.click()
        expect(page).to_have_url(re.compile(r"/de/profil$"), timeout=15_000)

    print("Google: Aktivierung, PKCE, Wiederanmeldung, Rolle und Preischeck-Rückweg geprüft")
