"""Registrierung: Link aus der Bestätigungsmail bestätigt mit einem Klick und meldet an."""
import os
import re
import secrets
import sys
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
shots = sys.argv[2] if len(sys.argv) > 2 else None
chrome = os.environ.get("CHROME_PATH", "/usr/bin/chromium")
FIXTURE_PASSWORD = secrets.token_urlsafe(24)
link = "/de/registrieren/bestaetigen?token_hash=link-linktest_at_example_dot_invalid"

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=chrome, args=["--no-sandbox", "--disable-gpu"])
    mobile = {"viewport": {"width": 390, "height": 844}, "locale": "de-DE"}
    with browser.new_context(**mobile) as context:
        page = context.new_page()
        page.goto(f"{base}/de/registrieren")
        main = page.get_by_role("main")
        main.get_by_label("E-Mail-Adresse").fill("linktest@example.invalid")
        main.get_by_label("Nickname").fill("LinkSammler")
        main.get_by_label("Passwort", exact=True).fill(FIXTURE_PASSWORD)
        main.get_by_label("Passwort wiederholen").fill(FIXTURE_PASSWORD)
        main.locator('input[name="confirmAge"]').check()
        main.locator('input[name="acceptTerms"]').check()
        main.get_by_role("button", name="Konto erstellen").click()
        expect(main.get_by_text("Schritt 2 von 2:", exact=False)).to_be_visible()

    # Link aus der Mail, z. B. auf einem anderen Gerät: ein Klick, dann direkt angemeldet
    with browser.new_context(**mobile) as context:
        page = context.new_page()
        page.goto(base + link)
        expect(page).to_have_url(re.compile(r"/de/profil"), timeout=25_000)
        if shots: page.screenshot(path=f"{shots}/link-profil.png")
        expect(page.locator("text=LinkSammler >> visible=true").first).to_be_visible(timeout=15_000)

    # Link ein zweites Mal oder kaputt: Hinweis mit Weg zur Anmeldung
    with browser.new_context(**mobile) as context:
        page = context.new_page()
        page.goto(base + link)
        error = page.get_by_test_id("link-confirm-error")
        expect(error).to_contain_text("abgelaufen oder wurde schon benutzt")
        if shots:
            page.screenshot(path=f"{shots}/link-ungueltig.png")
        expect(error.get_by_role("link", name="Zur Anmeldung")).to_be_visible()
        page.goto(f"{base}/de/registrieren/bestaetigen")
        expect(page.get_by_test_id("link-confirm-error")).to_be_visible()
    browser.close()
print("Registrierung per Link aus der Mail: Bestätigung mit einem Klick, angemeldet, zweiter Klick abgefangen: geprüft.")
