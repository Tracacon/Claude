"""Tageskasse nur mit Freigabe: Teammitglied fragt an, Admin gibt über die Benachrichtigung frei, ohne Passwort. Dazu der Menüpunkt Hallenzähler. Start mit kasse_mock.py."""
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
        expect(anna.get_by_test_id("kasse-rechner")).to_be_visible()
        expect(anna.get_by_test_id("kasse-gate")).to_have_count(0)
        # Kassenrechner: Kategorie oben wählen, nur Bargeld, Rückgeld, nichts wird gespeichert
        rechner = anna.get_by_test_id("kasse-rechner")
        expect(rechner.get_by_text("Nur Bargeld", exact=False)).to_be_visible()
        expect(rechner.get_by_role("button", name="Karte", exact=False)).to_have_count(0)
        rechner.get_by_role("button", name="Late Access").click()
        expect(rechner.get_by_role("button", name="Late Access")).to_have_attribute("aria-pressed", "true")
        rechner.get_by_role("button", name=re.compile("Erwachsene")).first.click()
        rechner.get_by_role("button", name=re.compile("Erwachsene")).first.click()
        rechner.get_by_role("button", name=re.compile("Kinder")).first.click()
        expect(rechner.get_by_test_id("rechner-total")).to_have_text("16,80 €")
        rechner.get_by_role("button", name="20,00 €").click()
        expect(rechner.get_by_test_id("rechner-change")).to_have_text("Rückgeld: 3,20 €")
        shot(anna, "kassenrechner")
        if shots:
            rechner.screenshot(path=f"{shots}/kassenrechner-ganz.png")
        rechner.get_by_role("button", name="Early Access").click()
        expect(rechner.get_by_test_id("rechner-total")).to_have_text("59,70 €")
        rechner.get_by_role("button", name="Bezahlt, nächster Kunde").click()
        expect(rechner.get_by_test_id("rechner-total")).to_have_text("0,00 €")
        expect(rechner.get_by_test_id("rechner-done")).to_have_text("Erledigt. Nächster Kunde.")
        anna.goto(f"{base}/de/team/einlass/{event}?tageskasse=1", wait_until="domcontentloaded")
        gate = anna.get_by_test_id("kasse-gate")
        expect(gate).to_have_attribute("data-state", "none")
        expect(anna.get_by_test_id("kasse-rechner")).to_have_count(0)
        gate.get_by_role("button", name="Zugang anfragen").click()
        expect(gate.get_by_role("status")).to_contain_text("Warte auf die Bestätigung")
        shot(anna, "kasse-anfrage")

        # Admin: Benachrichtigung mit Freigeben/Ablehnen
        admin.goto(base + "/de/aktivitaet", wait_until="domcontentloaded")
        note = admin.locator("li", has_text="möchte an die Tageskasse")
        expect(note).to_contain_text("Anna möchte an die Tageskasse (Messe Kornwestheim).")
        shot(admin, "kasse-freigeben")
        note.get_by_role("button", name="Freigeben").click()
        expect(note.get_by_test_id("kasse-decided")).to_have_text("Freigegeben")

        # Anna: ohne Passwort öffnet sich die Tageskasse von selbst, ohne Admin-Rechte
        expect(anna.get_by_test_id("kasse-rechner")).to_be_visible(timeout=15000)
        expect(anna.get_by_test_id("kasse-leave")).to_contain_text("Gilt, bis du sie verlässt")
        shot(anna, "kasse-offen")
        anna.reload(wait_until="domcontentloaded")
        expect(anna.get_by_test_id("kasse-rechner")).to_be_visible()
        here = anna.url
        anna.goto(base + "/de/aktivitaet", wait_until="domcontentloaded")
        expect(anna.locator("li", has_text="freigegeben")).to_contain_text("Chef hat dich für die Tageskasse (Messe Kornwestheim) freigegeben.")
        anna.goto(base + "/de/team", wait_until="domcontentloaded")
        expect(anna.get_by_text("Einlasssteuerung")).to_have_count(0)
        anna.goto(here, wait_until="domcontentloaded")
        # Verlassen: danach braucht es eine neue Anfrage
        anna.get_by_role("button", name="Tageskasse verlassen").click()
        expect(gate).to_have_attribute("data-state", "none")
        expect(anna.get_by_test_id("kasse-rechner")).to_have_count(0)

        # Admin sieht die erledigte Anfrage ohne Knöpfe
        admin.reload(wait_until="domcontentloaded")
        expect(note.get_by_role("button", name="Freigeben")).to_have_count(0)
        expect(note.get_by_test_id("kasse-decided")).to_have_text("Freigegeben, inzwischen beendet")
        # Admins brauchen nie ein Passwort
        admin.goto(f"{base}/de/team/einlass/{event}?tageskasse=1", wait_until="domcontentloaded")
        expect(admin.get_by_test_id("kasse-rechner")).to_be_visible()
print("Tageskasse: Menüpunkte, Probe frei, Anfrage, Freigabe über Benachrichtigung ohne Passwort, Verlassen, Admin ohne Passwort geprüft.")
