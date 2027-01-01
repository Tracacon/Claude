"""Team und Beamer über die normalen App-Einstiege mit Mock-Backend."""
import os
import re
import sys
from secrets import token_urlsafe
from playwright.sync_api import expect, sync_playwright

# Generate an ephemeral password for the local test fixture; no real user credentials.
fixture_password = "Aa1!" + token_urlsafe(24)


with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        base = sys.argv[1]
        team = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        team.goto(base + "/de/registrieren")
        team.get_by_label("E-Mail-Adresse").fill("entry-test@example.com")
        team.get_by_label("Nickname").fill("EinlassTeam")
        team.get_by_label("Passwort", exact=True).fill(fixture_password)
        team.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
        team.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
        team.get_by_role("button", name="Konto erstellen").click()
        team.get_by_label("Bestätigungscode").fill("123456")
        team.get_by_role("button", name="Konto aktivieren").click()
        expect(team).to_have_url(re.compile(r"/de/profil$"))

        team.wait_for_load_state("networkidle")
        team.goto(base + "/de/termine")  # holt die Termine beim ersten Aufruf
        expect(team.get_by_text("Messe Kornwestheim").first).to_be_visible(timeout=15000)
        team.goto(base + "/de/team/einlass", wait_until="domcontentloaded")
        event = team.get_by_role("heading", name="Messe Kornwestheim").locator("..")
        press = lambda name: team.get_by_role("button", name=name, exact=True).click()
        monitors = browser.new_context(viewport={"width": 1280, "height": 720})

        # Echte Tageskasse hat ihre eigene Warteschlange und einen eigenen Monitor
        live = event.get_by_role("link", name="Echter Einlass").get_attribute("href")
        desk = monitors.new_page()
        desk.goto(f"{base}/de/einlass/{live.rstrip('/').rsplit('/', 1)[-1]}?bildschirm=1&tageskasse=1")
        expect(desk.locator(".tc-desk h1")).to_have_text("Nummern K 1–2", timeout=15000)

        # Einlass in der Probe: Nummern ausgeben, aufrufen, nicht erschienen, nachrücken, schließen
        event.get_by_role("link", name="Probe starten").click()
        expect(team.get_by_text("Wartenummern gibt es, sobald eine Einlasspause läuft", exact=False)).to_be_visible(timeout=15000)
        press("Pause")
        press("Einlasspause starten · 15 Min.")
        for number in range(1, 5):
            press("Nächste Nummer ausgeben")
            expect(team.get_by_text(f"Nummer E {number} vergeben.")).to_be_visible()
        press("Offen")
        team.get_by_label(re.compile("Wie viele")).fill("2")
        press("Nummern E 1–2 aufrufen")
        press("Ja, E 1–2 auf dem Monitor zeigen")
        press("2")
        press("E 2 · Einlass bestätigen")
        expect(team.get_by_text("Nummer E 2 als eingelassen markiert.")).to_be_visible()
        press("1")
        press("E 1 · Nicht erschienen")
        expect(team.get_by_text("Ein Platz kann nachbesetzt werden.")).to_be_visible()
        press("Anzahl fürs Nachrücken übernehmen")
        press("Nummern E 3–3 aufrufen")
        press("Ja, E 3–3 auf dem Monitor zeigen")
        expect(team.get_by_text("Ein Platz kann nachbesetzt werden.")).to_have_count(0)
        expect(team.get_by_role("button", name="3", exact=True)).to_be_visible()
        press("Geschlossen")
        press("Jetzt schließen und Aufruf stoppen")
        expect(team.get_by_test_id("entry-mode")).to_have_text("Einlass geschlossen")
        # Der Einlass verändert die Tageskasse nicht
        desk.wait_for_timeout(3500)
        expect(desk.locator(".tc-desk h1")).to_have_text("Nummern K 1–2")
print("Team und Monitor: Nummern vergeben, aufrufen, nicht erschienen, Nachrücken, Schließen, unabhängige Tageskasse geprüft.")
