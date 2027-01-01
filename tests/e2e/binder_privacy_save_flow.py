"""Binder-Einstellung: Fertig wartet auf die bestätigte Privatsphäre, (nur lokaler Mock)."""
import os, re, secrets, sys
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
assert urlparse(base).hostname in ("127.0.0.1", "localhost")
password = "Aa1!" + secrets.token_urlsafe(24)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH", "/usr/bin/google-chrome"), args=["--no-sandbox", "--disable-dev-shm-usage"])
    page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
    page.goto(base + "/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("binderprivacy@example.com")
    page.get_by_label("Nickname").fill("BinderPrivacyTest")
    page.get_by_label("Passwort", exact=True).fill(password)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"), timeout=30000)
    page.goto(base + "/de/binder/neu")
    page.get_by_label("Name", exact=True).fill("Sichtbarkeitstest")
    expect(page.get_by_text("Automatisch gespeichert", exact=False)).to_be_visible(timeout=30000)
    page.get_by_role("button", name=re.compile("Wer sieht ihn")).click()
    page.get_by_role("button", name=re.compile("Nur ich")).click()
    page.get_by_role("button", name="Fertig").click()
    expect(page).to_have_url(re.compile(r"/u/BinderPrivacyTest/binder/[0-9a-f-]{36}$"), timeout=30000)
    edit_url = base + "/de/binder/" + page.url.split("/")[-1] + "/bearbeiten"
    page.goto(edit_url)
    expect(page.get_by_role("button", name=re.compile("Wer sieht ihn.*Nur ich"))).to_be_visible()
    print("Binder: sofortiges Fertig speichert die Privatsphäre dauerhaft.")
    browser.close()
