"""Einstieg für Händler: Startseite, Menü, Anmelden, Fußzeile und Händlerseite mit allen Messen und Tischen."""
import os
import re
import secrets
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1]
OUT = sys.argv[2]
os.makedirs(OUT, exist_ok=True)


MOBILE = {"viewport": {"width": 390, "height": 844}, "locale": "de-DE", "is_mobile": True, "has_touch": True, "device_scale_factor": 2}
PASSWORD = secrets.token_urlsafe(24)


def register(page, email, nickname):
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill(nickname)
    page.get_by_label("Passwort", exact=True).fill(PASSWORD)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))


def no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.url


def dealer_page(p):
    """Messen und Tische stehen vor allem, was man ausfüllen oder lesen muss."""
    expect(p).to_have_url(re.compile(r"/haendler(\?weitere=1)?$"))
    box = p.get_by_test_id("dealer-events")
    expect(box).to_be_visible()
    assert box.locator("li").count() >= 1
    no_overflow(p)


with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    g = b.new_context(**MOBILE).new_page()
    g.goto(f"{BASE}/de/termine")
    expect(g.get_by_text("Messe Kornwestheim")).to_be_visible()
    g.goto(f"{BASE}/de")
    expect(g.get_by_test_id("dealer-entry")).to_be_visible()
    no_overflow(g)
    g.screenshot(path=f"{OUT}/1-start-gast.png")
    g.get_by_test_id("dealer-entry").click()
    dealer_page(g)
    g.screenshot(path=f"{OUT}/2-haendler-gast.png", full_page=True)
    events = g.get_by_test_id("dealer-events").bounding_box()["y"]
    assert g.get_by_test_id("dealer-account-entry").bounding_box()["y"] < events
    assert g.get_by_test_id("dealer-account-entry").get_by_role("link").first.get_attribute("href").endswith("?registrieren=1")
    g.get_by_test_id("dealer-events").get_by_role("link").first.click()
    expect(g).to_have_url(re.compile(r"/de/termine/[0-9a-f-]+#haendler$"))
    for path in ("anmelden", "registrieren"):
        g.goto(f"{BASE}/de/{path}")
        no_overflow(g)
        link = g.get_by_role("link", name="Zum Händlerbereich")
        assert link.bounding_box()["y"] < g.get_by_label("E-Mail-Adresse").bounding_box()["y"]
        g.screenshot(path=f"{OUT}/3-{path}.png")
        link.click()
        dealer_page(g)
    print("  ✓ Ohne Konto: Startseite, Anmelden und Registrieren führen zu Messen und Tischen")

    a = b.new_context(**MOBILE).new_page()
    register(a, "haendler@example.invalid", "hooked")
    a.goto(f"{BASE}/de")
    a.get_by_test_id("dealer-entry").scroll_into_view_if_needed()
    a.screenshot(path=f"{OUT}/4-start-konto.png")
    a.get_by_test_id("dealer-entry").click()
    dealer_page(a)
    expect(a.get_by_role("link", name=re.compile("Mein Händlerprofil"))).to_have_attribute("href", "/de/profil")
    a.screenshot(path=f"{OUT}/5-haendler-konto.png", full_page=True)
    a.goto(f"{BASE}/de/profil")
    a.get_by_role("button", name="Profilmenü").last.click()
    menu = a.get_by_role("region", name="Profilmenü")
    expect(menu.get_by_role("link").nth(1)).to_have_text("Für Händler")
    a.screenshot(path=f"{OUT}/6-menue.png")
    menu.get_by_role("link", name="Für Händler").click()
    dealer_page(a)
    print("  ✓ Mit Konto: „Für Händler“ steht oben im Menü und auf der Startseite")

    for page in (g, a):
        for width in (320, 768, 1024, 1280):
            page.set_viewport_size({"width": width, "height": 800})
            for path in ("/de", "/en", "/de/haendler?weitere=1", "/en/haendler?weitere=1"):
                page.goto(f"{BASE}{path}")
                # Erst messen, wenn der Inhalt da ist, nicht schon beim Ladekreis
                expect(page.get_by_test_id("dealer-events" if "haendler" in path else "dealer-entry")).to_be_visible()
                no_overflow(page)
                # Der Kopf darf nicht umbrechen, sonst wächst er deutlich über eine Zeile
                assert page.locator("header").first.bounding_box()["height"] < 90, (width, path)
    g.goto(f"{BASE}/de")
    expect(g.get_by_test_id("dealer-entry")).to_be_visible()
    g.screenshot(path=f"{OUT}/7-start-computer.png")
    print("  ✓ Nichts ragt heraus (320 bis 1280 px, deutsch und englisch)")
    b.close()
