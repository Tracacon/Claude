"""Angefangene Inserate und Beiträge sind nach Zurück oder Neuladen noch da, nach dem Speichern nicht mehr.

Voraussetzungen wie in tests/e2e/README.md (frisch gestarteter Testserver).
Aufruf: python3 tests/e2e/draft_flow.py http://127.0.0.1:3005
"""
import os
import re
import sys
import tempfile

from PIL import Image
from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3005"


def register(page, name):
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(f"{name.lower()}@example.invalid")
    page.get_by_label("Nickname").fill(name)
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))


with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if os.environ.get("CHROME_PATH"):
        launch["executable_path"] = os.environ["CHROME_PATH"]
    with p.chromium.launch(**launch) as browser:
        page = browser.new_context(viewport={"width": 390, "height": 800}, locale="de-DE", has_touch=True).new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        register(page, "Ana")
        new = f"{BASE}/de/marktplatz/neu?hand=1"
        note = page.get_by_text("Deine angefangenen Eingaben sind noch da.")

        def away_and_back():
            page.evaluate("document.querySelector(\"a[href='/de/marktplatz']\").click()")
            expect(page).to_have_url(re.compile(r"/de/marktplatz$"))
            page.go_back()
            expect(page).to_have_url(re.compile(r"/marktplatz/neu\?hand=1$"))

        page.goto(new)
        page.wait_for_timeout(500)
        away_and_back()
        page.wait_for_timeout(500)
        expect(note).to_have_count(0)
        print("  ✓ Nichts eingegeben: kein Hinweis")

        photo = os.path.join(tempfile.mkdtemp(), "karte.jpg")
        Image.new("RGB", (900, 1260), (160, 40, 120)).save(photo, "JPEG")
        page.locator("#listing-photo-gallery").set_input_files([photo])
        page.get_by_role("button", name="Übernehmen").click()
        expect(page.get_by_text("Wird hochgeladen")).to_have_count(0, timeout=15000)
        page.locator("#title").fill("Elsa Enchanted Lorcana")
        page.locator("#description").fill("Aus dem Booster,\nsofort in die Hülle")
        page.get_by_label("TCG", exact=True).select_option("lorcana")
        page.get_by_label("Preis (€)").fill("12,50")
        page.get_by_label("Zustand").select_option("near_mint")

        def filled():
            expect(note).to_be_visible()
            expect(page.locator("#title")).to_have_value("Elsa Enchanted Lorcana")
            expect(page.locator("#description")).to_have_value("Aus dem Booster,\nsofort in die Hülle")
            expect(page.get_by_label("TCG", exact=True)).to_have_value("lorcana")
            expect(page.get_by_label("Preis (€)")).to_have_value("12,50")
            expect(page.get_by_label("Zustand")).to_have_value("near_mint")
            assert len(page.locator("input[name=photos]").input_value()) > 10

        away_and_back()
        filled()
        print("  ✓ Inserat: nach Zurück ist alles noch da, auch das Foto")
        page.reload()
        filled()
        print("  ✓ Inserat: nach dem Neuladen auch")

        # Anderer Einstieg (Sammlung) bekommt den Entwurf nicht
        page.goto(f"{BASE}/de/marktplatz/neu?hand=1&sammlung=1")
        page.wait_for_timeout(500)
        expect(note).to_have_count(0)
        page.goto(new)
        filled()
        page.get_by_role("button", name="Inserat veröffentlichen").click()
        expect(page).to_have_url(re.compile(r"/de/marktplatz/[0-9a-f-]{36}$"))
        page.goto(new)
        page.wait_for_timeout(500)
        expect(note).to_have_count(0)
        expect(page.locator("#title")).to_have_value("")
        print("  ✓ Nach dem Veröffentlichen ist das Formular wieder leer")

        page.locator("#title").fill("Zweiter Versuch")
        away_and_back()
        expect(page.locator("#title")).to_have_value("Zweiter Versuch")
        page.get_by_role("button", name="Neu anfangen").click()
        expect(page.locator("#title")).to_have_value("")
        page.reload()
        page.wait_for_timeout(500)
        expect(page.locator("#title")).to_have_value("")
        print("  ✓ „Neu anfangen“ leert das Formular")

        page.goto(f"{BASE}/de/beitrag/neu")
        page.locator("#caption").fill("Mein Fund vom Wochenende")
        page.evaluate("document.querySelector(\"a[href='/de/marktplatz']\").click()")
        expect(page).to_have_url(re.compile(r"/de/marktplatz$"))
        page.go_back()
        expect(page.locator("#caption")).to_have_value("Mein Fund vom Wochenende")
        page.locator("#caption").fill("")
        page.reload()
        page.wait_for_timeout(500)
        expect(page.locator("#caption")).to_have_value("")
        print("  ✓ Beitrag: Text bleibt nach Zurück, gelöscht bleibt gelöscht")
        assert not errors, errors
print("Entwürfe: alles in Ordnung")
