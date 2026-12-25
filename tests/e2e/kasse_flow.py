"""Tablet flow for the new cash component; real permission/numbering tests run against PostgreSQL."""
import os
import re
import sys
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        team = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        team.set_default_timeout(12000)
        team.goto(base + "/de/registrieren")
        team.get_by_label("E-Mail-Adresse").fill("entry-test@example.com")
        team.get_by_label("Nickname").fill("KasseTeam")
        team.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
        team.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
        team.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
        team.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
        team.get_by_role("button", name="Konto erstellen").click()
        team.get_by_label("Bestätigungscode").fill("123456")
        team.get_by_role("button", name="Konto aktivieren").click()
        expect(team).to_have_url(re.compile(r"/de/profil$"))
        team.wait_for_load_state("networkidle")
        team.goto(base + "/de/termine", wait_until="domcontentloaded")
        team.goto(base + "/de/team/einlass", wait_until="domcontentloaded")
        event = team.get_by_role("heading", name="Messe Kornwestheim").locator("..")
        event.get_by_role("link", name="Probe starten").click()
        team.get_by_role("link", name="Tageskasse", exact=True).click()
        # Vorschau des Kassenmonitors im Menü, kein Weg mehr hinaus auf die Gästeseite
        expect(team.locator(".tc-park-preview .tc-desk h1")).to_have_count(1)
        assert team.get_by_text("Tageskasse live").count() == 0
        team.get_by_text("Wartenummern · nur bei Andrang",exact=True).click()
        team.get_by_role("button", name="Wartenummer ausgeben").click()
        expect(team.get_by_text("Wartenummer K 1", exact=True)).to_be_visible(timeout=12000)
        team.get_by_role("button", name="Wartenummer ausgeben").click()
        expect(team.get_by_text("Wartenummer K 2", exact=True)).to_be_visible()
        team.get_by_role("button", name="Tageskasse öffnen").click()
        team.get_by_role("button", name="Nächste Nummer rufen").click()
        expect(team.get_by_test_id("kasse-next")).to_have_text("1")
        expect(team.locator(".tc-park-preview .tc-desk h1")).to_have_text("Nummer K 1", timeout=12000)
        team.get_by_role("button", name=re.compile("Erwachsene")).first.click()
        team.get_by_role("button", name=re.compile("Kinder")).first.click()
        team.get_by_role("button", name="Bar", exact=True).click()
        team.get_by_role("button", name="Buchung prüfen").click()
        expect(team.get_by_role("alertdialog")).to_contain_text(re.compile("15,90"))
        team.get_by_role("button", name="Kunde K 1 verbindlich bestätigen").click()
        expect(team.get_by_test_id("kasse-next")).to_have_text("2")
        # Jede Person hat ihre eigene Ticketnummer
        tickets = team.get_by_test_id("kasse-tickets").locator("code")
        expect(tickets).to_have_count(2)
        codes = [c.replace(" ", "") for c in tickets.all_inner_texts()]
        team.get_by_role("link", name="Einlass", exact=True).click()
        check = team.get_by_role("region", name="Ticket der Tageskasse prüfen")
        check.get_by_label("Ticketnummer").fill(codes[0])
        check.get_by_role("button", name="Ticket prüfen").click()
        one = check.get_by_role("button", name="Diese Person einlassen")
        expect(one).to_be_disabled()
        team.get_by_role("button", name="Offen", exact=True).click()
        one.click(timeout=12000)
        expect(check.get_by_role("status")).to_have_text("1 Person eingelassen")
        # Zweites Ticket desselben Kaufs: noch offen, der erste ist schon drin
        check.get_by_label("Ticketnummer").fill(codes[1].lower())
        check.get_by_role("button", name="Ticket prüfen").click()
        expect(check.get_by_text("Kauf: Regulär · 2 Personen")).to_be_visible()
        check.get_by_text("Alle Tickets dieses Kaufs · 1 von 2 noch offen").click()
        # Pause mit Grund: Einlassen geht erst wieder nach dem Öffnen
        team.get_by_role("button", name="Pause", exact=True).click()
        team.get_by_role("button", name="Stau an der Garderobe", exact=True).click()
        team.get_by_role("button", name=re.compile("Einlasspause starten")).click()
        expect(team.get_by_test_id("entry-mode")).to_contain_text("Stau an der Garderobe", timeout=12000)
        expect(check.get_by_role("button", name="Diese Person einlassen")).to_be_disabled(timeout=12000)
        with team.expect_popup() as popup:
            team.get_by_role("button", name="Monitor öffnen").click()
        screen=popup.value
        expect(screen.get_by_test_id("entry-timer")).to_be_visible(timeout=12000)
        expect(screen.get_by_text("An der Garderobe staut es sich kurz", exact=False)).to_be_visible()
        geometry=screen.locator(".tc-entry-track").evaluate("""el=>({
            door:el.querySelector(".tc-entry-door").getBoundingClientRect().left,
            rail:el.getBoundingClientRect().left,
            mascot:el.querySelector(".tc-entry-mascot").getBoundingClientRect().left,
        })""")
        if len(sys.argv) > 2:
            team.screenshot(path=sys.argv[2] + "/menue-einlass-kasse.png", full_page=True)
        assert geometry["door"]>geometry["rail"] and geometry["door"]>geometry["mascot"],geometry
        # Während der Pause: Kasse zeigt den Hinweis, Käufer bekommen Einlass-Nummern
        team.get_by_role("link", name="Tageskasse", exact=True).click()
        expect(team.get_by_test_id("kasse-entry-pause")).to_be_visible(timeout=12000)
        team.get_by_role("button", name=re.compile("Erwachsene")).first.click()
        team.get_by_role("button", name="Buchung prüfen").click()
        team.get_by_role("alertdialog").get_by_role("button").first.click()
        expect(team.get_by_test_id("kasse-entry-numbers")).to_have_text("Einlass-Nummer mitgeben: E 1", timeout=12000)
        team.get_by_role("link", name="Einlass", exact=True).click()
        team.get_by_role("button", name="Offen", exact=True).click()
        check.get_by_label("Ticketnummer").fill(codes[1])
        check.get_by_role("button", name="Ticket prüfen").click()
        check.get_by_role("button", name="Diese Person einlassen").click(timeout=12000)
        expect(check.get_by_role("status")).to_have_text("1 Person eingelassen")
        check.get_by_role("button", name="Ticket prüfen").click()
        expect(check.get_by_text("schon eingelassen", exact=False)).to_be_visible()
        # Hallenzähler: Höchstzahl setzen, zählen, Warnung bei voll; eigene Seite für Eingang und Ausgang
        hall = team.get_by_test_id("hall-counter")
        hall.get_by_role("button", name="Zahl korrigieren oder Höchstzahl setzen").click()
        hall.get_by_label("Höchstzahl").fill("10")
        hall.get_by_role("button", name="Speichern").click()
        expect(team.get_by_test_id("hall-inside")).to_have_text("0 / 10", timeout=12000)
        hall.get_by_role("button", name="Eine Person rein").click()
        hall.get_by_role("button", name="5 Personen rein").click()
        for _ in range(3): hall.get_by_role("button", name="Eine Person rein").click()
        expect(hall.get_by_role("status")).to_have_text("Fast voll: noch 1 Platz. Einlasspause vorbereiten.")
        hall.get_by_role("button", name="Eine Person rein").click()
        expect(hall.get_by_role("alert")).to_have_text("Halle voll. Jetzt eine Einlasspause machen.")
        hall.get_by_role("button", name="Eine Person raus").click()
        expect(team.get_by_test_id("hall-inside")).to_have_text("9 / 10", timeout=12000)
        assert team.evaluate("document.documentElement.scrollWidth <= innerWidth")
        event = re.search(r"/einlass/([0-9a-f-]+)", team.url).group(1)
        team.goto(f"{base}/de/team/einlass/{event}/zaehler?probe=1", wait_until="domcontentloaded")
        expect(team.get_by_test_id("hall-inside")).to_have_text("9 / 10", timeout=12000)
        if len(sys.argv) > 2:
            team.screenshot(path=sys.argv[2] + "/hallenzaehler.png", full_page=True)
        assert team.evaluate("document.documentElement.scrollWidth <= innerWidth")
print("Tablet und Besucherbildschirm: Kasse, Ticket je Person, Einlasspause mit Grund, Einlass-Nummern und Tür rechts geprüft.")
