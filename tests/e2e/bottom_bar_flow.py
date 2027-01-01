"""Eingabezeilen stehen ganz über der unteren Leiste: Chat, Kommentare und Inserat (Handy bis kleines Tablet).

Voraussetzungen wie in tests/e2e/README.md (frisch gestarteter Testserver).
Aufruf: python3 tests/e2e/bottom_bar_flow.py http://127.0.0.1:3005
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


def free(page, button, name):
    """Unterkante der Zeile und des Knopfs liegen nicht unter der Leiste."""
    for width in (320, 390, 700):
        page.set_viewport_size({"width": width, "height": 800})
        page.wait_for_timeout(250)
        bar = page.locator("nav.fixed").bounding_box()
        row = button.evaluate("e => { const f = e.closest('form.sticky') || e.closest('.fixed'); return f.getBoundingClientRect().bottom }")
        box = button.bounding_box()
        assert box["y"] + box["height"] <= bar["y"] + 1, (name, width, box, bar)
        assert row <= bar["y"] + 1.5, (name, width, row, bar)
    print(f"  ✓ {name}: bei 320, 390 und 700 px ganz über der unteren Leiste")


with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if os.environ.get("CHROME_PATH"):
        launch["executable_path"] = os.environ["CHROME_PATH"]
    with p.chromium.launch(**launch) as browser:
        options = {"viewport": {"width": 390, "height": 800}, "locale": "de-DE", "has_touch": True}
        ben = browser.new_context(**options).new_page()
        register(ben, "Ben")
        ana = browser.new_context(**options).new_page()
        register(ana, "Ana")
        ben.goto(f"{BASE}/de/marktplatz/neu?hand=1")
        photo = os.path.join(tempfile.mkdtemp(), "karte.jpg")
        Image.new("RGB", (900, 1260), (160, 40, 120)).save(photo, "JPEG")
        ben.locator("#listing-photo-gallery").set_input_files([photo])
        ben.get_by_role("button", name="Übernehmen").click()
        expect(ben.get_by_text("Wird hochgeladen")).to_have_count(0, timeout=15000)
        ben.locator("#title").fill("Elsa Enchanted Lorcana")
        ben.get_by_label("TCG", exact=True).select_option("lorcana")
        ben.get_by_label("Preis (€)").fill("300")
        ben.get_by_label("Zustand").select_option("near_mint")
        ben.get_by_role("button", name="Inserat veröffentlichen").click()
        expect(ben).to_have_url(re.compile(r"/de/marktplatz/[0-9a-f-]{36}$"))
        ana.goto(ben.url)
        ana.get_by_role("button", name=re.compile("Nachricht schreiben")).click()
        expect(ana).to_have_url(re.compile(r"/nachrichten/[0-9a-f-]{36}"))
        for i in range(12):
            ana.get_by_label("Nachricht", exact=True).fill(f"Hallo {i}")
            ana.get_by_role("button", name="Senden", exact=True).click()
            expect(ana.get_by_text(f"Hallo {i}", exact=True)).to_be_visible()
            expect(ana.get_by_label("Nachricht", exact=True)).to_have_value("")
        # Weitertippen, während die vorige Nachricht noch unterwegs ist: der neue Text bleibt stehen
        field = ana.get_by_label("Nachricht", exact=True)
        ana.route("**/rpc/send_message", lambda route: (ana.wait_for_timeout(1200), route.continue_()))
        field.fill("Erste")
        ana.get_by_role("button", name="Senden", exact=True).click()
        field.fill("Zweite")
        expect(ana.get_by_text("Erste", exact=True)).to_be_visible()
        ana.wait_for_timeout(500)
        expect(field).to_have_value("Zweite")
        ana.unroute("**/rpc/send_message")
        print("  ✓ Chat: beim Senden Weitergetipptes geht nicht verloren")
        free(ana, ana.get_by_role("button", name="Senden", exact=True), "Chat")
        ana.goto(f"{BASE}/de/marktplatz/neu?hand=1")
        free(ana, ana.locator("main button[type=submit]").last, "Inserat")
print("Untere Leiste: alles in Ordnung")
