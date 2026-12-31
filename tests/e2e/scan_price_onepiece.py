"""Oberflächentest Preis-Check mit einer One-Piece-Karte (kein Preis in der App, nur der gefilterte Cardmarket-Link).

Der Testserver liefert statt der Bilderkennung die Katalogkarte aus CARD_SCAN_TEST_ONEPIECE. Siehe tests/e2e/README.md.
Aufruf: python3 tests/e2e/scan_price_onepiece.py http://127.0.0.1:3005 [screenshot-ordner]
"""

import os
import re
import sys
import tempfile

from PIL import Image
from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3005"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
step_no = 0


def step(name):
    global step_no
    step_no += 1
    print(f"  ✓ {step_no:02d} {name}")


def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        page.screenshot(path=os.path.join(SHOTS, f"{name}.png"), full_page=False)


photo = os.path.join(tempfile.mkdtemp(), "karte.jpg")
Image.new("RGB", (900, 1260), (200, 60, 60)).save(photo, "JPEG")

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=[
        "--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="de-DE", permissions=["camera"], has_touch=True)
    page = ctx.new_page()
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("onepiece@example.com")
    page.get_by_label("Nickname").fill("strohhut")
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    step("Angemeldet")

    page.goto(f"{BASE}/de/scannen?modus=preis")
    price_dialog = page.get_by_role("dialog", name="Preis-Check")
    price_dialog.get_by_role("button", name="Pause").click()
    price_dialog.locator('input[type=file][capture]').set_input_files([photo])
    expect(page.get_by_role("heading", name="Preis-Check")).to_be_visible(timeout=15000)
    main = page.get_by_role("main")
    expect(main.get_by_text("Marco", exact=True)).to_be_visible()
    expect(main.get_by_text("OP-01 · OP01-023")).to_be_visible()
    # One Piece: Normal oder Alternate Art, keine Pokémon-Varianten; Sprache aus der Erkennung
    variants = main.get_by_role("group", name="Variante")
    expect(variants.get_by_role("button")).to_have_count(2)
    expect(variants.get_by_role("button", name="Reverse Holo")).to_have_count(0)
    expect(main.get_by_label("Sprache")).to_have_value("en")
    # Der Link steht sofort da, ohne Pflichtangaben
    result = page.get_by_test_id("price-result")
    link = result.get_by_role("link", name="Bei Cardmarket ansehen")
    expect(link).to_have_attribute("href", "https://www.cardmarket.com/de/OnePiece/Products/Search?searchString=OP01-023&language=1")
    # Die Sammlung kennt nur Pokémon
    expect(page.get_by_role("button", name="In die Sammlung")).to_have_count(0)
    shot(page, "onepiece-01-angaben")
    step("One-Piece-Karte erkannt: Link sofort da, Sprache vorausgewählt")

    variants.get_by_role("button", name="Alternate Art").click()
    conditions = main.get_by_role("group", name="Zustand")
    conditions.get_by_role("button", name="Near Mint (NM)").click()
    expect(link).to_have_attribute("href", "https://www.cardmarket.com/de/OnePiece/Products/Search?searchString=OP01-023&language=1&minCondition=2")
    expect(result.get_by_text("keinen eigenen Preis", exact=False)).to_be_visible()
    expect(page.get_by_text("Preis wird geladen")).to_have_count(0)
    main.get_by_label("Sprache").select_option("ja")
    conditions.get_by_role("button", name="Excellent (EX)").click()
    expect(link).to_have_attribute("href", "https://www.cardmarket.com/de/OnePiece/Products/Search?searchString=OP01-023&language=7&minCondition=3")
    shot(page, "onepiece-02-link")
    step("Kein Preis, sondern der Cardmarket-Link mit Kartennummer, Sprache und Zustand")

    page.get_by_role("button", name="Nächste Karte").click()
    expect(page.get_by_role("dialog", name="Preis-Check")).to_be_visible()
    step("Nächste Karte: Kamera wieder an")

    browser.close()
print("Preis-Check One Piece: alles in Ordnung")
