"""Kleine Fehler: Passwort zurücksetzen, Marktplatz hinter der letzten Seite, Meine Inserate, kaputte Adresse, Drucken."""
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3005"
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    phone = {"viewport": {"width": 390, "height": 844}, "locale": "de-DE"}
    page = browser.new_context(**phone).new_page()

    # Andere E-Mail: Das Code-Feld erscheint erst nach der Antwort und nennt die neue Adresse
    page.goto(f"{BASE}/de/passwort-vergessen")
    page.get_by_label("E-Mail-Adresse").fill("erste@example.com")
    page.get_by_role("button", name="Code senden").click()
    expect(page.get_by_text("erste@example.com")).to_be_visible()
    page.get_by_role("button", name="Code erneut senden").click()
    expect(page.get_by_text("Neuer Code ist unterwegs.")).to_be_visible()
    page.get_by_role("button", name="Andere E-Mail-Adresse").click()

    def slow(route):
        if route.request.method == "POST":
            page.wait_for_timeout(1200)
        route.continue_()

    page.get_by_label("E-Mail-Adresse").fill("zweite@example.com")
    page.route("**/passwort-vergessen", slow)
    page.get_by_role("button", name="Code senden").click(no_wait_after=True)
    assert page.get_by_label("Code aus der E-Mail").count() == 0, "Code-Feld steht schon vor der Antwort da"
    expect(page.get_by_text("zweite@example.com")).to_be_visible()
    page.unroute("**/passwort-vergessen")
    print("ok  Passwort vergessen")

    # Hinter der letzten Seite: zurück zur ersten, der Filter bleibt
    page.goto(f"{BASE}/de/marktplatz?spiel=pokemon&seite=99")
    expect(page).to_have_url(re.compile(r"/de/marktplatz\?spiel=pokemon$"))
    print("ok  Marktplatz hinter der letzten Seite")

    for path in ("", "/follower", "/folgt"):
        answer = page.goto(f"{BASE}/de/u/%25E0%25A4{path}")
        assert answer.status < 500, (path, answer.status)
    print("ok  kaputte Profil-Adresse")

    # Drucken am schmalen Gerät: ganze Seite statt nur der ersten Bildschirmhöhe
    page.goto(f"{BASE}/de/datenschutz")
    area = "document.getElementById('app-scroll').clientHeight"
    assert page.evaluate(area) <= 844
    page.emulate_media(media="print")
    assert page.evaluate(area) > 1500, page.evaluate(area)
    page.emulate_media(media="screen")
    print("ok  Drucken")

    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("meine@example.com")
    page.get_by_label("Nickname").fill("meinekarten")
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.locator('input[name="confirmAge"]').check()
    page.locator('input[name="acceptTerms"]').check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    page.wait_for_url(lambda u: "/registrieren" not in u)
    page.goto(f"{BASE}/de/meine-inserate")
    expect(page.get_by_role("heading", name="Meine Inserate")).to_be_visible()
    print("ok  Meine Inserate öffnet")
    browser.close()
