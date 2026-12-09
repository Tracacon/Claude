"""Oberflächentest Suchauftrag im echten Browser.

Voraussetzungen wie in tests/e2e/README.md (frisch gestarteter mock_supabase.py!).
Aufruf: python3 tests/e2e/search_flow.py http://127.0.0.1:8787 [screenshot-ordner]
"""

import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787"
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
        page.screenshot(path=os.path.join(SHOTS, f"{name}.png"), full_page=True)


def register(page, email, nickname):
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill(nickname)
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))


def trade_listing(page, title):
    page.goto(f"{BASE}/de/marktplatz/neu?hand=1")
    page.get_by_label("Titel").fill(title)
    page.get_by_label("TCG").select_option("pokemon")
    page.get_by_label("Art", exact=True).select_option("sealed")
    page.get_by_text("Tausch", exact=True).click()
    page.get_by_role("button", name="Inserat veröffentlichen").click()
    expect(page.get_by_role("heading", name=title)).to_be_visible()


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    mobile = {"viewport": {"width": 390, "height": 844}, "locale": "de-DE", "has_touch": True}

    guest = browser.new_context(**mobile).new_page()
    guest.goto(f"{BASE}/de/marktplatz?q=Glurak")
    expect(guest.get_by_text("Melde dich an, um bei neuen Treffern Bescheid zu bekommen.")).to_be_visible()
    step("Ohne Anmeldung: Hinweis statt Knopf")

    ana = browser.new_context(**mobile).new_page()
    register(ana, "ana@example.com", "Ana")
    ben = browser.new_context(**mobile).new_page()
    register(ben, "ben@example.com", "Ben")
    trade_listing(ben, "Glurak Booster Box")
    step("Ana und Ben angemeldet, Ben hat schon ein Glurak-Inserat")

    ana.goto(f"{BASE}/de/marktplatz")
    expect(ana.get_by_role("button", name=re.compile("Suchauftrag speichern"))).to_have_count(0)
    ana.locator("#q").fill("Glurak")
    ana.get_by_role("button", name="Suchen", exact=True).click()
    expect(ana).to_have_url(re.compile(r"q=Glurak"))
    shot(ana, "01-marktplatz-suche")
    ana.get_by_role("button", name=re.compile("Suchauftrag speichern")).click()
    expect(ana.get_by_text("Suchauftrag für „Glurak“ ist aktiv.", exact=False)).to_be_visible()
    shot(ana, "02-suchauftrag-aktiv")
    ana.reload()
    expect(ana.get_by_text("Suchauftrag für „Glurak“ ist aktiv.", exact=False)).to_be_visible()
    step("Suche als Suchauftrag gespeichert, bleibt nach dem Neuladen aktiv")

    ana.get_by_role("link", name="Suchaufträge ansehen").click()
    expect(ana).to_have_url(re.compile(r"/de/suchauftraege$"))
    expect(ana.get_by_text("„Glurak“")).to_be_visible()
    expect(ana.get_by_text("Gerade 1 passendes Inserat")).to_be_visible()
    shot(ana, "03-meine-suchauftraege")
    step("Seite „Meine Suchaufträge“ zeigt den Auftrag mit aktuellem Treffer")

    ana.goto(f"{BASE}/de/aktivitaet")
    expect(ana.get_by_text(re.compile("Neu zu deinem Suchauftrag"))).to_have_count(0)
    trade_listing(ben, "Glurak ex Tin")
    trade_listing(ben, "Pikachu Tin")
    ana.goto(f"{BASE}/de/aktivitaet")
    expect(ana.get_by_text(re.compile("Neu zu deinem Suchauftrag „Glurak“: „Glurak ex Tin“ von Ben"))).to_be_visible()
    expect(ana.get_by_text(re.compile("Pikachu"))).to_have_count(0)
    shot(ana, "04-aktivitaet")
    ana.get_by_text(re.compile("Neu zu deinem Suchauftrag")).click()
    expect(ana.get_by_role("heading", name="Glurak ex Tin")).to_be_visible()
    step("Neues passendes Inserat erscheint unter Aktivität und führt zum Inserat")

    ana.goto(f"{BASE}/de/suchauftraege")
    ana.get_by_role("button", name="Suchauftrag „Glurak“ löschen").click()
    expect(ana.get_by_text("Noch keine Suchaufträge")).to_be_visible()
    step("Suchauftrag gelöscht")

    browser.close()
    print("Suchauftrag: alles in Ordnung")
