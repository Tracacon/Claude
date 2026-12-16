"""Oberflächentest Kummerkasten: Mitglied schickt Idee und Fehler, Team sieht sie mit Namen und hakt sie ab.

Voraussetzungen wie in tests/e2e/README.md (frisch gestarteter mock_supabase.py!).
Aufruf: python3 tests/e2e/feedback_flow.py http://127.0.0.1:8787 [screenshot-ordner]
"""

import os
import secrets
import re
import sys

from playwright.sync_api import expect, sync_playwright

FIXTURE_PASSWORD = secrets.token_urlsafe(24)

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8787"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
step_no = 0


def step(name):
    global step_no
    step_no += 1
    print(f"  ✓ {step_no:02d} {name}")


def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        page.screenshot(path=os.path.join(SHOTS, f"{name}.png"), full_page=True)


def register(page, email, nickname):
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill(nickname)
    page.get_by_label("Passwort", exact=True).fill(FIXTURE_PASSWORD)
    page.get_by_label("Passwort wiederholen").fill(FIXTURE_PASSWORD)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))


with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if os.path.exists(CHROME):
        launch["executable_path"] = CHROME
    browser = p.chromium.launch(**launch)
    mobile = {"viewport": {"width": 390, "height": 844}, "locale": "de-DE", "has_touch": True}

    team = browser.new_context(**mobile).new_page()
    register(team, "chefin@example.invalid", "Chefin")  # erstes Konto = Verwaltung
    tester = browser.new_context(**mobile).new_page()
    register(tester, "tester@example.invalid", "Testerin")
    step("Team-Konto und Test-Konto registriert")

    # Über das Profilmenü in den Kummerkasten
    tester.get_by_role("button", name="Profilmenü").click()
    tester.get_by_role("region", name="Profilmenü").get_by_role("link", name="Kummerkasten").click()
    expect(tester).to_have_url(re.compile(r"/de/kummerkasten\?von="))
    expect(tester.get_by_role("heading", name="Kummerkasten")).to_be_visible()
    shot(tester, "01-kummerkasten-leer")
    step("Kummerkasten über das Profilmenü erreichbar")

    # Ohne Auswahl: Hinweis, Text bleibt stehen
    tester.get_by_label("Deine Nachricht").fill("Eine Wunschliste für Karten wäre toll.")
    tester.get_by_role("button", name="Abschicken").click()
    expect(tester.get_by_text("Bitte wähle aus, worum es geht.")).to_be_visible()
    expect(tester.get_by_label("Deine Nachricht")).to_have_value("Eine Wunschliste für Karten wäre toll.")
    step("Ohne Auswahl kommt ein Hinweis, der Text bleibt stehen")

    tester.get_by_text("Idee", exact=True).click()
    tester.get_by_role("button", name="Abschicken").click()
    expect(tester.get_by_text("Danke, ist angekommen!")).to_be_visible()
    shot(tester, "02-danke")
    tester.get_by_role("button", name="Noch etwas melden").click()
    tester.get_by_text("Fehler", exact=True).click()
    tester.get_by_label("Deine Nachricht").fill("Beim Hochladen eines Fotos dreht sich das Bild.")
    tester.get_by_role("button", name="Abschicken").click()
    expect(tester.get_by_text("Danke, ist angekommen!")).to_be_visible()
    tester.reload()
    expect(tester.get_by_text("Deine Einsendungen")).to_be_visible()
    expect(tester.get_by_text("Eingegangen")).to_have_count(2)
    shot(tester, "03-eigene-einsendungen")
    step("Zwei Einsendungen verschickt und in der eigenen Liste")

    # Mitglieder kommen nicht auf die Team-Seite
    tester.goto(f"{BASE}/de/team/kummerkasten")
    expect(tester).not_to_have_url(re.compile(r"/team/kummerkasten"))
    step("Team-Seite ist für Mitglieder gesperrt")

    # Team: Zähler im Menü, Liste mit Namen, Nachricht-Knopf
    team.goto(f"{BASE}/de/profil")
    team.get_by_role("button", name="Profilmenü").click()
    team_entry = team.get_by_role("region", name="Profilmenü").get_by_role("link", name=re.compile("^.*Team"))
    expect(team_entry).to_contain_text("2")
    team_entry.click()
    entry = team.get_by_role("link", name=re.compile("Kummerkasten \\(Team\\)"))
    expect(entry).to_contain_text("2")
    entry.click()
    expect(team.get_by_text("2 neue Einsendungen")).to_be_visible()
    expect(team.get_by_text("@Testerin")).to_have_count(2)
    expect(team.get_by_text("Beim Hochladen eines Fotos dreht sich das Bild.")).to_be_visible()
    expect(team.get_by_text(re.compile("Geschickt von"))).to_have_count(2)
    expect(team.get_by_role("button", name="Nachricht")).to_have_count(2)
    shot(team, "04-team-liste")
    step("Team sieht beide Einsendungen mit Namen, Seite und Nachricht-Knopf")

    first = team.get_by_role("listitem").filter(has_text="Wunschliste")
    first.get_by_label(re.compile("Notiz fürs Team")).fill("Kommt ins nächste Update")
    first.get_by_role("button", name="Erledigt").click()
    expect(team.get_by_text("1 neue Einsendung")).to_be_visible()
    team.get_by_role("link", name="Erledigt").click()
    expect(team.get_by_text("Notiz von Chefin")).to_be_visible()
    shot(team, "05-team-erledigt")
    step("Als erledigt markiert, Notiz sichtbar unter „Erledigt“")

    tester.goto(f"{BASE}/de/kummerkasten")
    expect(tester.get_by_text("Erledigt", exact=True)).to_be_visible()
    expect(tester.get_by_text("Kommt ins nächste Update")).to_have_count(0)
    step("Testerin sieht den neuen Stand, aber nicht die interne Notiz")

    browser.close()
    print("Kummerkasten: alles in Ordnung")
