"""Rollen, Menü, schmaler Desktop und markierte Profilreiter gegen den lokalen Mock prüfen."""
import os
import secrets
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

base = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3005"
assert urlsplit(base).hostname in ("localhost", "127.0.0.1"), "Nur gegen einen lokalen Testserver."
shots = Path(sys.argv[2]) if len(sys.argv) > 2 else None
password = secrets.token_urlsafe(24)

def register(page, email, name):
    page.goto(f"{base}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill(name)
    page.get_by_label("Passwort", exact=True).fill(password)
    page.get_by_label("Passwort wiederholen").fill(password)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))

def no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), page.url

def capture(page, name):
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(shots / (name + ".png")))

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH", "/usr/bin/google-chrome"), args=["--no-sandbox"])
    a = browser.new_page(viewport={"width": 390, "height": 700})
    register(a, "navigation-admin@example.invalid", "NavigationAdmin")
    mobile = a.get_by_role("button", name="Profilmenü", exact=True)
    mobile.click()
    panel = a.get_by_role("region", name="Profilmenü")
    expect(panel).to_be_visible()
    expect(panel.get_by_role("button", name="Admin-Bereich öffnen")).to_be_visible()
    capture(a, "profilmenue-mobil")
    a.keyboard.press("Escape")
    expect(panel).to_have_count(0)
    expect(mobile).to_be_focused()
    mobile.click()
    panel.get_by_role("link", name="Team", exact=True).click()
    expect(a).to_have_url(re.compile(r"/de/team$"))
    expect(a.get_by_role("heading", name="Am Messetag")).to_be_visible()
    expect(a.get_by_role("heading", name="Testen und proben")).to_be_visible()
    expect(a.get_by_role("link", name=re.compile("Händler-Challenge"))).to_be_visible()
    no_overflow(a)
    capture(a, "team-mobil")
    a.set_viewport_size({"width": 768, "height": 490})
    a.goto(f"{base}/de/profil")
    desktop = a.get_by_role("button", name=re.compile("NavigationAdmin"))
    desktop.click()
    expect(panel).to_be_visible()
    assert panel.evaluate("(e) => e.scrollHeight > e.clientHeight")
    panel.get_by_role("link", name="Einstellungen").scroll_into_view_if_needed()
    a.get_by_role("heading", name="NavigationAdmin", exact=True).click()
    expect(panel).to_have_count(0)
    no_overflow(a)

    a.set_viewport_size({"width": 1250, "height": 920})
    a.goto(f"{base}/de/team")
    capture(a, "team-desktop")
    a.goto(f"{base}/de/marktplatz")
    no_overflow(a)
    expect(a.get_by_role("heading", name="Marktplatz")).to_be_visible()
    create = a.get_by_role("button", name="Erstellen", exact=True)
    create.click()
    dialog = a.get_by_role("dialog", name="Erstellen")
    expect(dialog).to_be_visible()
    expect(dialog.get_by_role("button", name="Schließen")).to_be_focused()
    capture(a, "erstellen-desktop")
    a.keyboard.press("Escape")
    expect(dialog).to_be_hidden()
    expect(create).to_be_focused()

    b = browser.new_page(viewport={"width": 320, "height": 640})
    register(b, "navigation-member@example.invalid", "NavigationMember")
    no_overflow(b)
    b.get_by_role("button", name="Profilmenü", exact=True).click()
    member = b.get_by_role("region", name="Profilmenü")
    expect(member.get_by_role("button", name="Admin-Bereich öffnen")).to_have_count(0)
    member.get_by_role("link", name="Einstellungen").click()
    expect(b.get_by_role("heading", name="Einstellungen")).to_be_visible()
    no_overflow(b)
    b.get_by_role("link", name=re.compile("Privatsphäre")).click()
    expect(b.get_by_role("link", name="Zurück zu den Einstellungen")).to_be_visible()
    b.goto(f"{base}/de/admin")
    expect(b).to_have_url(re.compile(r"/de$"))
    print("Navigation auf 320 / 390 / 768 / 1250 px, Menü-Schließen und Rollentrennung geprüft.")
    browser.close()
