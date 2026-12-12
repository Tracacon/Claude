"""Tablet flow for the new cash component; real permission/numbering tests run against PostgreSQL."""
import os
import re
import sys
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        team = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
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
        team.goto(base + "/de/team/einlass", wait_until="domcontentloaded")
        event = team.get_by_role("heading", name="Messe Kornwestheim").locator("..")
        event.get_by_role("link", name="Probe starten").click()
        team.get_by_role("link", name="Tageskasse", exact=True).click()
        team.get_by_role("button", name="Wartenummer ausgeben").click()
        expect(team.get_by_text("Wartenummer 1", exact=True)).to_be_visible(timeout=12000)
        team.get_by_role("button", name="Wartenummer ausgeben").click()
        expect(team.get_by_text("Wartenummer 2", exact=True)).to_be_visible()
        team.get_by_role("button", name="Tageskasse öffnen").click()
        team.get_by_role("button", name="Nächste Nummer rufen").click()
        expect(team.get_by_test_id("kasse-next")).to_have_text("1")
        team.get_by_role("button", name=re.compile("Erwachsene")).first.click()
        team.get_by_role("button", name=re.compile("Kinder")).first.click()
        team.get_by_role("button", name="Bar", exact=True).click()
        team.get_by_role("button", name="Buchung prüfen").click()
        expect(team.get_by_role("alertdialog")).to_contain_text(re.compile("15,90"))
        team.get_by_role("button", name="Kunde 1 verbindlich bestätigen").click()
        expect(team.get_by_test_id("kasse-next")).to_have_text("2")
        team.get_by_role("link", name="Einlass", exact=True).click()
        group = team.get_by_text("Kunde 1 · 2 Personen", exact=True).locator("..")
        expect(group.get_by_role("button", name="Zum Einlass rufen")).to_be_disabled()
        team.get_by_role("button", name="Einlass (Grün)", exact=True).click()
        group.get_by_role("button", name="Zum Einlass rufen").click()
        group.get_by_role("button", name="Einlass bestätigen").click()
        expect(team.get_by_text("2 Personen eingelassen.", exact=False)).to_be_visible()
        assert team.evaluate("document.documentElement.scrollWidth <= innerWidth")
print("Tablet: Ausgabe bei geschlossener Kasse, Gruppenzahlung, nächste Nummer, Einlasssperre und Bestätigung geprüft.")
