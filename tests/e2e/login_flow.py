"""Schneller anmelden: Passwort nur einmal, Auge zum Ansehen, keine Rollen-Frage am Anfang."""
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3005"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
SECRET = "Sammeln-2026!"
EVENT = "11111111-1111-4111-8111-111111111111"


def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(SHOTS, f"{name}.png"))


def eye(page, field):
    """Ansehen und wieder verdecken, die Eingabe bleibt stehen."""
    value = field.input_value()
    expect(field).to_have_attribute("type", "password")
    page.get_by_role("button", name="Passwort anzeigen").click()
    expect(field).to_have_attribute("type", "text")
    expect(field).to_have_value(value)
    page.get_by_role("button", name="Passwort verbergen").click()
    expect(field).to_have_attribute("type", "password")


def register(page, email, nickname, look=False):
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill(nickname)
    expect(page.locator('input[type="password"]')).to_have_count(1)
    field = page.get_by_label("Passwort", exact=True)
    field.fill(SECRET)
    if look:
        eye(page, field)
        page.get_by_role("button", name="Passwort anzeigen").click()
        field.scroll_into_view_if_needed()
        shot(page, "registrieren")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Seite läuft seitlich über"
    page.locator('input[name="confirmAge"]').check()
    page.locator('input[name="acceptTerms"]').check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    phone = {"viewport": {"width": 320, "height": 720}, "device_scale_factor": 2, "locale": "de-DE"}
    errors = []

    page = browser.new_context(**phone).new_page()
    page.on("pageerror", lambda e: errors.append(str(e)))
    register(page, "einmal@example.com", "einmal", look=True)
    expect(page).to_have_url(re.compile(r"/de/profil$"), timeout=25000)
    print("  ✓ Registrieren: Passwort einmal, Auge, danach direkt ins Profil")

    # Vorgemerkte Karte „mitbringen“: nach der Registrierung direkt dorthin, ohne Rollen-Frage
    ctx = browser.new_context(**phone)
    ctx.add_cookies([{"name": "tc_mitbringen", "value": EVENT, "url": BASE}])
    other = ctx.new_page()
    register(other, "bringer@example.com", "bringer")
    expect(other).to_have_url(re.compile(rf"/de/termine/{EVENT}"), timeout=25000)
    assert not [c for c in ctx.cookies() if c["name"] == "tc_mitbringen"], "Ziel bleibt vorgemerkt"
    print("  ✓ Vorgemerkte Messe wird direkt geöffnet")

    login = browser.new_context(**phone).new_page()
    login.goto(f"{BASE}/de/anmelden")
    login.get_by_label("E-Mail-Adresse").fill("einmal@example.com")
    field = login.get_by_label("Passwort", exact=True)
    field.fill("falsch-falsch")
    eye(login, field)
    login.get_by_role("button", name="Passwort anzeigen").click()
    login.get_by_role("button", name="Anmelden", exact=True).last.click()
    expect(field).to_have_attribute("type", "password")
    # Erst die Antwort abwarten: Danach leert sich das Feld, sonst ginge das neue Passwort verloren
    expect(login.locator("main [role=alert]")).to_be_visible()
    field.fill(SECRET)
    shot(login, "anmelden")
    login.get_by_role("button", name="Anmelden", exact=True).last.click()
    expect(login).to_have_url(re.compile(r"/de/profil$"), timeout=25000)
    print("  ✓ Anmelden: Auge, beim Absenden wieder verdeckt")

    login.goto(f"{BASE}/de/einstellungen/konto")
    expect(login.locator('input[type="password"]')).to_have_count(1)
    field = login.get_by_label("Neues Passwort")
    field.fill("Neu-Sammeln-2026!")
    eye(login, field)
    login.get_by_role("button", name="Passwort speichern").click()
    expect(login.get_by_text("Passwort gespeichert.")).to_be_visible()
    login.goto(f"{BASE}/de/rolle")
    expect(login.get_by_role("button", name="Rolle speichern")).to_be_visible()
    print("  ✓ Passwort ändern mit einem Feld, Rolle weiter erreichbar")

    forgot = browser.new_context(**phone).new_page()
    forgot.goto(f"{BASE}/de/passwort-vergessen")
    forgot.get_by_label("E-Mail-Adresse").fill("einmal@example.com")
    forgot.get_by_role("button", name="Code senden").click()
    forgot.get_by_label("Code aus der E-Mail").fill("123456")
    forgot.get_by_role("button", name="Weiter").click()
    field = forgot.get_by_label("Neues Passwort")
    expect(field).to_be_visible()
    expect(forgot.locator('input[type="password"]')).to_have_count(1)
    field.fill("Ganz-Neu-2026!")
    eye(forgot, field)
    forgot.get_by_role("button", name="Passwort speichern und anmelden").click()
    expect(forgot).to_have_url(re.compile(r"/de/profil$"), timeout=25000)
    print("  ✓ Passwort vergessen mit einem Feld")
    assert not errors, errors
    browser.close()
print("Schneller anmelden: alles in Ordnung")
