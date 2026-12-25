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
        expect(team.get_by_text("Wartenummer 1", exact=True)).to_be_visible(timeout=12000)
        team.get_by_role("button", name="Wartenummer ausgeben").click()
        expect(team.get_by_text("Wartenummer 2", exact=True)).to_be_visible()
        team.get_by_role("button", name="Tageskasse öffnen").click()
        team.get_by_role("button", name="Nächste Nummer rufen").click()
        expect(team.get_by_test_id("kasse-next")).to_have_text("1")
        expect(team.locator(".tc-park-preview .tc-desk h1")).to_have_text("Nummer 1", timeout=12000)
        team.get_by_role("button", name=re.compile("Erwachsene")).first.click()
        team.get_by_role("button", name=re.compile("Kinder")).first.click()
        team.get_by_role("button", name="Bar", exact=True).click()
        team.get_by_role("button", name="Buchung prüfen").click()
        expect(team.get_by_role("alertdialog")).to_contain_text(re.compile("15,90"))
        team.get_by_role("button", name="Kunde 1 verbindlich bestätigen").click()
        expect(team.get_by_test_id("kasse-next")).to_have_text("2")
        team.get_by_role("link", name="Einlass", exact=True).click()
        call = team.get_by_role("button", name="Nächsten Block aufrufen")
        expect(call).to_be_disabled()
        team.get_by_role("button", name="Einlass öffnen", exact=True).click()
        expect(call).to_be_enabled(timeout=12000)
        call.click()
        expect(team.get_by_text("Aktueller Aufrufblock 1")).to_be_visible()
        group = team.get_by_text("Kunde 1 · 2 Personen", exact=True).locator("..")
        expect(group.get_by_role("button", name="Einlass bestätigen")).to_be_enabled()
        team.get_by_role("button", name="Nur abhaken").click()
        expect(call).to_be_hidden()
        expect(group).to_be_visible()
        team.get_by_role("button", name="Aufrufe anzeigen").click()
        team.get_by_role("button", name="Halle voll", exact=False).click()
        expect(team.get_by_role("button", name="Einlass öffnen", exact=True)).to_be_hidden()
        expect(group.get_by_role("button", name="Einlass bestätigen")).to_be_disabled(timeout=12000)
        team.get_by_role("button", name="Freigabe prüfen", exact=True).click()
        team.get_by_role("button", name="Plätze bestätigt", exact=False).click()
        expect(group.get_by_role("button", name="Einlass bestätigen")).to_be_enabled(timeout=12000)
        team.get_by_label("Beim Öffnen gleich aufrufen",exact=False).fill("0")
        team.get_by_role("button", name=re.compile("Einlasspause starten")).click()
        expect(group.get_by_role("button", name="Einlass bestätigen")).to_be_disabled(timeout=12000)
        with team.expect_popup() as popup:
            team.get_by_role("button", name="Monitor öffnen").click()
        screen=popup.value
        expect(screen.get_by_test_id("entry-timer")).to_be_visible(timeout=12000)
        geometry=screen.locator(".tc-entry-track").evaluate("""el=>({
            door:el.querySelector(".tc-entry-door").getBoundingClientRect().left,
            rail:el.getBoundingClientRect().left,
            mascot:el.querySelector(".tc-entry-mascot").getBoundingClientRect().left,
        })""")
        if len(sys.argv) > 2:
            team.screenshot(path=sys.argv[2] + "/menue-einlass-kasse.png", full_page=True)
        assert geometry["door"]>geometry["rail"] and geometry["door"]>geometry["mascot"],geometry
        team.get_by_role("button", name="Einlass öffnen", exact=True).click()
        group.get_by_role("button", name="Einlass bestätigen").click(timeout=12000)
        expect(group).to_have_count(0)
        expect(team.get_by_text("2 Personen eingelassen.", exact=False)).to_be_visible()
        assert team.evaluate("document.documentElement.scrollWidth <= innerWidth")
print("Tablet und Besucherbildschirm: Kasse, Blockaufruf, Einlassstopp/Wiederöffnung und Tür rechts geprüft.")
