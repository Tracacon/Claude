"""Hallenzähler mit Zählstellen: mehrere Leute zählen live (Bändchen, Ausgang), Ticketscanner-Stand nachtragen, Übersicht. Start mit kasse_mock.py."""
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
        page.wait_for_timeout(400)
        page.screenshot(path=f"{shots}/{name}.png", full_page=True)


def fits(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")


with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        phone = dict(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
        admin = browser.new_page(viewport={"width": 820, "height": 1180}, device_scale_factor=2)
        anna, ben = browser.new_page(**phone), browser.new_page(**phone)
        for page in (admin, anna, ben):
            page.set_default_timeout(12000)
        register(admin, "chef@example.invalid", "Chef")
        register(anna, "anna@example.invalid", "Anna")
        register(ben, "ben@example.invalid", "Ben")
        admin.goto(base + "/de/admin")
        for email in ("anna@example.invalid", "ben@example.invalid"):
            row = admin.locator("li", has_text=email)
            row.get_by_label("Rolle").select_option("team")
            row.get_by_role("button", name="Ändern").click()
            expect(row.get_by_text("Rolle geändert.")).to_be_visible()
        admin.goto(base + "/de/termine", wait_until="domcontentloaded")
        admin.goto(base + "/de/team/einlass", wait_until="domcontentloaded")
        admin.get_by_role("heading", name="Messe Kornwestheim").locator("..").get_by_role("link", name="Probe starten").click()
        expect(admin).to_have_url(re.compile(r"/einlass/[0-9a-f-]+\?probe=1"))
        event = re.search(r"/einlass/([0-9a-f-]+)", admin.url).group(1)

        # Zentrale Übersicht in der Einlasssteuerung: Höchstzahl setzen, noch niemand zählt, Scannerstand fehlt
        card = admin.get_by_test_id("hall-counter")
        expect(card.get_by_test_id("hall-scan-old")).to_contain_text("Belegung unsicher: Es fehlt noch der Stand vom Ticketscanner")
        expect(card.get_by_test_id("hall-estimate")).to_have_text("Schätzung ohne Scannerstand")
        expect(card.get_by_test_id("hall-release")).to_contain_text("Vor jeder Freigabe des Einlasses")
        card.get_by_role("button", name="Zahl korrigieren oder Höchstzahl setzen").click()
        card.get_by_label("Höchstzahl").fill("20")
        card.get_by_role("button", name="Speichern").click()
        expect(card.get_by_test_id("hall-inside")).to_have_text("0 / 20")
        # Kompakte Übersicht: Summe und „wer zählt“ sind zugeklappt
        card.get_by_test_id("hall-sum").locator("xpath=..").locator("summary").click()
        card.locator("summary", has_text="zähl").last.click()
        expect(card.get_by_text("Noch niemand an einer Zählstelle.")).to_be_visible()
        if shots:
            card.screenshot(path=f"{shots}/zaehler-unsicher.png")
        # Ohne Scannerstand: Zahl korrigieren abgelehnt (würde später doppelt zählen)
        card.get_by_role("button", name="Zahl korrigieren oder Höchstzahl setzen").click()
        card.get_by_label("Jetzt drinnen").fill("5")
        expect(card.get_by_test_id("hall-fix-wait")).to_be_visible()
        card.get_by_role("button", name="Speichern").click()
        expect(card.get_by_role("alert")).to_contain_text("Erst einen frischen Scannerstand nachtragen")
        card.get_by_role("button", name="Abbrechen").click()
        expect(card.get_by_test_id("hall-inside")).to_have_text("0 / 20")

        # Anna zählt Bändchen, Ben steht am Ausgang: jeder wählt selbst
        counter = f"{base}/de/team/einlass/{event}/zaehler?probe=1"
        for page in (anna, ben):
            page.goto(counter, wait_until="domcontentloaded")
            expect(page.get_by_role("heading", name="Was zählst du?")).to_be_visible()
        shot(anna, "zaehler-waehlen")
        fits(anna)
        anna.get_by_role("button", name=re.compile("^Eingang · Bändchen")).click()
        ben.get_by_role("button", name=re.compile("^Ausgang")).click()
        tap_in = anna.get_by_role("button", name="Eine Person mit Bändchen rein")
        for _ in range(3):
            tap_in.click()
        expect(anna.get_by_test_id("hall-mine")).to_have_text("Von dir gezählt: 3")
        ben.get_by_role("button", name="Eine Person raus").click()
        expect(ben.get_by_test_id("hall-mine")).to_have_text("Von dir gezählt: 1")
        # Vertippt: eins zurück
        anna.get_by_role("button", name="−1 · vertippt").click()
        expect(anna.get_by_test_id("hall-mine")).to_have_text("Von dir gezählt: 2")
        expect(anna.get_by_test_id("hall-inside").first).to_have_text("1 / 20", timeout=8000)
        shot(anna, "zaehler-baendchen")
        fits(anna)

        for page in (anna, ben):
            expect(page.get_by_test_id("hall-saving")).to_have_attribute("data-saved", "true")
        # Neu laden: Anna bleibt an ihrer Zählstelle
        anna.reload(wait_until="domcontentloaded")
        expect(anna.get_by_test_id("hall-station")).to_have_attribute("data-station", "band")
        expect(anna.get_by_test_id("hall-mine")).to_have_text("Von dir gezählt: 2")

        # Ben wechselt an den Ticketscanner und trägt den Gesamtstand nach
        ben.get_by_role("button", name="Zählstelle wechseln").click()
        ben.get_by_role("button", name=re.compile("^Ticketscanner")).click()
        scan = ben.get_by_test_id("hall-scan")
        scan.get_by_label("Gescannte Tickets laut Scanner (Gesamtzahl)").fill("17")
        scan.get_by_role("button", name="Stand speichern").click()
        expect(scan.get_by_role("status")).to_have_text("Gespeichert: 17 gescannte Tickets · 18 Personen aktuell drinnen.")
        expect(ben.get_by_test_id("hall-inside").first).to_have_text("18 / 20")
        # Kleiner als vorher: Hinweis, speichern geht trotzdem
        scan.get_by_label("Gescannte Tickets laut Scanner (Gesamtzahl)").fill("12")
        expect(scan.get_by_text("Achtung: kleiner als der letzte Stand (17).", exact=False)).to_be_visible()
        scan.get_by_label("Gescannte Tickets laut Scanner (Gesamtzahl)").fill("17")
        shot(ben, "zaehler-scanner")
        fits(ben)

        # Übersicht in der Einlasssteuerung: Summe, wer zählt, fast voll
        expect(card.get_by_test_id("hall-inside")).to_have_text("18 / 20", timeout=8000)
        expect(card.get_by_role("status").filter(has_text="Fast voll")).to_have_text("Fast voll: noch 2 Plätze. Einlasspause vorbereiten.")
        summe = card.get_by_test_id("hall-sum")
        expect(summe).to_contain_text(re.compile(r"Gescannte Tickets.*von Ben.*17", re.S))
        expect(summe).to_contain_text("Manueller Einlass / Wiedereinlass+2")
        expect(summe).to_contain_text("Alle tatsächlichen Abgänge−1")
        people = card.get_by_test_id("hall-people")
        expect(people.locator("li")).to_have_count(2)
        expect(people.locator("li", has_text="Anna")).to_contain_text(re.compile(r"Eingang · Bändchen.*\+2"))
        expect(people.locator("li", has_text="Ben")).to_contain_text("−1")
        expect(card.get_by_test_id("hall-scan-old")).to_have_count(0)
        expect(card.get_by_test_id("hall-estimate")).to_have_text(re.compile(r"^Schätzung · Scannerstand von \d\d:\d\d Uhr$"))
        card.scroll_into_view_if_needed()
        if shots:
            admin.wait_for_timeout(400)
            card.screenshot(path=f"{shots}/zaehler-uebersicht.png")
        fits(admin)

        # Admin korrigiert die Belegung, die Zählstellen zählen danach weiter
        card.get_by_role("button", name="Zahl korrigieren oder Höchstzahl setzen").click()
        card.get_by_label("Jetzt drinnen").fill("15")
        card.get_by_role("button", name="Speichern").click()
        expect(summe).to_contain_text("Korrektur−3")
        tap_in.click()
        expect(card.get_by_test_id("hall-inside")).to_have_text("16 / 20", timeout=8000)

        # Keine Verbindung: Stand gilt nach 15 Sekunden als unsicher, nach dem Wiederverbinden wieder sicher
        expect(card.get_by_test_id("hall-inside")).to_have_attribute("data-sure", "true")
        admin.context.set_offline(True)
        expect(card.get_by_test_id("hall-scan-old")).to_contain_text("Keine Verbindung seit", timeout=25000)
        expect(card.get_by_test_id("hall-inside")).to_have_attribute("data-sure", "false")
        if shots:
            card.screenshot(path=f"{shots}/zaehler-offline.png")
        admin.context.set_offline(False)
        expect(card.get_by_test_id("hall-inside")).to_have_attribute("data-sure", "true", timeout=12000)
        expect(card.get_by_test_id("hall-scan-old")).to_have_count(0)
print("Hallenzähler: Zählstelle wählen, mehrere zählen live, vertippt, Neuladen, Scannerstand, Übersicht, Korrektur und Verbindungsabbruch geprüft.")
