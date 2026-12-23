"""Direkte Herzen/Profilzugriffe in Marktplatzkarten, ausschließlich lokaler Mock.

Aufruf: python3 tests/e2e/marketplace_likes_flow.py http://127.0.0.1:3005
"""
import os
import re
import secrets
import sys
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1]
assert urlparse(BASE).hostname in ("localhost", "127.0.0.1"), "Nur gegen lokalen Mock testen!"
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
PASSWORD = secrets.token_urlsafe(24)
TITLE = "Glurak Testangebot"
NICKNAME = "MarktSammlerin"


def register(page, email, nickname):
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill(nickname)
    page.get_by_label("Passwort", exact=True).fill(PASSWORD)
    page.get_by_label("Passwort wiederholen").fill(PASSWORD)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))


def tile(page):
    return page.locator("article").filter(has_text=TITLE)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    mobile = {"viewport": {"width": 390, "height": 844}, "locale": "de-DE", "has_touch": True}
    seller = browser.new_context(**mobile).new_page()
    register(seller, "markt-sammlerin@example.invalid", NICKNAME)
    seller.goto(f"{BASE}/de/marktplatz/neu?hand=1")
    seller.get_by_label("Titel", exact=True).fill(TITLE)
    seller.get_by_label("TCG", exact=True).select_option("pokemon")
    seller.get_by_label("Art", exact=True).select_option("sealed")
    seller.get_by_label("Preis (€)").fill("25")
    seller.get_by_role("button", name="Inserat veröffentlichen").click()
    expect(seller).to_have_url(re.compile(r"/de/marktplatz/[0-9a-f-]{36}$"))
    detail_url = seller.url
    buyer = browser.new_context(**mobile).new_page()
    register(buyer, "markt-kunde@example.invalid", "MarktKunde")
    guest = browser.new_context(**mobile).new_page()

    for page in (seller, buyer, guest):
        page.goto(f"{BASE}/de/marktplatz")
        expect(tile(page).get_by_text(f"@{NICKNAME}")).to_be_visible()
        assert tile(page).locator("a a, a button").count() == 0
    expect(tile(seller).get_by_label("0 Herzen")).to_be_visible()
    expect(tile(seller).get_by_role("button", name=re.compile("Gefällt mir"))).to_have_count(0)

    heart = tile(buyer).get_by_role("button", name="Gefällt mir · 0 Herzen")
    expect(heart).to_be_visible()
    expect(heart).to_have_attribute("aria-pressed", "false")
    heart.click()
    liked = tile(buyer).get_by_role("button", name="Gefällt mir nicht mehr · 1 Herz")
    expect(liked).to_have_attribute("aria-pressed", "true")
    expect(liked).to_be_enabled()
    expect(buyer).to_have_url(f"{BASE}/de/marktplatz")
    buyer.reload()
    expect(liked).to_be_visible()
    seller.reload()
    expect(tile(seller).get_by_label("1 Herz")).to_be_visible()
    guest.reload()
    expect(tile(guest).get_by_role("button", name="Gefällt mir · 1 Herz")).to_be_visible()

    # Erst Profil oder Inserat öffnen, wenn wirklich der zugehörige Link gewählt wird.
    tile(buyer).get_by_role("link", name=f"Profil von {NICKNAME} öffnen").click()
    expect(buyer).to_have_url(f"{BASE}/de/u/{NICKNAME}")
    buyer.goto(f"{BASE}/de/marktplatz")
    tile(buyer).get_by_role("link", name=re.compile(TITLE)).click()
    expect(buyer).to_have_url(detail_url)
    expect(buyer.get_by_role("button", name="Gefällt mir nicht mehr")).to_be_visible()

    buyer.goto(f"{BASE}/de/marktplatz")
    liked.click()
    expect(heart).to_be_enabled()
    expect(heart).to_have_attribute("aria-pressed", "false")
    buyer.reload()
    expect(heart).to_be_visible()
    seller.reload()
    expect(tile(seller).get_by_label("0 Herzen")).to_be_visible()

    # Dieselbe Kachel und Bedienfläche in kleinen und großen Layouts.
    for width in (320, 390, 1280):
        buyer.set_viewport_size({"width": width, "height": 844})
        expect(tile(buyer).get_by_text(f"@{NICKNAME}")).to_be_visible()
        assert buyer.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        size = heart.bounding_box()
        assert size and size["width"] >= 44 and size["height"] >= 44
        assert tile(buyer).evaluate("e => e.scrollWidth <= e.clientWidth")

    guest.reload()
    tile(guest).get_by_role("button", name="Gefällt mir · 0 Herzen").click()
    expect(guest).to_have_url(re.compile(r"/de/anmelden\?weiter=karte-[a-f0-9-]+$"))
    browser.close()
    print("Marktplatz-Herzen: Autor, 0/1, Like/Unlike, Reload, eigene Karte, Gast, Profil/Detail und 320/390/1280 px OK.")
