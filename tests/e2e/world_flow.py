"""Private, read-only browser fixture for the TRACACON WORLD entry.

CHROME_PATH=/path/to/chrome python3 tests/e2e/world_flow.py
Optional WORLD_SCREENSHOTS=/tmp/world-shots for local UI review.
"""
import os
import re
import socket
import subprocess
import threading
import time
from datetime import datetime, timedelta, timezone
from http.server import ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright
from visitor_event_navigation_flow import Fixture, EVENTS, DAS_K, event, app_port

FILDER = "00000000-0000-4000-8000-000000000023"
HIDDEN = "00000000-0000-4000-8000-000000000022"
WRONG = "00000000-0000-4000-8000-000000000011"


def future_row(row, days):
    start = datetime.now(timezone.utc) + timedelta(days=days)
    return dict(row, starts_at=start.isoformat(), ends_at=(start + timedelta(hours=8)).isoformat())


class WorldFixture(Fixture):
    def do_GET(self):
        if urlparse(self.path).path == "/rest/v1/events":
            # Include false/wrong rows on purpose to exercise the application-side guard too.
            self.send_json([
                dict(EVENTS[DAS_K], odoo_id=9), dict(EVENTS[FILDER], odoo_id=23),
                dict(EVENTS[HIDDEN], odoo_id=22, published=False),
                dict(EVENTS[WRONG], odoo_id=11, website_url="https://example.com/event/wrong-11"),
            ])
        else:
            super().do_GET()


def run():
    EVENTS[DAS_K] = future_row(event(DAS_K, "New Year Cardshow – Test", 9), 9)
    EVENTS[FILDER] = future_row(event(FILDER, "Filder Cup Cardshow – Test", 23), 60)
    EVENTS[HIDDEN] = future_row(event(HIDDEN, "Nicht öffentlich", 22), 90)
    EVENTS[WRONG] = future_row(event(WRONG, "Falsche Zuordnung", 11), 110)
    fixture = ThreadingHTTPServer(("127.0.0.1", 0), WorldFixture)
    threading.Thread(target=fixture.serve_forever, daemon=True).start()
    port = app_port()
    base = f"http://localhost:{port}"
    env = dict(os.environ, NEXT_PUBLIC_SUPABASE_URL=f"http://127.0.0.1:{fixture.server_port}",
               NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="test", SUPABASE_SECRET_KEY="test",
               EVENT_PASS_ENABLED="true", RUNDGANG_TEST="1", NEXT_TELEMETRY_DISABLED="1")
    env.pop("ODOO_API_KEY", None)
    app = subprocess.Popen(["node_modules/.bin/next", "dev", "--hostname", "127.0.0.1", "-p", str(port)], env=env)
    try:
        for _ in range(120):
            try:
                with socket.create_connection(("127.0.0.1", port), timeout=.25):
                    break
            except OSError:
                time.sleep(.25)
            if app.poll() is not None:
                raise RuntimeError("Next dev exited")
        else:
            raise TimeoutError("Next dev did not listen")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"),
                args=["--no-sandbox", "--disable-dev-shm-usage", "--mute-audio"])
            def only_local(route):
                url = urlparse(route.request.url)
                if url.netloc != f"localhost:{port}":
                    route.abort()
                elif url.path == "/rundgang-das-k/index.html":
                    response = route.fetch()
                    headers = {**response.headers, "x-frame-options": "SAMEORIGIN",
                               "content-security-policy": "frame-ancestors 'self'"}
                    route.fulfill(response=response, headers=headers)
                else:
                    route.continue_()
            for width in (320, 390, 1280):
                for theme in ("light", "dark"):
                    context = browser.new_context(viewport={"width": width, "height": 860},
                                                  color_scheme=theme)
                    context.route(re.compile(r"^https?://"), only_local)
                    page = context.new_page()
                    page.goto(base + "/de", wait_until="domcontentloaded")
                    hero = page.get_by_role("link", name="Messewelt betreten")
                    expect(hero).to_be_visible(timeout=60000)
                    expect(page.get_by_role("link", name="Messepass & Gewinnspiel")).to_be_visible()
                    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                    if os.environ.get("WORLD_SCREENSHOTS"):
                        dest = Path(os.environ["WORLD_SCREENSHOTS"])
                        dest.mkdir(parents=True, exist_ok=True)
                        page.locator("section[aria-labelledby=world-preview-title]").screenshot(path=dest / f"home-{width}-{theme}.png")
                    hero.click()
                    expect(page).to_have_url(re.compile(r"/de/messewelt$"))
                    # Kein Zwischenmenü: sofort im Spiel, zuerst die Figur.
                    expect(page.locator("iframe")).to_have_attribute("src", re.compile(r"rundgang-das-k/index.html\?termin=" + DAS_K + r"&sprache=de&welt=1$"))
                    game = page.frame_locator("iframe")
                    expect(game.get_by_role("dialog", name="Meine Legetrick-Figur")).to_be_visible(timeout=60000)
                    if os.environ.get("WORLD_SCREENSHOTS"):
                        page.wait_for_timeout(600)
                        page.screenshot(path=dest / f"figur-{width}-{theme}.png")
                    game.get_by_role("button", name="Weiter", exact=True).click()
                    # Dann die Map-Auswahl: eine spielbare, geplante nur als „Bald“.
                    expect(game.get_by_role("heading", name="Wohin?")).to_be_visible()
                    expect(game.locator(".welt-bald")).to_have_count(1)
                    expect(game.locator(".welt-bald")).to_contain_text("Filderhalle")
                    expect(game.locator(".welt-bald")).to_have_attribute("href", f"/de/termine/{FILDER}")
                    expect(game.locator(".welt-offen")).to_have_count(1)
                    expect(game.get_by_text("Nicht öffentlich")).to_have_count(0)
                    assert game.locator("html").evaluate("e => e.scrollWidth <= innerWidth")
                    if os.environ.get("WORLD_SCREENSHOTS"):
                        page.wait_for_timeout(600)
                        page.screenshot(path=dest / f"world-{width}-{theme}.png")
                    if width == 390 and theme == "light":
                        game.locator("#explore").click()
                        expect(game.locator("#play-screen")).to_be_visible()
                        # Auf dem Handy nur Symbole, aber mit Namen für die Vorlesefunktion.
                        expect(game.get_by_role("button", name="Karte", exact=True)).to_be_visible()
                        assert game.locator("#menu-button .tool-text").evaluate("e => e.offsetWidth") <= 1
                        for id in ("camera-mode", "fast-button", "zoom-button"):
                            expect(game.locator("#" + id)).to_have_accessible_name(re.compile(r"\w"))
                        game.get_by_role("button", name="Menü", exact=True).click()
                        game.get_by_role("button", name="Map wechseln").click()
                        expect(game.get_by_role("heading", name="Wohin?")).to_be_visible()
                        page.get_by_role("link", name="Zur Startseite").click()
                        expect(page).to_have_url(re.compile("/de/?$"))
                        page.goto(base + f"/de/termine/{DAS_K}/rundgang?stand=1", wait_until="domcontentloaded")
                        expect(page.get_by_role("link", name="Zurück zum Hallenplan")).to_be_visible()
                        # Stand-Direktlink: Figur, dann ohne Map-Auswahl direkt in die Halle.
                        expect(game.locator("#avatar-target")).to_have_text("Ziel: Stand 1", timeout=60000)
                        game.get_by_role("button", name="Los geht’s", exact=True).click()
                        expect(game.locator("#play-screen")).to_be_visible()
                    context.close()
            page = browser.new_page(viewport={"width": 390, "height": 800})
            page.route(re.compile(r"^https?://"), only_local)
            page.goto(base + "/en/messewelt", wait_until="domcontentloaded")
            game = page.frame_locator("iframe")
            game.get_by_role("button", name="Next", exact=True).click(timeout=60000)
            expect(game.get_by_role("heading", name="Where to?")).to_be_visible()
            expect(game.locator(".welt-bald")).to_contain_text("Soon")
            game.locator("#explore").click()
            expect(game.get_by_role("button", name="Map", exact=True)).to_be_visible()
            expect(game.get_by_role("button", name="Menu", exact=True)).to_be_visible()
            browser.close()
        print("WORLD: guest + mobile/desktop + light/dark + EN + event filtering + return links OK")
    finally:
        app.terminate()
        try:
            app.wait(timeout=10)
        except subprocess.TimeoutExpired:
            app.kill()
            app.wait()
        fixture.shutdown()


if __name__ == "__main__":
    run()
