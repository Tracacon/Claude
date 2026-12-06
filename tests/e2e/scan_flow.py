"""Oberflächentest KI-Kartenscanner im echten Browser.

Ohne Bilderkennung von Cloudflare liest der Testserver die Karte aus CARD_SCAN_TEST_READING,
die Kartendatenbank ersetzt ein kleiner Testserver (TCGDEX_API_URL). Siehe tests/e2e/README.md.
Aufruf: python3 tests/e2e/scan_flow.py http://127.0.0.1:3005 [screenshot-ordner]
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
Image.new("RGB", (900, 1260), (200, 160, 60)).save(photo, "JPEG")

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    page = browser.new_context(viewport={"width": 390, "height": 844}, locale="de-DE").new_page()
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("scan@example.com")
    page.get_by_label("Nickname").fill("scanfan")
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    step("Angemeldet")

    page.goto(f"{BASE}/de/marktplatz/neu?scan=1")
    page.get_by_label("TCG", exact=True).select_option("pokemon")
    scan_btn = page.get_by_role("button", name=re.compile("^Karte scannen"))
    expect(scan_btn).to_be_visible()
    assert page.locator('input[type=file][aria-label="Karte scannen"]').get_attribute("capture") == "environment"
    shot(page, "scan-01-formular")
    step("Scan-Knopf im Formular (Rückkamera)")

    page.locator('input[type=file][aria-label="Karte scannen"]').set_input_files([photo])
    sheet = page.get_by_role("dialog", name="Karte scannen")
    expect(sheet.get_by_text("Zobiris", exact=True)).to_be_visible()
    expect(sheet.get_by_text("Delta-Herrschaft · 060/103")).to_be_visible()
    link = sheet.get_by_role("link", name=re.compile("Zur Karte bei Cardmarket"))
    expect(link).to_have_attribute("href", "https://www.cardmarket.com/de/Pokemon/Products?idProduct=901234")
    expect(sheet.get_by_text("0,18 €")).to_be_visible()
    expect(page.get_by_text("Heute noch 29 Scans frei")).to_be_visible()
    shot(page, "scan-02-ergebnis")
    step("Karte erkannt, Name auf Deutsch, Cardmarket-Link")

    sheet.get_by_role("button", name="Reverse Holo").click()
    expect(sheet.get_by_text("0,45 €")).to_be_visible()
    step("Preise im Scanner, bei Reverse Holo die eigenen Preise")
    sheet.get_by_role("button", name="Übernehmen").click()
    expect(page.locator("#card_code")).to_have_value("DLR")
    expect(page.locator("#card_no")).to_have_value("060/103")
    expect(page.locator("select[name=card_language]")).to_have_value("de")
    expect(page.locator("select[name=variant]")).to_have_value("reverse_holo")
    shot(page, "scan-03-uebernommen")
    step("Kürzel, Nummer, Sprache und Variante übernommen")

    page.get_by_text("Sammlung", exact=True).click()
    page.locator("#listing-photo-gallery").set_input_files([photo])
    page.get_by_role("dialog", name="Vorderseite zuschneiden").get_by_role("button", name="Übernehmen").click()
    expect(page.get_by_text("Wird hochgeladen")).to_have_count(0, timeout=15000)
    page.locator("#listing-photo-gallery").set_input_files([photo])
    page.get_by_role("dialog", name="Rückseite zuschneiden").get_by_role("button", name="Übernehmen").click()
    expect(page.get_by_text("Wird hochgeladen")).to_have_count(0, timeout=15000)
    page.get_by_label("Titel").fill("Zobiris Delta-Herrschaft")
    page.get_by_role("button", name="In die Sammlung").click()
    expect(page).to_have_url(re.compile(r"/de/marktplatz/[0-9a-f-]{36}$"))
    box = page.get_by_role("region", name=re.compile("Preise bei Cardmarket"))
    expect(box).to_be_visible()
    expect(box.get_by_text("Reverse Holo")).to_be_visible()
    expect(box.get_by_text("0,45 €")).to_be_visible()
    expect(box.get_by_text("ab 0,10 €")).to_be_visible()
    expect(box.get_by_text("10 % unter 30 Tagen")).to_be_visible()
    expect(box.get_by_role("link", name=re.compile("Zur Karte bei Cardmarket"))).to_have_attribute(
        "href", "https://www.cardmarket.com/de/Pokemon/Products?idProduct=901234")
    box.scroll_into_view_if_needed()
    shot(page, "scan-04-preise-inserat")
    step("Inseratseite zeigt Cardmarket-Preise mit direktem Link")

    browser.close()
print("Kartenscanner: alles in Ordnung")
