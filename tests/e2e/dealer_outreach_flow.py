"""Mobil: Auswahl, Vorschau, WhatsApp-Entwurf und Event-Rücksprung nach Registrierung."""
import os
import re
import sys
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
event = "00000000-0000-4000-8000-00000000d009"

def register(page, email, nickname):
    expect(page).to_have_url(re.compile(r"/de/registrieren$"))
    page.wait_for_load_state("networkidle")
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill(nickname)
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()

with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        phone = dict(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        team = browser.new_page(**phone)
        team.goto(base + "/de/registrieren")
        register(team, "team-leitung@example.com", "TeamProbe")
        expect(team).to_have_url(re.compile(r"/de/profil$"))
        team.goto(base + "/de/team/haendler")
        card = team.get_by_role("heading", name="New Year Cardshow – Probe", exact=True).locator("..")
        expect(card.get_by_text("Per Buchungs-E-Mail zugeordnet: 1. Ohne bestätigten Treffer: 1.")).to_be_visible()
        expect(team.get_by_role("alert").filter(has_text="Buchungsdaten konnten nicht geladen")).to_be_visible()
        expect(card.get_by_text(re.compile("Hallenplan: .*Davon 1"))).to_be_visible()
        card.get_by_role("button", name="Alle offenen auswählen").click()
        expect(card.get_by_role("checkbox", name=re.compile("Probe ohne Treffer"))).to_be_checked()
        expect(card.get_by_role("checkbox", name=re.compile("Probe ohne Nickname"))).not_to_be_checked()
        card.get_by_role("button", name="Auswahl leeren").click()
        card.get_by_role("checkbox", name=re.compile("Probe ohne Treffer")).check()
        card.get_by_role("button", name="Einladung für 1 Händler vorbereiten").click()
        href = card.get_by_role("link", name="In WhatsApp teilen").get_attribute("href")
        text = parse_qs(urlparse(href).query)["text"][0]
        link = base + "/de/weiter/haendler-" + event
        assert link in text and "Probe ohne Treffer" not in text and "/einladung/" not in text
        assert team.evaluate("document.documentElement.scrollWidth <= innerWidth")

        guest = browser.new_page(**phone)
        guest.goto(link)
        expect(guest).to_have_url(re.compile(r"/de/anmelden\?weiter=haendler-"))
        guest.get_by_role("link", name="Registrieren", exact=True).last.click()
        register(guest, "neuer-haendler@example.com", "MesseProbe")
        expect(guest).to_have_url(re.compile(r"/de/haendler\?messe=" + event))
        expect(guest.get_by_label("Auf welcher Messe stellst du aus?")).to_have_value(event)
        expect(guest.get_by_role("button", name="Händler werden beantragen")).to_be_visible()

print("Buchungs-/Standabgleich, mobile Auswahl, WhatsApp-Entwurf ohne persönliche Daten und Event-Rücksprung geprüft.")
