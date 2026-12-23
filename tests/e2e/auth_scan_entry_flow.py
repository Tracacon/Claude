"""Price-check entry through email confirmation and return; local mock_supabase only."""
import os
import secrets
import re
import sys
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

FIXTURE_PASSWORD = secrets.token_urlsafe(24)

base = sys.argv[1]
assert urlsplit(base).hostname in {"localhost", "127.0.0.1"}, "Use the local account fixture."
chrome = os.environ.get("CHROME_PATH", "/usr/bin/chromium")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=chrome, args=["--no-sandbox", "--disable-gpu"])
    for locale, width, heading, start, login in [
        ("de", 320, "Was ist deine Karte wert?", "Jetzt Karte scannen", "Ich habe schon ein Konto"),
        ("en", 1366, "What is your card worth?", "Scan a card now", "I already have an account"),
    ]:
        with browser.new_context(viewport={"width": width, "height": 844}) as context:
            page = context.new_page()
            page.goto(f"{base}/{locale}/preis")
            expect(page).to_have_url(re.compile(rf"/{locale}/scannen/einstieg$"))
            main = page.get_by_role("main")
            expect(main.get_by_role("heading", name=heading)).to_be_visible()
            button = main.get_by_role("button", name=start)
            assert button.bounding_box()["height"] >= 44 and button.bounding_box()["y"] < 700
            alternative = main.get_by_role("link", name=login)
            assert alternative.bounding_box()["height"] >= 44
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            alternative.click()
            expect(page).to_have_url(re.compile(rf"/{locale}/anmelden\?weiter=preis$"))

    with browser.new_context(viewport={"width": 390, "height": 844}, locale="de-DE") as context:
        page = context.new_page()
        page.goto(f"{base}/de/scannen/einstieg")
        page.get_by_role("main").get_by_role("link", name="Ich habe schon ein Konto").click()
        expect(page).to_have_url(re.compile(r"/de/anmelden\?weiter=preis$"))
        main = page.get_by_role("main")
        expect(main.get_by_text("Danach geht es direkt zum Preis-Check.", exact=False)).to_be_visible()
        expect(main.get_by_role("link", name="Karten suchen ohne Konto")).to_be_visible()
        expect(main.get_by_text("wählst du erst nach der Anmeldung", exact=False)).to_be_visible()
        expect(main.get_by_text("Du bleibst auf diesem Gerät angemeldet", exact=False)).to_be_visible()
        expect(main.get_by_label("E-Mail-Adresse")).to_be_visible()
        link = main.get_by_role("link", name="Konto erstellen")
        assert link.bounding_box()["height"] >= 44
        link.click()
        expect(page).to_have_url(re.compile(r"/de/registrieren$"))
        expect(main.get_by_text("Schritt 1 von 2:", exact=False)).to_be_visible()
        expect(main.get_by_text("wählst du im nächsten Schritt", exact=False)).to_be_visible()
        main.get_by_label("E-Mail-Adresse").fill("preischeck-ux@example.invalid")
        main.get_by_label("Nickname").fill("PreischeckUX")
        main.get_by_label("Passwort", exact=True).fill(FIXTURE_PASSWORD)
        main.get_by_label("Passwort wiederholen").fill(FIXTURE_PASSWORD)
        main.locator('input[name="confirmAge"]').check()
        main.locator('input[name="acceptTerms"]').check()
        main.get_by_role("button", name="Konto erstellen").click()
        expect(main.get_by_text("Schritt 2 von 2:", exact=False)).to_be_visible()
        main.get_by_label("Bestätigungscode").fill("123456")
        main.get_by_role("button", name="Konto aktivieren").click()
        expect(page).to_have_url(re.compile(r"/de/scannen\?modus=preis$"), timeout=25_000)
        expect(main.get_by_role("heading", name="Preis-Check")).to_be_visible(timeout=20_000)
        expect(main.get_by_text("nur eine Karte", exact=False)).to_be_visible()
        expect(main.get_by_text("Wähle zuerst Variante und Zustand", exact=False)).to_be_visible()
        expect(main.get_by_text("gefilterten Link zu Cardmarket", exact=False)).to_be_visible()
        expect(main.get_by_role("button", name="Scannen starten")).to_be_visible()
        page.goto(f"{base}/de/scannen/einstieg")
        expect(page).to_have_url(re.compile(r"/de/scannen\?modus=preis$"))

    print("DE/EN: guest price-check, guest search, email account activation and scanner return checked.")
