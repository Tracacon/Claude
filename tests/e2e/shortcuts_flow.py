"""Weniger Umwege: „+“ führt direkt ans Ziel, Hinweis zu Mitteilungen lässt sich ausblenden,
dunkle Ansicht und Sprache stehen im Profilmenü. Server: siehe README.md (VAPID_PRIVATE_KEY=test).
"""
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3005"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")


def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(SHOTS, f"{name}.png"))


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox"])
    ctx = browser.new_context(viewport={"width": 360, "height": 780}, device_scale_factor=2, locale="de-DE", color_scheme="light", has_touch=True)
    # Kopfloses Chrome meldet Mitteilungen als blockiert; hier zählt „noch nicht gefragt“
    ctx.add_init_script("Object.defineProperty(Notification, 'permission', { get: () => 'default' })")
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("umwege@example.com")
    page.get_by_label("Nickname").fill("kurzerweg")
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
    page.locator('input[name="confirmAge"]').check()
    page.locator('input[name="acceptTerms"]').check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"), timeout=25000)

    # --- „+“: jeder Punkt führt direkt ans Ziel ---
    choice = page.get_by_text("Wie möchtest du Karten hinzufügen?")
    for i, (name, url, heading) in enumerate([
        ("Inserat", r"/marktplatz/neu\?hand=1$", "Neues Inserat"),
        ("Karte von Hand eintragen", r"/marktplatz/neu\?sammlung=1&hand=1$", None),
    ]):
        page.goto(f"{BASE}/de/profil")
        page.get_by_role("button", name="Erstellen", exact=True).click()
        dialog = page.get_by_role("dialog", name="Erstellen")
        expect(dialog.get_by_role("link")).to_have_count(5)
        if i == 0:
            shot(page, "plus-menue")
        dialog.get_by_role("link", name=re.compile("^" + name)).click()
        expect(page).to_have_url(re.compile(url))
        expect(page.get_by_label("Titel", exact=True)).to_be_visible(timeout=15000)
        expect(choice).to_have_count(0)
    print("  ✓ „+“ öffnet Inserat und Eintragen von Hand direkt")

    # --- Hinweis zu Mitteilungen ---
    page.goto(f"{BASE}/de")
    hint = page.get_by_test_id("push-hint")
    expect(hint).to_be_visible(timeout=15000)
    hint.scroll_into_view_if_needed()
    shot(page, "hinweis")
    on = hint.get_by_role("button", name="Mitteilungen einschalten").bounding_box()
    later = hint.get_by_role("button", name="Später").bounding_box()
    assert abs((on["y"] + on["height"] / 2) - (later["y"] + later["height"] / 2)) < 6, "Beide Knöpfe in einer Zeile"
    hint.get_by_role("button", name="Später").click()
    expect(hint).to_have_count(0)
    page.reload()
    page.wait_for_timeout(1500)
    expect(hint).to_have_count(0)
    page.goto(f"{BASE}/de/einstellungen/privatsphaere")
    expect(page.get_by_role("button", name="Mitteilungen einschalten")).to_be_visible()
    print("  ✓ „Später“ blendet den Hinweis dauerhaft aus, in den Einstellungen bleibt er")

    # --- Profilmenü ---
    page.goto(f"{BASE}/de/profil?tab=inserate")
    page.get_by_role("button", name="Profilmenü").click()
    menu = page.get_by_role("region", name="Profilmenü")
    dark = menu.get_by_role("switch", name="Dunkle Ansicht")
    expect(dark).to_have_attribute("aria-checked", "false")
    dark.click()
    expect(dark).to_have_attribute("aria-checked", "true")
    assert page.evaluate("document.documentElement.dataset.theme") == "dark"
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    dark.scroll_into_view_if_needed()
    shot(page, "profilmenue")
    page.reload()
    assert page.evaluate("document.documentElement.dataset.theme") == "dark"
    page.get_by_role("button", name="Profilmenü").click()
    expect(menu.get_by_role("button", name="Deutsch")).to_have_attribute("aria-pressed", "true")
    menu.get_by_role("button", name="English").click()
    expect(page).to_have_url(re.compile(r"/en/profil\?tab=inserate$"), timeout=15000)
    print("  ✓ Dunkle Ansicht und Sprache im Profilmenü, Seite bleibt erhalten")
    assert not errors, errors
    browser.close()
print("Weniger Umwege: alles in Ordnung")
