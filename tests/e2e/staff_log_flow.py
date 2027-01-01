"""Team sieht nur die Tageskasse, Admins die Einlasssteuerung und das Protokoll mit dem Konto. Läuft mit kasse_mock.py."""
import os
import re
import sys
from secrets import token_urlsafe
from playwright.sync_api import expect, sync_playwright

# Generate an ephemeral password for the local test fixture; no real user credentials.
fixture_password = "Aa1!" + token_urlsafe(24)

base, shots = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None


def register(page, email, nickname):
    page.goto(base + "/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill(nickname)
    page.get_by_label("Passwort", exact=True).fill(fixture_password)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))


def shot(page, name):
    if shots:
        page.screenshot(path=f"{shots}/{name}.png", full_page=True)


with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        phone = dict(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2)
        admin, team = browser.new_page(**phone), browser.new_page(**phone)
        for page in (admin, team):
            page.set_default_timeout(12000)
        register(admin, "chef@example.invalid", "ChefProbe")
        register(team, "kasse@example.invalid", "KasseEins")
        admin.goto(base + "/de/admin")
        row = admin.locator("li", has_text="kasse@example.invalid")
        row.get_by_label("Rolle").select_option("team")
        row.get_by_role("button", name="Ändern").click()
        expect(row.get_by_text("Rolle geändert.")).to_be_visible()
        team.goto(base + "/de/termine", wait_until="domcontentloaded")

        # Team: nirgends „Einlasssteuerung“, aber die Tageskasse
        team.goto(base + "/de/team", wait_until="domcontentloaded")
        expect(team.get_by_role("link", name=re.compile("Tageskasse"))).to_be_visible()
        expect(team.get_by_text("Einlasssteuerung")).to_have_count(0)
        shot(team, "team-kacheln")
        team.get_by_role("link", name=re.compile("Tageskasse")).click()
        expect(team.get_by_role("heading", name="Tageskasse", level=1)).to_be_visible()
        team.locator("li", has_text="Messe Kornwestheim").get_by_role("link", name="Probe starten").click()
        expect(team).to_have_url(re.compile(r"probe=1&tageskasse=1$"))
        expect(team.get_by_role("link", name="Einlass", exact=True)).to_have_count(0)
        expect(team.get_by_text("Protokoll", exact=False)).to_have_count(0)
        expect(team.get_by_test_id("kasse-rechner")).to_be_visible()
        # In der Probe darf das Team die Steuerung bedienen (Kasse öffnen), verkauft wird am Kassensystem
        team.get_by_role("link", name="Tageskassen-Steuerung", exact=True).click()
        team.get_by_role("button", name="Tageskasse öffnen").click()
        team.goto(re.sub(r"tageskasse=[a-z0-9]+", "tageskasse=verkauf", team.url) if "tageskasse=" in team.url else team.url + ("&" if "?" in team.url else "?") + "tageskasse=verkauf", wait_until="domcontentloaded")  # Verkauf mit Tickets: nur noch in der Probe
        expect(team.get_by_test_id("kasse-user")).to_have_text("Angemeldet als KasseEins")
        team.get_by_role("button", name=re.compile("Erwachsene")).first.click()
        team.get_by_role("button", name="Buchung prüfen").click()
        team.get_by_role("alertdialog").get_by_role("button").first.click()
        expect(team.get_by_test_id("kasse-tickets")).to_be_visible()
        shot(team, "team-kasse")
        # Direkte Adresse führt zurück an die Kasse, das Protokoll bleibt zu
        event = re.search(r"/einlass/([0-9a-f-]+)", team.url).group(1)
        team.goto(f"{base}/de/team/einlass/{event}?probe=1", wait_until="domcontentloaded")
        expect(team).to_have_url(re.compile(r"probe=1&tageskasse=1$"))
        team.goto(f"{base}/de/team/einlass/{event}/protokoll?probe=1", wait_until="domcontentloaded")
        expect(team).to_have_url(re.compile(r"/de$"))

        # Admin: Einlasssteuerung wie bisher und das Protokoll
        admin.goto(base + "/de/team", wait_until="domcontentloaded")
        admin.get_by_role("link", name=re.compile("Einlasssteuerung")).click()
        admin.locator("li", has_text="Messe Kornwestheim").get_by_role("link", name="Probe starten").click()
        admin.get_by_role("button", name="Offen", exact=True).click()
        expect(admin.get_by_role("button", name="Offen", exact=True)).to_have_attribute("aria-pressed", "true")
        admin.get_by_test_id("entry-workspace").get_by_role("button",name="Monitor",exact=True).click()
        admin.get_by_role("link", name="Protokoll: Wer hat was gemacht?").click()
        people, entries = admin.get_by_test_id("log-people"), admin.get_by_test_id("log-entries")
        expect(people.locator("li")).to_have_count(2)
        expect(people).to_contain_text(re.compile(r"KasseEins.*1 Verkauf, 14,90", re.S))
        expect(entries).to_contain_text("Verkauf #1: 1 Person, 14,90")
        shot(admin, "protokoll")
        admin.get_by_role("link", name="Einlass", exact=True).click()
        expect(entries.locator("li")).to_have_count(1)
        expect(entries).to_contain_text("ChefProbe")
        admin.get_by_role("link", name="Alles", exact=True).click()
        people.get_by_role("link", name=re.compile("KasseEins")).click()
        expect(admin).to_have_url(re.compile("konto="))
        expect(entries).not_to_contain_text("ChefProbe")
        admin.get_by_role("link", name="Echtbetrieb").click()
        expect(admin.get_by_text("Noch keine Einträge.").first).to_be_visible()
        assert admin.evaluate("document.documentElement.scrollWidth <= innerWidth")
print("Team nur Tageskasse, Einlasssteuerung und Protokoll nur für Admins: geprüft.")
