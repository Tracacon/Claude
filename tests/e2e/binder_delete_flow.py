"""Binder löschen auf Computer, Android und iPhone (Chromium-Profile). Nur mit lokalem Mock, siehe tests/e2e/README.md.
Aufruf: python3 tests/e2e/binder_delete_flow.py http://127.0.0.1:3005 pc|android|iphone  (Mock vorher neu starten)"""
import os
import re
import secrets
import sys

from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
which = sys.argv[2] if len(sys.argv) > 2 else "pc"
binder_id = "00000000-0000-4000-8000-00000000b001"
password = secrets.token_urlsafe(24)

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

    page.goto(f"{base}/de/binder/{binder_id}/bearbeiten")
    delete = page.get_by_role("button", name="Binder löschen")
    expect(delete).to_be_visible(timeout=15000)
    delete.click()
    expect(page.get_by_role("note")).to_contain_text("nicht öffentlich")  # Mock-Binder ist privat
    # Bestätigung muss sichtbar und nicht von der festen Vorschau oder Leiste verdeckt sein
    yes = page.get_by_role("button", name="Ja, löschen")
    expect(yes).to_be_visible()
    page.wait_for_timeout(800)
    box = yes.bounding_box()
    top = page.evaluate("([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent", [box["x"] + 10, box["y"] + 10])
    assert top and "Ja, löschen" in top, f"Knopf verdeckt: {top}"
    yes.click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    page.goto(f"{base}/de/binder/{binder_id}/bearbeiten")
    expect(page.get_by_text("404").first).to_be_visible()
    browser.close()
print("OK", which)
