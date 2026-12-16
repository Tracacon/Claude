"""Kartenbearbeitung ab Binder, nur mit lokalem Mock. Siehe tests/e2e/README.md."""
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
title = "Leuchtende Karte"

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

    auth = mock_post("/auth/v1/token?grant_type=password", {"email": email, "password": password})
    [listing_id] = mock_post("/rest/v1/rpc/add_scanned_cards", {
        "p_binder": binder_id,
        "p_cards": [{"card_name": title, "condition": "near_mint", "quantity": 5}],
    }, auth["access_token"])
    assert page.request.get(f"{base}/de/marktplatz/{listing_id}/bearbeiten").ok

    def open_editor():
        expect(page.get_by_role("heading", name="Scan-Testbinder")).to_be_visible()
        page.get_by_role("button", name="Karte " + title, exact=True).click()
        page.get_by_role("dialog").get_by_role("link", name="Bearbeiten", exact=True).click()
        expect(page.get_by_role("heading", name="Karte bearbeiten")).to_be_visible(timeout=15000)

    page.goto(binder_url)
    open_editor()
    expect(page.get_by_label("Anzahl", exact=True)).to_have_value("5")
    expect(page.get_by_label("Binder", exact=True)).to_have_value(binder_id)
    expect(page.get_by_role("heading", name="Kartendaten")).to_be_visible()
    save = page.get_by_role("button", name="Änderungen speichern")
    for width in (320, 390, 1280):
        page.set_viewport_size({"width": width, "height": 844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        box = save.bounding_box()
        assert box and 0 <= box["y"] < box["y"] + box["height"] <= 844
        box = page.get_by_role("button", name="Ein Exemplar mehr").bounding_box()
        assert box and box["height"] >= 44 and box["width"] >= 44
        if len(sys.argv) > 2:
            os.makedirs(sys.argv[2], exist_ok=True)
            page.screenshot(path=os.path.join(sys.argv[2], f"karten-editor-{width}.png"), full_page=True)
    page.set_viewport_size({"width": 390, "height": 844})
    details = page.locator("summary").filter(has_text="Keine Fotos")
    details.click()
    expect(page.get_by_role("button", name="Fotos hinzufügen")).to_be_visible()
    page.get_by_role("button", name="Ein Exemplar mehr").click()
    expect(page.get_by_label("Anzahl", exact=True)).to_have_value("6")
    page.get_by_role("link", name="Abbrechen", exact=True).click()
    expect(page).to_have_url(binder_url)
    open_editor()
    expect(page.get_by_label("Anzahl", exact=True)).to_have_value("5")
    page.get_by_role("button", name="Ein Exemplar mehr").click()
    save.click()
    expect(page).to_have_url(binder_url)
    open_editor()
    expect(page.get_by_label("Anzahl", exact=True)).to_have_value("6")
    expect(page.get_by_label("Binder", exact=True)).to_have_value(binder_id)
    print("Binder → Bearbeiten → Abbrechen/Speichern → Binder: 320, 390 und 1280 px geprüft.")
