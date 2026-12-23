"""Oberflächentest Zurück: immer zur übergeordneten Seite, Wischen vom linken Rand, Herunterziehen zum Neuladen.

Voraussetzungen wie in tests/e2e/README.md (frisch gestarteter mock_supabase.py!).
Aufruf: python3 tests/e2e/nav_flow.py http://127.0.0.1:8787 [screenshot-ordner]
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
        page.screenshot(path=os.path.join(SHOTS, f"{name}.png"))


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


def path(page):
    return re.sub(r"^https?://[^/]+/de", "", page.url) or "/"


def back(page):
    page.get_by_role("button", name="Zurück").first.click()


def drag(page, x0, y0, x1, y1, steps=12):
    """Finger-Wischen mit echten Touch-Ereignissen (wie auf dem Handy)."""
    page.evaluate(
        """([x0, y0, x1, y1, steps]) => new Promise(done => {
            const el = document.elementFromPoint(x0, y0) || document.body;
            const touch = (x, y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
            const fire = (type, x, y) => el.dispatchEvent(new TouchEvent(type, {
                bubbles: true, cancelable: true,
                touches: type === 'touchend' ? [] : [touch(x, y)],
                changedTouches: [touch(x, y)],
            }));
            fire('touchstart', x0, y0);
            let i = 0;
            const tick = () => {
                i++;
                fire('touchmove', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps);
                if (i < steps) requestAnimationFrame(tick);
                else { fire('touchend', x1, y1); done(); }
            };
            requestAnimationFrame(tick);
        })""",
        [x0, y0, x1, y1, steps],
    )


with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if os.path.exists(CHROME):
        launch["executable_path"] = CHROME
    browser = p.chromium.launch(**launch)
    mobile = {"viewport": {"width": 390, "height": 844}, "locale": "de-DE", "has_touch": True, "is_mobile": True}

    page = browser.new_context(**mobile).new_page()
    register(page, "nutzerin@example.invalid", "Nutzerin")
    step("Konto registriert")

    # 1) Reiter wechseln, dann Einstellungen → Zurück = Profil (nicht Reiter für Reiter zurück)
    page.goto(f"{BASE}/de/profil?tab=sammlung")
    page.goto(f"{BASE}/de/profil?tab=inserate")
    page.goto(f"{BASE}/de/profil")
    page.get_by_role("button", name="Profilmenü").click()
    page.get_by_role("region", name="Profilmenü").get_by_role("link", name="Einstellungen").click()
    expect(page).to_have_url(re.compile(r"/de/einstellungen$"))
    back(page)
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    expect(page.get_by_role("button", name="Zurück")).to_have_count(0)
    step("Einstellungen → Zurück → Profil; dort kein Zurück-Pfeil mehr (Hauptseite)")

    # 2) Kummerkasten → Zurück = Profil
    page.get_by_role("button", name="Profilmenü").click()
    page.get_by_role("region", name="Profilmenü").get_by_role("link", name="Kummerkasten", exact=True).click()
    expect(page).to_have_url(re.compile(r"/de/kummerkasten"))
    back(page)
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    step("Kummerkasten → Zurück → Profil")

    # 3) Die Termine sind eine Hauptseite wie Start; eine sekundäre Suche hat dagegen einen Rückweg.
    page2 = browser.new_context(**mobile).new_page()
    page2.goto(f"{BASE}/de/termine")
    expect(page2.get_by_role("button", name="Zurück", exact=True)).to_have_count(0)
    page2.goto(f"{BASE}/de/suche")
    back(page2)
    expect(page2).to_have_url(re.compile(r"/de/termine$"))
    step("Termine bleibt Hauptseite; Suche kehrt zur Quelle zurück")

    # 4) Wischen vom linken Rand = Zurück
    page.goto(f"{BASE}/de/einstellungen")
    expect(page.get_by_role("heading", name="Einstellungen")).to_be_visible()
    drag(page, 5, 420, 200, 425)
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    step("Vom linken Rand nach rechts wischen → Zurück zum Profil")

    # Wischen in der Mitte des Bildschirms löst nichts aus
    page.goto(f"{BASE}/de/einstellungen")
    drag(page, 150, 420, 340, 425)
    page.wait_for_timeout(600)
    expect(page).to_have_url(re.compile(r"/de/einstellungen$"))
    step("Wischen in der Bildschirmmitte bleibt auf der Seite")

    # 5) Herunterziehen = neu laden
    page.goto(f"{BASE}/de/kummerkasten")
    page.evaluate("window.scrollTo(0, 0)")
    drag(page, 200, 200, 200, 420, steps=8)
    expect(page.get_by_role("status", name="Wird neu geladen …")).to_be_visible()
    shot(page, "neu-laden")
    expect(page.get_by_role("status", name="Wird neu geladen …")).to_have_count(0, timeout=10000)
    expect(page).to_have_url(re.compile(r"/de/kummerkasten"))
    step("Ganz oben herunterziehen → Seite wird neu geladen")

    browser.close()
    print("Zurück und Gesten: alles in Ordnung")
