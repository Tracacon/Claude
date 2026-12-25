"""Tageskasse nur mit Freigabe: Teammitglied fragt an, Admin gibt über die Benachrichtigung frei, Einmal-Passwort. Dazu der Menüpunkt Hallenzähler. Start mit kasse_mock.py."""
import os
import re
import sys
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
shots = sys.argv[2] if len(sys.argv) > 2 else None


def register(page, email, nickname):
    page.goto(base + "/de/registrieren")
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


def shot(page, name):
    if shots:
        page.wait_for_timeout(300)
        page.screenshot(path=f"{shots}/{name}.png", full_page=True)


with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        phone = dict(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
        admin, anna = browser.new_page(**phone), browser.new_page(**phone)
        for page in (admin, anna):
            page.set_default_timeout(12000)
        register(admin, "chef@example.invalid", "Chef")
        register(anna, "anna@example.invalid", "Anna")
        admin.goto(base + "/de/admin")
        row = admin.locator("li", has_text="anna@example.invalid")
        row.get_by_label("Rolle").select_option("team")
        row.get_by_role("button", name="Ändern").click()
        expect(row.get_by_text("Rolle geändert.")).to_be_visible()

        admin.goto(base + "/de/termine", wait_until="domcontentloaded")
        # Teamübersicht: Tageskasse und Hallenzähler als eigene Menüpunkte
        anna.goto(base + "/de/team", wait_until="domcontentloaded")
        expect(anna.get_by_role("link", name=re.compile("^Tageskasse"))).to_be_visible()
        anna.get_by_role("link", name=re.compile("^Hallenzähler")).click()
        expect(anna).to_have_url(re.compile(r"/de/team/hallenzaehler$"))
        card = anna.locator("li", has=anna.get_by_role("heading", name="Messe Kornwestheim"))
        card.get_by_role("link", name="Probe starten").click()
        expect(anna).to_have_url(re.compile(r"/zaehler\?probe=1$"))
        expect(anna.get_by_role("heading", name="Was zählst du?")).to_be_visible()
        event = re.search(r"/einlass/([0-9a-f-]+)", anna.url).group(1)

        # Probe der Tageskasse ohne Passwort, echte Tageskasse gesperrt
        anna.goto(f"{base}/de/team/einlass/{event}?probe=1&tageskasse=1", wait_until="domcontentloaded")
        expect(anna.get_by_test_id("kasse-controls")).to_be_visible()
        expect(anna.get_by_test_id("kasse-gate")).to_have_count(0)
        anna.goto(f"{base}/de/team/einlass/{event}?tageskasse=1", wait_until="domcontentloaded")
        gate = anna.get_by_test_id("kasse-gate")
        expect(gate).to_have_attribute("data-state", "none")
        expect(anna.get_by_test_id("kasse-controls")).to_have_count(0)
        gate.get_by_role("button", name="Zugang anfragen").click()
        expect(gate.get_by_role("status")).to_contain_text("Warte auf die Freigabe")
        shot(anna, "kasse-anfrage")

        # Admin: Benachrichtigung mit Freigeben/Ablehnen
        admin.goto(base + "/de/aktivitaet", wait_until="domcontentloaded")
        note = admin.locator("li", has_text="möchte an die Tageskasse")
        expect(note).to_contain_text("Anna möchte an die Tageskasse (Messe Kornwestheim).")
        shot(admin, "kasse-freigeben")
        note.get_by_role("button", name="Freigeben").click()
        decided = note.get_by_test_id("kasse-decided")
        expect(decided).to_contain_text(re.compile(r"Freigegeben · Passwort \d{6}"))
        code = re.search(r"\d{6}", decided.inner_text()).group(0)

        # Anna: Freigabe erscheint von selbst, Passwort steht in den Benachrichtigungen
        expect(gate).to_have_attribute("data-state", "approved", timeout=12000)
        here = anna.url
        anna.goto(base + "/de/aktivitaet", wait_until="domcontentloaded")
        expect(anna.locator("li", has_text="Einmal-Passwort")).to_contain_text(f"Dein Einmal-Passwort ist {code}")
        shot(anna, "kasse-passwort")
        anna.goto(here, wait_until="domcontentloaded")
        expect(gate).to_have_attribute("data-state", "approved")
        wrong = "000000" if code != "000000" else "111111"
        gate.get_by_label("Einmal-Passwort (6 Ziffern)").fill(wrong)
        gate.get_by_role("button", name="Tageskasse freischalten").click()
        expect(gate.get_by_role("alert")).to_have_text("Falsches Passwort. Noch 4 Versuche.")
        shot(anna, "kasse-passwort-eingeben")
        gate.get_by_label("Einmal-Passwort (6 Ziffern)").fill(code)
        gate.get_by_role("button", name="Tageskasse freischalten").click()
        expect(anna.get_by_test_id("kasse-controls")).to_be_visible()
        expect(anna.get_by_test_id("kasse-gate")).to_have_count(0)
        anna.reload(wait_until="domcontentloaded")
        expect(anna.get_by_test_id("kasse-controls")).to_be_visible()

        # Admin sieht die erledigte Anfrage ohne Knöpfe
        admin.reload(wait_until="domcontentloaded")
        expect(note.get_by_role("button", name="Freigeben")).to_have_count(0)
        expect(note.get_by_test_id("kasse-decided")).to_have_text("Freigegeben und freigeschaltet")
        # Admins brauchen nie ein Passwort
        admin.goto(f"{base}/de/team/einlass/{event}?tageskasse=1", wait_until="domcontentloaded")
        expect(admin.get_by_test_id("kasse-controls")).to_be_visible()
print("Tageskasse: Menüpunkte, Probe frei, Anfrage, Freigabe über Benachrichtigung, Einmal-Passwort, Admin ohne Passwort geprüft.")
