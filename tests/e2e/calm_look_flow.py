"""Ruhigeres Aussehen: ein kräftiger Hauptknopf, leichte Nebenknöpfe, feine Kästen, Symbole statt Emojis.

Geht als Admin durch viele Seiten (320 Punkte breit) und prüft Emojis, Schatten und seitliches Überlaufen.
"""
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3005"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
PAGES = ["", "/profil", "/profil?tab=sammlung", "/profil?tab=inserate", "/profil?tab=beitraege", "/profil?tab=abzeichen", "/marktplatz", "/marktplatz/neu?hand=1",
         "/suche", "/termine", "/einstellungen", "/einstellungen/profil", "/einstellungen/privatsphaere", "/einstellungen/konto", "/kummerkasten",
         "/nachrichten", "/aktivitaet", "/suchauftraege", "/meine-inserate", "/rolle", "/haendler", "/highlights", "/beitrag/neu", "/binder/neu",
         "/scannen/einstieg", "/team", "/team/kummerkasten", "/team/haendler", "/team/stationen", "/team/rollen", "/regeln", "/app"]
CHECK = """() => {
  const seen = e => e.checkVisibility() && e.getClientRects().length > 0;
  const main = document.querySelector('main') ?? document.body;
  const css = e => getComputedStyle(e);
  const hard = e => /[1-9]px [1-9]px 0px/.test(css(e).boxShadow);
  return {
    emoji: (main.innerText.match(/\\p{Extended_Pictographic}/gu) ?? []).filter(x => !'©®™✓✕↗↘↔'.includes(x)),
    cards: [...main.querySelectorAll('.card')].filter(seen).filter(e => hard(e) || parseFloat(css(e).borderTopWidth) > 2).length,
    ghosts: [...main.querySelectorAll('.btn-ghost')].filter(seen).filter(e => hard(e) || css(e).textTransform !== 'none').length,
    primary: [...main.querySelectorAll('.btn-primary')].filter(seen).filter(e => !hard(e)).length,
    wide: document.documentElement.scrollWidth - innerWidth,
  };
}"""

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    page = browser.new_context(viewport={"width": 320, "height": 1100}, locale="de-DE", color_scheme="light", has_touch=True).new_page()
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("ruhig@example.com")
    page.get_by_label("Nickname").fill("ruhepol")
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.locator('input[name="confirmAge"]').check()
    page.locator('input[name="acceptTerms"]').check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"), timeout=25000)
    problems = []
    for path in PAGES:
        answer = page.goto(f"{BASE}/de{path}")
        page.wait_for_timeout(250)
        r = page.evaluate(CHECK)
        if answer.status >= 400:
            problems.append((path, answer.status))
        bad = {k: v for k, v in r.items() if (v > 0 if isinstance(v, int) else v)}
        # Abzeichen sind Belohnungen und bleiben bunt
        if "abzeichen" in path or path.startswith("/profil"):
            bad.pop("emoji", None)
        if bad:
            problems.append((path, bad))
        if SHOTS:
            os.makedirs(SHOTS, exist_ok=True)
            page.screenshot(path=os.path.join(SHOTS, re.sub(r"\W+", "-", path or "start") + ".png"))
    for x in problems:
        print("  ✗", *x)
    assert not problems
    browser.close()
print(f"Ruhigeres Aussehen: {len(PAGES)} Seiten in Ordnung")
