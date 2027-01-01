"""Binder-Seite scannen bei schlechtem Netz: Abbrechen geht immer, Fehlendes wird gezählt, nach dem Verlassen wird nichts mehr gescannt.

Server wie bei scan_flow.py starten (siehe README.md, frischer Testserver).
Aufruf: python3 tests/e2e/page_scan_flow.py http://localhost:3005
"""
import os
import re
import sys
import tempfile

from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3005"
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
photo = os.path.join(tempfile.mkdtemp(), "seite.jpg")
sheet = Image.new("RGB", (1260, 1760), (25, 25, 30))
for i in range(9):
    card = Image.new("RGB", (400, 560), (40, 40, 60))
    d = ImageDraw.Draw(card)
    for k in range(0, 960, 24):
        d.line([(k, 0), (k - 560, 560)], fill=(220, 180 - i * 10, 60), width=10)
    d.rectangle([66, 70, 333, 280], fill=(240, 240, 240))
    sheet.paste(card, ((i % 3) * 420 + 10, (i // 3) * 586 + 10))
sheet.save(photo, "JPEG")

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="de-DE", permissions=["camera"], has_touch=True)
    page = ctx.new_page()
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("seite@example.com")
    page.get_by_label("Nickname").fill("seitentest")
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.locator('input[name="confirmAge"]').check()
    page.locator('input[name="acceptTerms"]').check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"), timeout=25000)

    scans = []
    mode = {"now": "ok"}

    def answer(route):
        request = route.request
        if request.method != "POST" or "scannen" not in request.url or b"fach.jpg" not in (request.post_data_buffer or b""):
            return route.continue_()
        scans.append(request.url)
        if mode["now"] == "fail":
            return route.abort()
        if mode["now"] == "hang":
            return None  # nie antworten
        return route.continue_()

    ctx.route("**/*", answer)

    def start():
        scans.clear()
        page.goto(f"{BASE}/de/scannen?modus=seite")
        page.get_by_role("button", name="Seite fotografieren").click()
        page.get_by_role("dialog", name="Binder-Seite scannen").locator("input[type=file]").set_input_files([photo])
        page.get_by_role("button", name="9 Fächer erkennen").click()

    mode["now"] = "fail"
    start()
    expect(page.get_by_role("heading", name="Karten prüfen")).to_be_visible(timeout=20000)
    expect(page.get_by_text("Nicht erkannt", exact=True)).to_have_count(9)
    print("  ✓ Netz weg: alle 9 Karten stehen zum Nachtragen in der Liste")

    mode["now"] = "hang"
    start()
    expect(page.get_by_role("heading", name="Fächer werden erkannt …")).to_be_visible()
    page.wait_for_timeout(1500)
    stop = page.get_by_role("button", name="Abbrechen")
    stop.click()
    expect(stop).to_have_count(0, timeout=9000)
    expect(page.get_by_text("9 Fächer wurden nicht gescannt.")).to_be_visible()
    print("  ✓ Abbrechen führt weiter, auch wenn der Server nicht antwortet")

    # Ohne Antwort geht es nach 45 Sekunden von selbst weiter (Uhr im Browser vorgestellt)
    page.clock.install()
    start()
    for _ in range(3):
        page.wait_for_timeout(1500)
        page.clock.fast_forward(46000)
    expect(page.get_by_role("heading", name="Karten prüfen")).to_be_visible(timeout=20000)
    # 9 vom ersten Durchgang (ohne Binder gemerkt) und 9 neue
    expect(page.get_by_text("Nicht erkannt", exact=True)).to_have_count(18)
    print("  ✓ Server antwortet nie: nach der Wartezeit geht es von selbst weiter")

    mode["now"] = "hang"
    start()
    page.wait_for_timeout(1500)
    before = len(scans)
    assert 0 < before < 9, before
    page.evaluate("document.querySelector(\"a[href='/de/marktplatz']\").click()")
    page.wait_for_timeout(500)
    mode["now"] = "fail"
    page.wait_for_timeout(2500)
    assert len(scans) == before, (before, len(scans))
    print("  ✓ Nach dem Verlassen wird kein weiteres Fach gescannt")
    browser.close()
print("Binder-Seite bei schlechtem Netz: alles in Ordnung")
