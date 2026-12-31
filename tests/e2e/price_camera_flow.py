"""Preis-Check: Tippen auf „Scannen“ öffnet sofort die Kamera, und sie wird für mehrere Karten nur einmal angefragt.

Server wie bei scan_flow.py starten (siehe README.md).
Aufruf: python3 tests/e2e/price_camera_flow.py http://localhost:3005 [screenshot-ordner]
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

# Zählt die Kamera-Anfragen und merkt sich alle Kameraspuren; optional verspätete Erlaubnis
SPY = """
window.__asks = 0; window.__tracks = []; window.__delay = 0;
const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
navigator.mediaDevices.getUserMedia = async (c) => {
  window.__asks++;
  if (window.__delay) await new Promise((r) => setTimeout(r, window.__delay));
  const s = await real(c); window.__tracks.push(...s.getVideoTracks()); return s;
};
"""

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=[
        "--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="de-DE", permissions=["camera"], has_touch=True)
    ctx.add_init_script(SPY)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("kamera@example.com")
    page.get_by_label("Nickname").fill("kameratest")
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
    page.locator('input[name="confirmAge"]').check()
    page.locator('input[name="acceptTerms"]').check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"), timeout=25000)

    page.goto(f"{BASE}/de")
    page.get_by_role("navigation").get_by_role("link", name="Scannen", exact=True).locator("visible=true").click()
    dialog = page.get_by_role("dialog", name="Preis-Check")
    expect(dialog).to_be_visible(timeout=15000)
    expect(page).to_have_url(re.compile(r"/de/scannen\?modus=preis$"))
    dialog.get_by_role("button", name="Pause").click()
    print("  ✓ Tippen auf „Scannen“ öffnet sofort die Kamera")

    playing = "() => { const v = document.querySelector('video'); return !!v && v.videoWidth > 0 && !v.paused && v.srcObject?.getVideoTracks()[0]?.enabled }"
    for i in range(3):
        page.wait_for_function(playing)
        dialog.locator("input[type=file][capture]").set_input_files([photo])
        expect(page.get_by_test_id("price-result")).to_be_visible(timeout=15000)
        assert page.evaluate("__tracks.length === 1 && !__tracks[0].enabled && __tracks[0].readyState === 'live'"), "Kamera soll nur angehalten sein"
        if i == 0:
            # Preis und Variante ohne Scrollen sichtbar
            bar = page.get_by_role("button", name="Nächste Karte").bounding_box()["y"]
            price = page.get_by_test_id("price-result").get_by_text(re.compile("€")).nth(1).bounding_box()
            chips = page.get_by_role("group", name="Variante").bounding_box()
            assert price["y"] + price["height"] < bar and chips["y"] + chips["height"] < price["y"], (price, chips, bar)
        if i == 0 and SHOTS:
            os.makedirs(SHOTS, exist_ok=True)
            page.wait_for_timeout(600)
            page.screenshot(path=os.path.join(SHOTS, "sofort-preis.png"))
        page.get_by_role("button", name="Nächste Karte").click()
        expect(dialog).to_be_visible()
    page.wait_for_function(playing)
    assert page.evaluate("__asks") == 1, page.evaluate("__asks")
    print("  ✓ Drei Karten nacheinander: Kamera nur einmal angefragt, Bild läuft weiter")

    # In die Sammlung übernehmen: danach kommt kein Scan mehr, die Kamera geht ganz aus
    dialog.locator("input[type=file][capture]").set_input_files([photo])
    collect = page.get_by_role("button", name="In die Sammlung")
    expect(page.get_by_test_id("price-result")).to_be_visible(timeout=15000)
    if collect.count():
        collect.click()
        page.wait_for_function("__tracks.every((t) => t.readyState === 'ended')")
        print("  ✓ Beim Übernehmen in die Sammlung geht die Kamera aus")

    # Schnell wieder weg, bevor die Kamera erlaubt ist: sie darf danach nicht an bleiben
    page.goto(f"{BASE}/de")
    page.evaluate("window.__delay = 1500")
    page.get_by_role("navigation").get_by_role("link", name="Scannen", exact=True).locator("visible=true").click()
    page.wait_for_function("__asks === 1")
    page.go_back()
    page.wait_for_function("__tracks.length === 1 && __tracks[0].readyState === 'ended'", timeout=10000)
    print("  ✓ Schnell verlassen: Kamera bleibt nicht an")
    assert not errors, errors
    browser.close()
print("Preis-Check Kamera: alles in Ordnung")
