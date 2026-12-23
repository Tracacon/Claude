"""Binder-Navigation, nur mit lokalem Mock. Siehe tests/e2e/README.md."""
import json
import os
import secrets
import re
import sys
import urllib.request
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
mock = os.environ.get("MOCK_URL", "http://127.0.0.1:54321")
for url in (base, mock):
    if urlparse(url).hostname not in ("127.0.0.1", "localhost"):
        raise ValueError("Dieser Test braucht zwei lokale Server.")

binder_id = "00000000-0000-4000-8000-00000000b001"
binder_url = f"{base}/de/u/KarteTest/binder/{binder_id}"
email = "scan@example.com"
password = secrets.token_urlsafe(24)

def mock_post(path, payload, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(mock + path, json.dumps(payload).encode(), headers, method="POST")
    with urllib.request.urlopen(req) as response:
        return json.load(response)

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH", "/usr/bin/google-chrome"), args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--renderer-process-limit=1"])
    page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
    page.goto(base + "/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill("KarteTest")
    page.get_by_label("Passwort", exact=True).fill(password)
    page.get_by_label("Passwort wiederholen").fill(password)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))

    page.goto(binder_url)
    expect(page.get_by_text("Dieser Binder ist leer.", exact=False)).to_be_visible(timeout=15000)
    page.get_by_role("button", name="Karten hinzufügen", exact=False).click()
    expect(page.get_by_role("dialog")).to_be_visible()
    page.get_by_role("dialog").get_by_role("button", name="Schließen", exact=True).last.click()
    expect(page.get_by_role("dialog")).to_have_count(0)

    auth = mock_post("/auth/v1/token?grant_type=password", {"email": email, "password": password})
    mock_post("/rest/v1/rpc/add_scanned_cards", {
        "p_binder": binder_id,
        "p_cards": [
            {"card_name": "Erste Karte", "condition": "near_mint", "quantity": 5, "pocket": 0},
            {"card_name": "Spätere Karte", "condition": "near_mint", "quantity": 1, "pocket": 21},
        ],
    }, auth["access_token"])

    for width in (320, 390, 1280):
        page.set_viewport_size({"width": width, "height": 844})
        page.goto(binder_url + "?seite=1")
        expect(page.get_by_role("heading", name="Scan-Testbinder")).to_be_visible()
        expect(page.get_by_text("6 Karten · 2 belegte Fächer", exact=False)).to_be_visible()
        pager = page.get_by_role("navigation", name="Binderseiten")
        previous = pager.get_by_role("button", name="Vorherige Binderseite")
        following = pager.get_by_role("button", name="Nächste Binderseite")
        picker = pager.get_by_role("combobox", name="Zu einer Binderseite springen")
        expect(picker).to_have_value("0")
        expect(previous).to_be_disabled()
        following.click()
        expect(picker).to_have_value("2" if width >= 768 else "1")
        picker.select_option("2")
        expect(picker).to_have_value("2")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        box = previous.bounding_box()
        assert box and box["height"] >= 44 and box["width"] >= 44
        expect(page.get_by_text("Karten umsortieren", exact=True)).to_have_count(0)
        if len(sys.argv) > 2:
            os.makedirs(sys.argv[2], exist_ok=True)
            page.screenshot(path=os.path.join(sys.argv[2], f"binder-{width}.png"))

    # Drag directly, without activating a sorting mode.
    page.goto(binder_url + "?seite=1")
    card = page.get_by_role("button", name=re.compile("Erste Karte"))
    target = page.get_by_role("button", name="Leeres Fach 2: Karte hier einsortieren")
    card.scroll_into_view_if_needed()
    a, b = card.bounding_box(), target.bounding_box()
    assert a and b
    page.mouse.move(a["x"]+a["width"]/2, a["y"]+a["height"]/2)
    page.mouse.down()
    page.mouse.move(b["x"]+b["width"]/2, b["y"]+b["height"]/2, steps=12)
    page.mouse.up()
    expect(page.get_by_role("button", name="Leeres Fach 1: Karte hier einsortieren")).to_be_visible(timeout=15000)
    page.wait_for_timeout(500)
    rows=mock_post("/rest/v1/rpc/profile_collection", {"p_nickname":"KarteTest"}, auth["access_token"])
    assert next(row for row in rows if row["title"]=="Erste Karte")["pocket"] == 1

    page.goto(base + "/de/profil?tab=sammlung")
    expect(page.get_by_role("heading", name="Sammlung")).to_be_visible()
    page.locator("summary").filter(has_text="Filter").click()
    page.get_by_role("group", name="Binder", exact=True).get_by_role("link", name="Scan-Testbinder", exact=False).click()
    expect(page.get_by_role("link", name="Filter löschen und alle Binder ansehen")).to_be_visible()
    page.get_by_role("link", name="Binder öffnen", exact=True).click()
    expect(page).to_have_url(binder_url)
    expect(page.get_by_role("heading", name="Scan-Testbinder")).to_be_visible()
    print("Binder: Leerzustand, Seitenwahl und Sammlungspfad bei 320, 390 und 1280 px geprüft.")
