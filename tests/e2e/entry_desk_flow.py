"""Team und Beamer über die normalen App-Einstiege mit Mock-Backend."""
import os
import re
import sys
from playwright.sync_api import expect, sync_playwright


with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        base = sys.argv[1]
        team = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        team.goto(base + "/de/registrieren")
        team.get_by_label("E-Mail-Adresse").fill("entry-test@example.com")
        team.get_by_label("Nickname").fill("EinlassTeam")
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
        event.get_by_role("link", name="Echter Einlass").click()
        expect(team.get_by_text("0 vergeben", exact=False)).to_be_visible(timeout=15000)
        team.get_by_role("link", name="Tageskasse", exact=True).click()
        expect(team.get_by_text("4 vergeben", exact=False)).to_be_visible(timeout=15000)
        expect(team.get_by_role("link", name="Monitoransicht öffnen")).to_have_attribute("href", re.compile(r"bildschirm=1&tageskasse=1"))

        monitor = browser.new_page(viewport={"width": 1280, "height": 720})
        monitor.goto(base + team.get_by_role("link", name="Monitoransicht öffnen").get_attribute("href"))
        expect(monitor.get_by_role("heading", name="Tageskasse offen")).to_be_visible(timeout=15000)
        expect(monitor.get_by_text("Nummern 1–2: Bitte zur Tageskasse")).to_be_visible()

        team.get_by_role("button", name="2", exact=True).click()
        team.get_by_role("button", name="Ticket verkauft", exact=True).click()
        expect(team.get_by_text("Nummer 2: Ticketverkauf bestätigt.")).to_be_visible()
        team.get_by_role("button", name="1", exact=True).click()
        team.get_by_role("button", name="Nicht erschienen", exact=True).click()
        expect(team.get_by_text("Ein Platz kann nachbesetzt werden.")).to_be_visible()
        team.get_by_role("button", name="Anzahl fürs Nachrücken übernehmen").click()
        team.get_by_role("button", name="Weitere freigeben: 3–3").click()
        team.get_by_role("button", name="3–3 jetzt aufrufen").click()
        expect(monitor.get_by_text("Nummern 3–3: Bitte zur Tageskasse")).to_be_visible(timeout=15000)
        expect(team.get_by_text("Ein Platz kann nachbesetzt werden.")).to_have_count(0)
        expect(team.get_by_role("button", name="3", exact=True)).to_be_visible()
        team.get_by_role("button", name="Tageskasse schließen").click()
        team.get_by_role("button", name="Jetzt schließen und Aufruf stoppen").click()
        expect(monitor.get_by_text("Die Tageskasse ist geschlossen. Es tut uns leid.")).to_be_visible(timeout=15000)
        team.get_by_role("link", name="Einlass", exact=True).click()
        expect(team.get_by_text("0 vergeben", exact=False)).to_be_visible(timeout=15000)
        expect(team.get_by_role("button", name="Einlass schließen")).to_be_visible()
print("Team und Beamer: unabhängige Tageskasse, Verkauf bestätigen, No-show, Nachrücken, Schließen geprüft.")
