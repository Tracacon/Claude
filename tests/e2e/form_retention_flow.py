"""Regression: registration/onboarding/dealer profile preserve inputs on failures (local mock only)."""
import os, re, secrets, sys
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1]
assert urlparse(BASE).hostname in ("127.0.0.1", "localhost")
PASSWORD = "Aa1!" + secrets.token_urlsafe(24)
GENERIC = "Etwas ist schiefgelaufen. Bitte versuch es noch einmal."


def register(page, email, nickname):
    page.goto(BASE + "/de/registrieren")
    page.locator("input[name=email]").fill(email)
    page.locator("input[name=nickname]").fill(nickname)
    page.locator("input[name=password]").fill(PASSWORD)
    page.locator("input[name=confirmAge]").check()
    page.locator("input[name=acceptTerms]").check()
    page.locator("input[name=showSignup]").uncheck()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()


def fail_post(route):
    if route.request.method == "POST":
        route.abort()
    else:
        route.continue_()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH", "/usr/bin/google-chrome"), args=["--no-sandbox", "--disable-dev-shm-usage"])
    mobile = {"viewport": {"width": 390, "height": 844}, "has_touch": True}
    with browser.new_context(**mobile) as context:
        page = context.new_page()
        page.goto(BASE + "/de/registrieren")
        page.locator("input[name=email]").fill("ungueltig")
        page.locator("input[name=nickname]").fill("FormRetained")
        page.locator("input[name=password]").fill(PASSWORD)
        page.locator("input[name=confirmAge]").check()
        page.locator("input[name=acceptTerms]").check()
        page.locator("input[name=showSignup]").uncheck()
        page.get_by_role("button", name="Konto erstellen").click()
        expect(page.get_by_text("Bitte gib eine gültige E-Mail-Adresse ein.")).to_be_visible(timeout=30000)
        expect(page.locator("input[name=email]")).to_have_value("ungueltig")
        expect(page.locator("input[name=nickname]")).to_have_value("FormRetained")
        assert page.locator("input[name=password]").input_value() == PASSWORD
        expect(page.locator("input[name=confirmAge]")).to_be_checked()
        expect(page.locator("input[name=acceptTerms]")).to_be_checked()
        expect(page.locator("input[name=showSignup]")).not_to_be_checked()
        page.locator("input[name=email]").fill("retention@example.invalid")
        page.route(BASE + "/de/registrieren*", fail_post)
        page.get_by_role("button", name="Konto erstellen").click()
        expect(page.get_by_text(GENERIC, exact=True)).to_be_visible(timeout=30000)
        assert page.locator("input[name=password]").input_value() == PASSWORD
        expect(page.locator("input[name=showSignup]")).not_to_be_checked()
        expect(page.locator("input[name=email]")).to_have_value("retention@example.invalid")
        page.unroute(BASE + "/de/registrieren*", fail_post)
        page.get_by_role("button", name="Konto erstellen").click()
        expect(page.get_by_role("heading", name="E-Mail-Adresse bestätigen")).to_be_visible(timeout=30000)
        expect(page.locator("input[name=password]")).to_have_count(0)
        page.get_by_label("Bestätigungscode").fill("999999")
        page.get_by_role("button", name="Konto aktivieren").click()
        expect(page.locator("#token-error")).to_be_visible(timeout=30000)
        expect(page.get_by_label("Bestätigungscode")).to_have_value("999999")
        page.get_by_label("Bestätigungscode").fill("123456")
        page.route(BASE + "/de/registrieren*", fail_post)
        page.get_by_role("button", name="Konto aktivieren").click()
        expect(page.get_by_text(GENERIC, exact=True)).to_be_visible(timeout=30000)
        expect(page.get_by_label("Bestätigungscode")).to_have_value("123456")
        page.unroute(BASE + "/de/registrieren*", fail_post)
        page.get_by_role("button", name="Konto aktivieren").click()
        expect(page).to_have_url(re.compile(r"/de/profil$"), timeout=30000)
        print("Registrierung: Validierung + Netzabbruch, Opt-out und Pflichtangaben bleiben, Erfolg und Passwortfeld entfernt; Bestätigungscode ebenfalls erhalten.")

    with browser.new_context(**mobile) as context:
        page = context.new_page()
        register(page, "onboard-retention@example.invalid", "vergeben")
        expect(page).to_have_url(re.compile(r"/de/willkommen$"), timeout=30000)
        page.locator("input[name=nickname]").fill("vergeben")
        page.locator("input[name=password]").fill(PASSWORD)
        page.locator("input[name=confirmAge]").check()
        page.locator("input[name=acceptTerms]").check()
        page.get_by_role("button", name="Los geht's").click()
        expect(page.get_by_text("Dieser Nickname ist schon vergeben.")).to_be_visible(timeout=30000)
        expect(page.locator("input[name=nickname]")).to_have_value("vergeben")
        assert page.locator("input[name=password]").input_value() == PASSWORD
        expect(page.locator("input[name=confirmAge]")).to_be_checked()
        expect(page.locator("input[name=acceptTerms]")).to_be_checked()
        page.locator("input[name=nickname]").fill("WelcomeKeep")
        page.route(BASE + "/de/willkommen*", fail_post)
        page.get_by_role("button", name="Los geht's").click()
        expect(page.get_by_text(GENERIC, exact=True)).to_be_visible(timeout=30000)
        assert page.locator("input[name=password]").input_value() == PASSWORD
        expect(page.locator("input[name=confirmAge]")).to_be_checked()
        expect(page.locator("input[name=acceptTerms]")).to_be_checked()
        expect(page.locator("input[name=nickname]")).to_have_value("WelcomeKeep")
        page.unroute(BASE + "/de/willkommen*", fail_post)
        page.get_by_role("button", name="Los geht's").click()
        expect(page).to_have_url(re.compile(r"/de/profil$"), timeout=30000)
        print("Onboarding: vergebener Nickname erhält Passwort und Pflichtangaben; erneutes Absenden erfolgreich.")

    with browser.new_context(**mobile) as context:
        page = context.new_page()
        register(page, "haendler@retention.invalid", "ShopKeep")
        expect(page).to_have_url(re.compile(r"/de/profil$"), timeout=30000)
        page.goto(BASE + "/de/haendler/profil")
        fields = {"shop_name": "Testshop", "about": "Eigene Beschreibung", "link": "https://example.invalid/shop",
                  "city": "Stuttgart", "address": "Teststraße 1", "bill_name": "Firma Test", "bill_street": "Testweg 4", "bill_zip": "12345",
                  "bill_city": "Kornwestheim", "bill_country": "Deutschland", "phone": "0123456789", "vat_id": "DE123456789"}
        for name, value in fields.items():
            page.locator(f"[name={name}]").fill(value)
        page.locator('input[name=tcgs][value=pokemon]').locator('..').click()
        page.locator('input[name=tcgs][value=magic]').locator('..').click()
        page.locator('input[name=products][value=singles]').locator('..').click()
        page.get_by_role("button", name="Speichern", exact=True).click()
        expect(page.get_by_text("Bitte lade dein Logo hoch.")).to_be_visible(timeout=30000)
        for name, value in fields.items():
            expect(page.locator(f"[name={name}]")).to_have_value(value)
        expect(page.locator('input[name=tcgs][value=pokemon]')).not_to_be_checked()
        expect(page.locator('input[name=tcgs][value=magic]')).to_be_checked()
        expect(page.locator('input[name=products][value=singles]')).not_to_be_checked()
        page.route(BASE + "/de/haendler/profil*", fail_post)
        page.get_by_role("button", name="Speichern", exact=True).click()
        expect(page.get_by_text("Das hat nicht geklappt. Bitte versuch es noch einmal.", exact=True)).to_be_visible(timeout=30000)
        for name, value in fields.items():
            expect(page.locator(f"[name={name}]")).to_have_value(value)
        expect(page.locator('input[name=tcgs][value=pokemon]')).not_to_be_checked()
        expect(page.locator('input[name=tcgs][value=magic]')).to_be_checked()
        expect(page.locator('input[name=products][value=singles]')).not_to_be_checked()
        page.unroute(BASE + "/de/haendler/profil*", fail_post)
        print("Händlerprofil: alle 12 Eingaben sowie Spiel-/Produktwahl nach serverseitigem Fehler und Netzabbruch erhalten.")
    browser.close()
