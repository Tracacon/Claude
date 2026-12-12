"""Navigation und Preis-Check-Einstieg mit Browser und lokalem mock_supabase."""
import os
import re
import sys
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3099"
expected = ["Start", "Termine", "Scannen", "Marktplatz", "Profil"]

def phone(browser, width):
    return browser.new_context(viewport={"width": width, "height": 844}, has_touch=True, is_mobile=True).new_page()

def mobile_nav(page):
    return page.get_by_role("navigation", name="Hauptnavigation", exact=True)

def assert_tabs(page):
    nav = mobile_nav(page)
    expect(nav).to_be_visible()
    expect(nav.get_by_role("link")).to_have_count(len(expected))
    for label in expected:
        expect(nav.get_by_text(label, exact=True)).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH", "/usr/bin/chromium"), args=["--no-sandbox"]) as browser:
        for width in [320, 390]:
            page = phone(browser, width)
            page.goto(base + "/de")
            assert_tabs(page)
            mobile_nav(page).get_by_role("link", name="Termine").click()
            expect(page).to_have_url(re.compile("/de/termine$"))
            expect(mobile_nav(page).get_by_role("link", name="Termine")).to_have_attribute("aria-current", "page")
            mobile_nav(page).get_by_role("link", name="Scannen").click()
            expect(page.get_by_role("heading", name="Kartenpreis prüfen")).to_be_visible()
            assert_tabs(page)
            assert not page.context.cookies() or not any(c["name"] == "tc_preis_nach_login" for c in page.context.cookies())
            page.get_by_role("link", name="Anmelden oder Konto erstellen").click()
            expect(page).to_have_url(re.compile("/de/anmelden$"))
            assert any(c["name"] == "tc_preis_nach_login" and c["httpOnly"] for c in page.context.cookies())
            page.context.close()
        page = phone(browser, 390)
        page.goto(base + "/de/registrieren")
        page.get_by_label("E-Mail-Adresse").fill("navigation@tracacon.test")
        page.get_by_label("Nickname").fill("NavigationTest")
        page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
        page.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
        page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
        page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
        page.get_by_role("button", name="Konto erstellen").click()
        page.get_by_label("Bestätigungscode").fill("123456")
        page.get_by_role("button", name="Konto aktivieren").click()
        expect(page).to_have_url(re.compile("/de/profil$"))
        assert_tabs(page)
        page.get_by_role("button", name="Erstellen", exact=True).click()
        pop = page.get_by_role("dialog", name="Erstellen")
        expect(pop.get_by_role("link", name=re.compile("Inserat"))).to_be_visible()
        pop.get_by_role("button", name="Schließen").click(position={"x": 8, "y": 8})
        mobile_nav(page).get_by_role("link", name="Scannen").click()
        expect(page).to_have_url(re.compile(r"/de/scannen\?modus=preis$"))
        assert_tabs(page)
        assert not page.get_by_role("button", name="Erstellen", exact=True).is_visible()
        desk = browser.new_page(viewport={"width": 1280, "height": 800})
        desk.goto(base + "/de")
        expect(desk.get_by_role("link", name="Scannen", exact=True)).to_be_visible()
        expect(desk.get_by_role("link", name="Termine", exact=True)).to_be_visible()
        foreign = phone(browser, 390)
        foreign.goto(base + "/en")
        expect(foreign.get_by_role("navigation", name="Main navigation").get_by_role("link", name="Scan", exact=True)).to_be_visible()
        assert urlparse(foreign.url).path == "/en"
print("OK: 320/390 px, Besucher und Mitglied, Scanner-Login und direktes Scannen, Erstellen, Desktop und EN")
