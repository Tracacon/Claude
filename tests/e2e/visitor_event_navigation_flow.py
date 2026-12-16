"""Public event journeys against the real Next app and local, read-only Supabase fixtures.

Run from repository root with installed npm deps, Python Playwright, and Chromium:
CHROME_PATH=/path/to/chrome python3 tests/e2e/visitor_event_navigation_flow.py
"""
import json
import os
import re
import socket
import subprocess
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright


DAS_K = "c770cd6b-d38a-4269-ab29-d157e2c71f03"
OTHER = "00000000-0000-4000-8000-000000000008"


def event(id, name, odoo_id):
    return {
        "id": id, "name": name, "slug": f"test-{odoo_id}", "subtitle": "Pokémon und TCG",
        "starts_at": "2027-01-03T10:00:00+01:00", "ends_at": "2027-01-03T18:00:00+01:00",
        "timezone": "Europe/Berlin", "city": "Kornwestheim", "venue": "DAS K",
        "address": "Stuttgarter Straße 65, 70806 Kornwestheim", "listing_count": 0, "checkin_count": 0,
        "dealer_count": 0, "checked_in": False, "checkin_open": False, "is_past": False, "published": True,
        "website_url": f"https://www.tracacon.de/event/messe-{odoo_id}/register",
        "ticket_url": "https://www.eventim.de/fixture-ticket", "details": {},
    }


EVENTS = {DAS_K: event(DAS_K, "New Year Cardshow – Test", 9),
          OTHER: event(OTHER, "Zweiter Termin – Test", 8)}


class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send_json(self, payload):
        encoded = json.dumps(payload).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/rest/v1/event_pass_ops":
            self.send_json({"source_event_id": DAS_K})
        else:
            self.send_json([])

    def do_POST(self):
        args = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))) or b"{}")
        rpc = urlparse(self.path).path.rsplit("/", 1)[-1]
        if rpc == "list_events":
            self.send_json([] if args.get("p_past") else list(EVENTS.values()))
        elif rpc == "get_event":
            self.send_json(EVENTS.get(args.get("p_id")))
        elif rpc == "dealer_challenge_board":
            self.send_json(None)
        else:
            self.send_json([])


def app_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def assert_mobile_width(page):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")


def run():
    fixture = ThreadingHTTPServer(("127.0.0.1", 0), Fixture)
    threading.Thread(target=fixture.serve_forever, daemon=True).start()
    port = app_port()
    base = f"http://127.0.0.1:{port}"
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
                raise RuntimeError("Next dev exited before listening")
        else:
            raise TimeoutError("Next dev did not listen")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox", "--disable-dev-shm-usage"])
            context = browser.new_context(**{**pw.devices["iPhone 13"], "viewport": {"width": 320, "height": 700}})
            def local_requests(route):
                url = urlparse(route.request.url)
                if url.netloc != f"127.0.0.1:{port}":
                    route.abort()
                    return
                if url.path == "/rundgang-das-k/index.html":
                    response = route.fetch()
                    headers = {**response.headers, "x-frame-options": "SAMEORIGIN",
                               "content-security-policy": "frame-ancestors 'self'"}
                    route.fulfill(response=response, headers=headers)
                else:
                    route.continue_()
            context.route(re.compile(r"^https?://"), local_requests)
            page = context.new_page()
            page.goto(base + "/de/termine", wait_until="domcontentloaded")
            expect(page.get_by_role("heading", name="Termine", exact=True)).to_be_visible(timeout=60000)
            page.get_by_role("link", name=re.compile("New Year Cardshow")).click()
            expect(page.get_by_role("heading", name=EVENTS[DAS_K]["name"])).to_be_visible(timeout=60000)
            expect(page.get_by_role("link", name="Tickets bei EVENTIM")).to_have_attribute("href", EVENTS[DAS_K]["ticket_url"])
            expect(page.get_by_role("link", name="In Kalender eintragen")).not_to_be_visible()
            page.get_by_text("Weitere Optionen", exact=True).click()
            expect(page.get_by_role("link", name="In Kalender eintragen")).to_be_visible()
            page.get_by_role("link", name="Hallenplan & Händler").click()
            expect(page).to_have_url(re.compile(r"#hallenplan$"))
            expect(page.get_by_role("heading", name="Hallenplan & Händler")).to_be_visible()
            assert_mobile_width(page)

            page.get_by_role("link", name="Messe in 3D erkunden").first.click()
            expect(page.locator("iframe[title='Gemeinsamer 3D-Rundgang im DAS K']")).to_be_visible(timeout=60000)
            expect(page.frame_locator("iframe").get_by_role("button", name="Gemeinsam starten")).to_be_visible()
            page.get_by_role("link", name="Zurück zum Hallenplan").click()
            expect(page).to_have_url(re.compile(r"#hallenplan$"))

            page.get_by_role("link", name="Dein Messepass").click()
            expect(page.get_by_role("heading", name=EVENTS[DAS_K]["name"])).to_be_visible(timeout=60000)
            expect(page.get_by_role("link", name="Messe in 3D erkunden").first).to_be_visible()
            assert_mobile_width(page)
            page.get_by_role("link", name="Event-Infos").click()
            expect(page).to_have_url(base + f"/de/termine/{DAS_K}")

            page.get_by_role("link", name="Alle Termine").first.click()
            page.get_by_role("link", name=re.compile("Zweiter Termin")).click()
            expect(page.get_by_role("heading", name=EVENTS[OTHER]["name"])).to_be_visible()
            expect(page.get_by_role("link", name="Dein Messepass")).to_have_count(0)
            expect(page.get_by_role("link", name="Messe in 3D erkunden")).to_have_count(0)
            assert_mobile_width(page)

            page.goto(base + f"/en/termine/{DAS_K}")
            expect(page.get_by_text("More options", exact=True)).to_be_visible()
            assert_mobile_width(page)
            browser.close()
        print("Visitor event navigation passed: mobile DE/EN, calendar, hall plan, 3D return, linked pass, unrelated event.")
    finally:
        app.terminate()
        app.wait(timeout=15)
        fixture.shutdown()


if __name__ == "__main__":
    run()
