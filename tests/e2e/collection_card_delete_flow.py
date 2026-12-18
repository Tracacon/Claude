"""Sammlungskarte löschen ohne Frage nach dem Grund (Computer, Android, iPhone als Chromium-Profile). Nur lokaler Mock.
Aufruf: python3 tests/e2e/collection_card_delete_flow.py http://127.0.0.1:3005 pc|android|iphone  (Mock vorher neu starten)"""
import json
import os
import re
import secrets
import sys
import urllib.request

from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
which = sys.argv[2] if len(sys.argv) > 2 else "pc"
mock = os.environ.get("MOCK_URL", "http://127.0.0.1:54321")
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
    auth = mock_post("/auth/v1/token?grant_type=password", {"email": "scan@example.com", "password": password})
    mock_post("/rest/v1/rpc/add_scanned_cards", {"p_binder": binder_id, "p_cards": [{"card_name": "Testkarte", "condition": "near_mint", "quantity": 1, "pocket": 0}]}, auth["access_token"])
    cards = mock_post("/rest/v1/rpc/profile_collection", {"p_nickname": "KarteTest"}, auth["access_token"])
    card_id = cards[0]["id"]

    page.goto(f"{base}/de/marktplatz/{card_id}")
    page.get_by_role("button", name="Löschen", exact=True).click()
    expect(page.get_by_text("Karte wirklich aus deiner Sammlung löschen?")).to_be_visible()
    expect(page.get_by_text("Grund")).to_have_count(0)  # keine Frage nach verkauft/getauscht
    page.get_by_role("button", name="Ja, endgültig löschen").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    page.goto(f"{base}/de/marktplatz/{card_id}")
    expect(page.get_by_text("404").first).to_be_visible()
    browser.close()
print("OK", which)
