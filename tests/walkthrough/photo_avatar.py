"""Lokaler Desktop-/Mobilscreen-Browsertest, mit simuliertem KI-Endpunkt."""
import functools
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import io
import os
from pathlib import Path
import threading

from PIL import Image
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[2] / "public"
server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(SimpleHTTPRequestHandler, directory=root))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/rundgang-das-k/index.html"
data = io.BytesIO()
Image.new("RGB", (1100, 900), "#c97055").save(data, "JPEG")
file = {"name": "Eigenes-Bild.jpg", "mimeType": "image/jpeg", "buffer": data.getvalue()}
generated = {"shirt": "koralle", "hair": "schwarz", "style": "kappe", "glasses": True}

try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH", "/usr/bin/chromium"), args=["--no-sandbox", "--disable-gpu"])
        for viewport in [{"width": 390, "height": 844}, {"width": 1280, "height": 820}]:
            with browser.new_context(viewport=viewport) as ctx:
                attempts = []

                def avatar_api(route):
                    if route.request.method == "GET":
                        return route.fulfill(json={"enabled": True})
                    body = route.request.post_data_buffer
                    assert route.request.headers["content-type"] == "image/jpeg"
                    assert body.startswith(b"\xff\xd8") and body.endswith(b"\xff\xd9") and len(body) < 350_000
                    attempts.append(len(body))
                    if len(attempts) == 4:
                        return route.fulfill(status=429, json={"code": "daily_limit"})
                    if len(attempts) == 1:
                        return route.fulfill(status=422)
                    return route.fulfill(json=generated)

                ctx.route("**/api/rundgang/figur", avatar_api)
                page = ctx.new_page()
                page.goto(url)
                page.get_by_role("button", name="Meine Figur").click()
                dialog = page.get_by_role("dialog")
                expect(dialog.get_by_role("button", name="Foto auswählen")).to_be_disabled()
                dialog.get_by_role("checkbox", name="Ich erlaube die Auswertung", exact=False).check()
                expect(dialog.get_by_role("button", name="Foto auswählen")).to_be_enabled()
                picker = dialog.locator('input[type=file]:not([capture])')
                picker.set_input_files(file)
                expect(dialog.get_by_role("status")).to_contain_text("nicht eindeutig")
                picker.set_input_files(file)
                expect(dialog.get_by_role("status")).to_contain_text("Vorschau bereit")
                expect(dialog.get_by_label("Oberteil")).to_have_value("koralle")
                expect(dialog.get_by_label("Frisur")).to_have_value("kappe")
                assert page.evaluate("ZusammenProbe.avatar().shirt") == "violett"
                dialog.get_by_role("button", name="Abbrechen").click()
                expect(dialog).not_to_be_visible()
                assert page.evaluate("ZusammenProbe.avatar().shirt") == "violett"
                page.get_by_role("button", name="Meine Figur").click()
                dialog.get_by_role("checkbox", name="Ich erlaube die Auswertung", exact=False).check()
                picker.set_input_files(file)
                expect(dialog.get_by_role("status")).to_contain_text("Vorschau bereit")
                dialog.get_by_label("Farbe der Figur").select_option("warm")
                dialog.get_by_label("Rundumsicht").fill("145")
                dialog.get_by_role("button", name="Figur übernehmen").click()
                expect(dialog).not_to_be_visible()
                assert page.evaluate("ZusammenProbe.avatar()") == {**generated, "skin": "warm"}
                page.reload()
                assert page.evaluate("ZusammenProbe.avatar()") == {**generated, "skin": "warm"}
                page.get_by_role("button", name="Meine Figur").click()
                dialog.get_by_role("checkbox", name="Ich erlaube die Auswertung", exact=False).check()
                picker.set_input_files(file)
                expect(dialog.get_by_role("status")).to_contain_text("Tageslimit")
                expect(dialog.get_by_label("Frisur")).to_be_enabled()
                assert len(attempts) == 4
        with browser.new_context() as guest:
            guest.route("**/api/rundgang/figur", lambda route: route.fulfill(status=401))
            page = guest.new_page()
            page.goto(url)
            page.get_by_role("button", name="Meine Figur").click()
            dialog = page.get_by_role("dialog")
            expect(dialog.get_by_role("status")).to_contain_text("angemeldet")
            expect(dialog.get_by_role("button", name="Foto auswählen")).to_be_disabled()
            expect(dialog.get_by_label("Frisur")).to_be_enabled()
        with browser.new_context() as disabled:
            disabled.route("**/api/rundgang/figur", lambda route: route.fulfill(status=404))
            page = disabled.new_page()
            page.goto(url)
            with page.expect_response("**/api/rundgang/figur") as answer:
                page.get_by_role("button", name="Meine Figur").click()
            assert answer.value.status == 404
            dialog = page.get_by_role("dialog")
            expect(dialog.get_by_text("KI-Figur aus eigenem Foto")).to_have_count(0)
            expect(dialog.get_by_label("Frisur")).to_be_enabled()
        print("Desktop und Mobilansicht: Upload, Fehler, Neuversuch, Drehen, Abbruch, Übernahme, Browser-Speicherung, Gast, deaktivierter Schalter und Tageslimit geprüft.")
finally:
    server.shutdown()
