"""Jede Seite bekommt ihre Texte: geht durch App, Team, Verwaltung und Moderation und sucht fehlende Texte."""
import json
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3005"
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
AREAS = "|".join(json.load(open(os.path.join(ROOT, "messages", "de.json"), encoding="utf-8")))
APP = os.path.join(ROOT, "src", "app", "[locale]")
EVENT = "11111111-1111-4111-8111-111111111111"

paths = []
for folder, _, files in os.walk(APP):
    path = "/" + os.path.relpath(folder, APP).replace(os.sep, "/")
    path = re.sub(r"(/(?:termine|einlass|messe|stationen|kasse|lostopf)[^\[]*)/\[id\]", rf"\1/{EVENT}", path)
    if "page.tsx" in files and "[" not in path:
        paths.append("" if path == "/." else path)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    page = browser.new_context(viewport={"width": 390, "height": 900}, locale="de-DE").new_page()
    missing, current = set(), [""]
    page.on("console", lambda m: missing.add((current[0], m.text[:160])) if "MISSING_MESSAGE" in m.text else None)
    page.on("pageerror", lambda e: missing.add((current[0], str(e)[:160])))
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("ruhig@example.com")
    page.get_by_label("Nickname").fill("texteprobe")
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.locator('input[name="confirmAge"]').check()
    page.locator('input[name="acceptTerms"]').check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"), timeout=25000)

    opened = 0
    for path in sorted(paths):
        current[0] = path
        answer = page.goto(f"{BASE}/de{path}", wait_until="load")
        page.wait_for_timeout(150)
        text = page.locator("body").inner_text()
        for hit in re.findall(rf"\b(?:{AREAS})\.[a-z]\w+", text):
            missing.add((path, hit))
        opened += answer.status < 400
        if answer.status >= 500:
            print("  Hinweis: Testserver kennt", path, "nicht:", answer.status)

    # Ohne Neuladen von der App ins Team und zurück
    current[0] = "Wechsel"
    page.goto(f"{BASE}/de/team")
    page.get_by_role("navigation", name="Hauptnavigation", exact=True).get_by_role("link", name="Start").click()
    expect(page).to_have_url(re.compile(r"/de$"))
    page.go_back()
    expect(page).to_have_url(re.compile(r"/de/team$"))
    page.wait_for_timeout(300)
    browser.close()

for where, what in sorted(missing):
    print("  ✗", where, what)
assert not missing
print(f"Texte: {opened} von {len(paths)} Seiten geöffnet, nichts fehlt")
