"""Binder löschen auf Computer, Android und iPhone (Chromium-Profile). Nur mit lokalem Mock, siehe tests/e2e/README.md.
Aufruf: python3 tests/e2e/binder_delete_flow.py http://127.0.0.1:3005 pc|android|iphone  (Mock vorher neu starten)"""
import os
import re
import json
import secrets
import sys
import urllib.request

from playwright.sync_api import expect, sync_playwright

mock = os.environ.get("MOCK_URL", "http://127.0.0.1:54321")
base = sys.argv[1]
which = sys.argv[2] if len(sys.argv) > 2 else "pc"
with_card = len(sys.argv) > 3 and sys.argv[3] == "mitkarte"  # privater Binder mit Karte: nur samt Karten löschbar
binder_id = "00000000-0000-4000-8000-00000000b001"
password = secrets.token_urlsafe(24)

def mock_post(path, payload, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(mock + path, json.dumps(payload).encode(), headers, method="POST")
    with urllib.request.urlopen(req) as response:
        return json.load(response)


with sync_playwright() as pw:
    devices = {"pc": {"viewport": {"width": 1280, "height": 800}}, "android": pw.devices["Pixel 7"], "iphone": pw.devices["iPhone 13"]}
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH", "/usr/bin/google-chrome"), args=["--no-sandbox", "--disable-dev-shm-usage"])
    page = browser.new_context(**devices[which]).new_page()
    page.goto(base + "/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("scan@example.com")
    page.get_by_label("Nickname").fill("KarteTest")
    page.get_by_label("Passwort", exact=True).fill(password)
    page.get_by_label("Passwort wiederholen").fill(password)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))

    if with_card:
        auth = mock_post("/auth/v1/token?grant_type=password", {"email": "scan@example.com", "password": password})
        mock_post("/rest/v1/rpc/add_scanned_cards", {"p_binder": binder_id, "p_cards": [{"card_name": "Testkarte", "condition": "near_mint", "quantity": 1, "pocket": 0}]}, auth["access_token"])
    page.goto(f"{base}/de/binder/{binder_id}/bearbeiten")
    expect(page.get_by_role("button", name="Binder löschen")).to_have_count(0)
    page.goto(f"{base}/de/u/KarteTest/binder/{binder_id}")
    page.locator("summary[aria-label='Weitere Binder-Optionen']").click()
    delete = page.get_by_role("button", name="Binder löschen")
    expect(delete).to_be_visible(timeout=15000)
    delete.click()
    if with_card:
        expect(page.get_by_role("note")).to_contain_text("nicht öffentlich")  # Mock-Binder ist privat
        expect(page.get_by_role("button", name="Karten behalten")).to_have_count(0)
        page.get_by_role("button", name="Binder mit allen Karten löschen").click()
    # Bestätigung muss sichtbar und nicht von der festen Vorschau oder Leiste verdeckt sein
    yes = page.get_by_role("button", name="Ja, alles löschen" if with_card else "Ja, löschen")
    expect(yes).to_be_visible()
    page.wait_for_timeout(800)
    box = yes.bounding_box()
    top = page.evaluate("([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent", [box["x"] + 10, box["y"] + 10])
    assert top and "Ja, " in top, f"Knopf verdeckt: {top}"
    yes.click()
    if with_card:
        expect(page).to_have_url(re.compile(r"/de/profil\?tab=sammlung$"))
        assert mock_post("/rest/v1/rpc/profile_collection", {"p_nickname": "KarteTest"}, auth["access_token"]) == []
        browser.close()
        print("OK mit Karte", which)
        sys.exit(0)
    expect(page).to_have_url(re.compile(r"/de/profil\?tab=sammlung$"))
    page.goto(f"{base}/de/binder/{binder_id}/bearbeiten")
    expect(page.get_by_text("404").first).to_be_visible()
    browser.close()
print("OK", which)
