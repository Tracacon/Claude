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
        expect(rechner.get_by_role("button", name="Early Access")).to_be_disabled()
        expect(rechner.get_by_test_id("rechner-total")).to_have_text("16,80 €")
        rechner.get_by_role("button",name="Leeren").click()
        rechner.get_by_role("button", name="Early Access").click()
        rechner.get_by_role("button", name=re.compile("Erwachsene")).first.click()
        rechner.get_by_role("button", name=re.compile("Erwachsene")).first.click()
        rechner.get_by_role("button", name=re.compile("Kinder")).first.click()
        expect(rechner.get_by_test_id("rechner-total")).to_have_text("59,70 €")
        rechner.get_by_role("button", name="100,00 €").click()
        expect(rechner.get_by_test_id("rechner-change")).to_have_text("Rückgeld: 40,30 €")
        rechner.get_by_role("button", name="Bezahlt, nächster Kunde").click()
        expect(rechner.get_by_test_id("rechner-total")).to_have_text("0,00 €")
        expect(rechner.get_by_test_id("rechner-done")).to_have_text("Erledigt. Nächster Kunde.")
        # Abschluss erst mit genug „Gegeben“
        add_adult = lambda: rechner.get_by_role("button", name=re.compile("Erwachsene")).first.click()
        add_adult()
        finish = rechner.get_by_role("button", name="Bezahlt, nächster Kunde")
        expect(finish).to_be_disabled()
        expect(rechner.get_by_test_id("rechner-need-given")).to_be_visible()
        rechner.get_by_role("button", name="5,00 €").click()
        expect(rechner.get_by_test_id("rechner-change")).to_contain_text("Es fehlen noch")
        expect(finish).to_be_disabled()
        rechner.get_by_role("button", name="Leeren").click()

        # Zwei Geräte: Steuerung ruft auf, während am Kassensystem ein Korb läuft
        admin.goto(f"{base}/de/team/einlass/{event}?probe=1&tageskasse=steuerung", wait_until="domcontentloaded")
        admin.get_by_role("button", name="Tageskasse öffnen").click()
        # a) Direktkorb begonnen, dann ruft die Steuerung K 1: Direktkauf abschließen, K 1 bleibt offen
        add_adult()
        expect(rechner.get_by_test_id("rechner-customer")).to_have_text("Kassenrechner")
        admin.get_by_role("button", name="Wartenummer ausgeben").click()
        admin.get_by_role("button", name="Nächste Nummer rufen").click()
        expect(rechner.get_by_test_id("rechner-waiting")).to_contain_text("Kunde K 1 ist aufgerufen", timeout=10000)
        expect(rechner.get_by_test_id("rechner-customer")).to_have_text("Kassenrechner")
        rechner.get_by_role("button", name="Passend").click()
        rechner.get_by_role("button", name="Bezahlt, nächster Kunde").click()
        expect(rechner.get_by_test_id("rechner-customer")).to_have_text("Kunde K 1 ist dran")
        expect(admin.get_by_test_id("kasse-called")).to_contain_text("K 1")
        # b) Korb für K 1 begonnen, Steuerung schaltet auf K 2: nichts abschließen, Korb springt nicht
        add_adult()
        admin.get_by_role("button", name="Wartenummer ausgeben").click()
        admin.get_by_role("button", name="Nicht erschienen").click()
        expect(rechner.get_by_test_id("rechner-stale")).to_contain_text("Kunde K 1", timeout=10000)
        expect(rechner.get_by_test_id("rechner-customer")).to_have_text("Kunde K 1 ist dran")
        rechner.get_by_role("button", name="Passend").click()
        expect(rechner.get_by_role("button", name="Kunde K 1 hat bezahlt")).to_be_disabled()
        rechner.get_by_role("button", name="Leeren").click()
        expect(rechner.get_by_test_id("rechner-customer")).to_have_text("Kunde K 2 ist dran")
        # Letztes Ticket mit − entfernt: Korb wieder frei, kein hängender Kunde
        add_adult()
        rechner.get_by_role("button", name="Erwachsene weniger").click()
        expect(rechner.get_by_test_id("rechner-customer")).to_have_text("Kunde K 2 ist dran")
        expect(rechner.get_by_test_id("rechner-total")).to_have_text("0,00 €")
        # c) K 2 regulär abschließen
        add_adult()
        rechner.get_by_role("button", name="Passend").click()
        rechner.get_by_role("button", name="Kunde K 2 hat bezahlt").click()
        expect(rechner.get_by_test_id("rechner-done")).to_have_text("Kunde K 2 hat bezahlt. Nächste Nummer ist dran.")
        expect(rechner.get_by_test_id("rechner-customer")).to_have_text("Kassenrechner")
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
