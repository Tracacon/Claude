"""Preis-Check ohne Konto: 10 Gratis-Scans, danach Konto anlegen und zurück in den Scanner.

Server wie bei scan_price_onepiece.py starten, zusätzlich mit SUPABASE_SECRET_KEY=sb_secret_test (siehe README.md).
Aufruf: python3 tests/e2e/guest_scan_flow.py http://localhost:3005 [screenshot-ordner]
"""
import os
import re
import sys
import tempfile

from PIL import Image
from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3005"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
photo = os.path.join(tempfile.mkdtemp(), "karte.jpg")
Image.new("RGB", (900, 1260), (200, 60, 60)).save(photo, "JPEG")


def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        page.screenshot(path=os.path.join(SHOTS, f"gast-{name}.png"))


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=[
        "--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="de-DE", permissions=["camera"], has_touch=True)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"{BASE}/preis")
    expect(page).to_have_url(re.compile(r"/de/scannen/einstieg$"))
    main = page.get_by_role("main")
    expect(main.get_by_test_id("guest-left")).to_have_text("Noch 10 Gratis-Scans, ohne Konto")
    assert not [c for c in ctx.cookies() if c["name"] == "tc_gast_scan"], "Kennung erst beim ersten Scan"
    shot(page, "01-start")
    main.get_by_role("button", name="Jetzt Karte scannen").click()
    print("  ✓ QR-Adresse /preis öffnet den Preis-Check ohne Konto")

    for left in range(9, -1, -1):
        dialog = page.get_by_role("dialog", name="Preis-Check")
        if left == 9:  # die Pause bleibt danach eingeschaltet
            dialog.get_by_role("button", name="Pause").click()
        dialog.locator("input[type=file][capture]").set_input_files([photo])
        counter = page.get_by_test_id("guest-counter")
        want = "Das war dein letzter Gratis-Scan." if left == 0 else f"Noch {left} Gratis-Scan{'s' if left > 1 else ''}, ohne Konto"
        expect(counter).to_contain_text(want, timeout=15000)
        if left == 9:
            expect(main.get_by_text("Marco", exact=True)).to_be_visible()
            main.get_by_role("group", name="Welche Ausgabe ist es?").get_by_role("button", name="Alternate Art").click()
            main.get_by_label("Zustand").select_option("near_mint")
            main.get_by_role("button", name="Cardmarket-Link anzeigen").click()
            expect(page.get_by_test_id("price-result").get_by_role("link", name="Bei Cardmarket ansehen")).to_be_visible()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            shot(page, "02-ergebnis")
            cookie = next(c for c in ctx.cookies() if c["name"] == "tc_gast_scan")
            assert cookie["httpOnly"], cookie
        page.get_by_role("button", name="Nächste Karte").click()
    print("  ✓ 10 Scans, der Zähler stimmt nach jedem Scan")

    wall = page.get_by_test_id("guest-wall")
    expect(wall.get_by_role("heading", name="Deine Gratis-Scans sind verbraucht")).to_be_visible()
    shot(page, "03-aufgebraucht")
    page.reload()
    expect(wall).to_be_visible()
    print("  ✓ Danach Angebot fürs Konto, auch nach Neuladen")

    wall.get_by_role("link", name="Kostenloses Konto anlegen").click()
    expect(page).to_have_url(re.compile(r"/de/registrieren$"))
    page.get_by_label("E-Mail-Adresse").fill("gast-scan@example.invalid")
    page.get_by_label("Nickname").fill("Messegast")
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
    page.locator('input[name="confirmAge"]').check()
    page.locator('input[name="acceptTerms"]').check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/scannen\?modus=preis$"), timeout=25000)
    page.goto(f"{BASE}/preis")
    expect(page).to_have_url(re.compile(r"/de/scannen\?modus=preis$"))
    print("  ✓ Nach der Registrierung direkt zurück im Preis-Check, /preis führt Mitglieder dorthin")
    assert not errors, errors
    browser.close()
print("Preis-Check ohne Konto: alles in Ordnung")
