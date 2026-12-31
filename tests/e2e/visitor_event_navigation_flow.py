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
STATIONS = ("fixtureqr1", "fixtureqr2")
ROUNDS = [
    {"id": "early-round", "bucket": "early", "opens_at": "2027-01-03T10:00:00+01:00",
     "cutoff_at": "2027-01-03T12:30:00+01:00", "starts_at": "2027-01-03T13:00:00+01:00",
     "ends_at": "2027-01-03T13:20:00+01:00", "revision": 0},
    {"id": "late-round", "bucket": "late", "opens_at": "2027-01-03T14:00:00+01:00",
     "cutoff_at": "2027-01-03T16:30:00+01:00", "starts_at": "2027-01-03T17:00:00+01:00",
     "ends_at": "2027-01-03T17:20:00+01:00", "revision": 0},
]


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
    linked = True
    visit = {}
    open_draw = True
    station_reads = []
    trade_feature = None
    trade_checks = []
    def log_message(self, *_):
        pass

    def send_json(self, payload, status=200):
        encoded = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/rest/v1/event_pass_ops":
            self.send_json({"source_event_id": DAS_K if self.linked else None, "live": self.linked})
        elif path == "/rest/v1/dealer_challenge_entries":
            self.send_json([{"id": "test-paused-entry"}] if "oldstamp2027" in self.path else [])
        elif path == "/rest/v1/event_pass_rounds":
            self.send_json(ROUNDS)
        elif path in ("/rest/v1/event_pass_tickets", "/rest/v1/event_pass_draws"):
            self.send_json(None)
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
        elif rpc == "event_trade_available":
            self.trade_checks.append(args["p_event"])
            if self.trade_feature is None:
                self.send_json({"code": "PGRST202", "message": "RPC absent before migration"}, status=404)
            else:
                self.send_json(self.trade_feature)
        elif rpc == "event_pass_station_scan":
            assert args["p_kind"] == "station"
            assert args["p_code"] in STATIONS
            visitor = args["p_hash"]
            if visitor is None:
                self.send_json({"status": "eligible"})
                return
            assert args.get("p_user") is None
            self.station_reads.append((args["p_code"], visitor))
            if visitor not in self.visit or self.visit[visitor]["number"] is None:
                self.visit[visitor] = ({"status": "ok", "event_id": DAS_K, "ticket_id": "test-ticket",
                                        "bucket": "early", "number": 123} if self.open_draw else
                                       {"status": "ok", "event_id": DAS_K, "ticket_id": None,
                                        "bucket": None, "number": None})
            self.send_json(self.visit[visitor])
        elif rpc == "event_pass_visit_state":
            self.send_json(self.visit.get(args.get("p_hash")))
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
                raise RuntimeError("Next dev exited before listening")
        else:
            raise TimeoutError("Next dev did not listen")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox", "--disable-dev-shm-usage"])
            context = browser.new_context(**{**pw.devices["iPhone 13"], "viewport": {"width": 320, "height": 700}})
            def local_requests(route):
                url = urlparse(route.request.url)
                if url.netloc != f"localhost:{port}":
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
            page.goto(base + "/de", wait_until="domcontentloaded")
            expect(page.get_by_role("link", name="Messepass & Gewinnspiel")).to_be_visible(timeout=60000)
            expect(page.get_by_text("Messepass · Check-in vor Ort")).to_be_in_viewport()
            assert_mobile_width(page)
            assert Fixture.station_reads == []

            page.goto(base + "/de/termine", wait_until="domcontentloaded")
            expect(page.get_by_role("heading", name="Termine", exact=True)).to_be_visible(timeout=60000)
            expect(page.get_by_role("link", name="Messepass & Gewinnspiel")).to_have_attribute("href", "/de/messepass")
            page.get_by_role("link", name=re.compile("New Year Cardshow")).click()
            expect(page.get_by_role("heading", name=EVENTS[DAS_K]["name"])).to_be_visible(timeout=60000)
            expect(page.get_by_role("link", name="Tickets bei EVENTIM")).to_have_attribute("href", EVENTS[DAS_K]["ticket_url"])
            expect(page.get_by_role("link", name="Vor Ort tauschen")).to_have_count(0)
            expect(page.locator("#haendler-challenge")).to_have_count(0)
            expect(page.get_by_role("link", name="Messepass & Gewinnspiel")).to_have_count(0)
            expect(page.get_by_text("QR-Code am Eingang", exact=False)).to_have_count(0)
            expect(page.get_by_role("link", name="In Kalender eintragen")).not_to_be_visible()
            page.get_by_text("Weitere Optionen", exact=True).click()
            expect(page.get_by_role("link", name="In Kalender eintragen")).to_be_visible()
            page.get_by_role("link", name="Hallenplan & Händler").click()
            expect(page).to_have_url(re.compile(r"#hallenplan$"))
            expect(page.get_by_role("heading", name="Hallenplan & Händler")).to_be_visible()
            assert_mobile_width(page)

            page.get_by_role("link", name="Messe in 3D erkunden").first.click()
            expect(page.locator("iframe[title='Gemeinsamer 3D-Rundgang im DAS K']")).to_be_visible(timeout=60000)
            expect(page.frame_locator("iframe").get_by_role("button", name="Los geht’s", exact=True)).to_be_visible(timeout=60000)
            expect(page.frame_locator("iframe").locator("#challenge-button")).to_be_hidden()
            page.get_by_role("link", name="Zurück zum Hallenplan").click()
            expect(page).to_have_url(re.compile(r"#hallenplan$"))

            expect(page.get_by_text("QR-Code am Eingang", exact=False)).to_have_count(0)
            Fixture.trade_feature = True
            # Existing opt-in pass remains reachable; no public NYCS detail promotion.
            page.goto(base + "/de/messepass")
            expect(page.get_by_role("heading", name=EVENTS[DAS_K]["name"])).to_be_visible(timeout=60000)
            expect(page.get_by_role("link", name="Messe in 3D erkunden").first).to_be_visible()
            expect(page.get_by_role("button", name="QR-Code scannen")).to_be_in_viewport()
            expect(page.get_by_text("Ohne Konto.", exact=False)).to_be_visible()
            expect(page.get_by_role("link", name="Konto erstellen & Fortschritt sichern")).to_have_count(0)
            expect(page.get_by_text("Deine Losnummer", exact=True)).to_have_count(0)
            expect(page.get_by_role("heading", name="Jetzt die Messe entdecken")).to_have_count(0)
            expect(page.get_by_role("link", name="Vor Ort tauschen")).to_have_count(0)
            assert Fixture.station_reads == []
            assert_mobile_width(page)

            # Old challenge QR must not trigger the digital visit/raffle flow.
            page.goto(base + "/de/qr/oldstamp2027")
            expect(page).to_have_url(base + "/de/stationen?fehler=station_closed")
            assert Fixture.station_reads == []

            # These are artificial station paths on the local server, not real QR codes.
            Fixture.open_draw = False
            Fixture.trade_feature = None
            page.goto(base + f"/de/qr/{STATIONS[0]}")
            expect(page).to_have_url(base + "/de/messepass")
            expect(page.get_by_text("Du bist eingecheckt!")).to_be_visible()
            expect(page.get_by_text("hast aber noch kein Los", exact=False)).to_be_visible()
            expect(page.get_by_role("link", name="Vor Ort tauschen")).to_have_count(0)
            Fixture.trade_feature = True
            page.reload()
            expect(page.get_by_role("link", name="Vor Ort tauschen")).to_have_attribute("href", f"/de/termine/{DAS_K}/vor-ort")
            expect(page.get_by_text("Deine Losnummer", exact=True)).to_have_count(0)

            Fixture.open_draw = True
            page.goto(base + f"/de/qr/{STATIONS[1]}")
            expect(page).to_have_url(base + "/de/messepass")
            expect(page.get_by_text("A-0123", exact=True)).to_be_visible()
            expect(page.get_by_text("Öffne dein Los zur Ziehung wieder auf diesem Gerät im selben Browser.")).to_be_visible()
            expect(page.get_by_role("link", name="Konto erstellen & Fortschritt sichern")).to_be_visible()
            expect(page.get_by_role("heading", name="Jetzt die Messe entdecken")).to_be_visible()
            expect(page.get_by_role("link", name="Karten auf dieser Messe entdecken")).to_have_attribute("href", f"/de/termine/{DAS_K}#mitbringen")
            expect(page.get_by_role("link", name="Kartenpreise scannen")).to_have_attribute("href", "/de/messepass/preis")
            expect(page.get_by_role("link", name="Vor Ort tauschen")).to_have_attribute("href", f"/de/termine/{DAS_K}/vor-ort")
            Fixture.trade_feature = False
            page.reload()
            expect(page.get_by_role("link", name="Vor Ort tauschen")).to_have_count(0)
            expect(page.get_by_text("A-0123", exact=True)).to_be_visible()
            Fixture.trade_feature = True
            assert len(Fixture.visit) == 1
            assert [code for code, _ in Fixture.station_reads] == list(STATIONS)
            page.reload()
            expect(page.get_by_text("A-0123", exact=True)).to_be_visible()
            assert_mobile_width(page)
            page.get_by_role("link", name="Kartenpreise scannen").click()
            expect(page).to_have_url(base + "/de/anmelden?weiter=preis")
            expect(page.get_by_text("Danach geht es direkt zum Preis-Check.", exact=False)).to_be_visible()
            page.goto(base + "/de/messepass")
            expect(page.get_by_text("A-0123", exact=True)).to_be_visible()
            # Der Hallenplan darf den Messepass nicht breiter machen als das Handy (sonst ist rechts alles abgeschnitten)
            assert page.evaluate("[...document.querySelectorAll('main section, main header')].every(e => e.getBoundingClientRect().right <= innerWidth)")
            page.get_by_role("link", name="Karten auf dieser Messe entdecken").click()
            expect(page).to_have_url(base + f"/de/termine/{DAS_K}#mitbringen")
            expect(page.get_by_role("heading", name="Das bringt die Community mit")).to_be_visible()

            page.get_by_role("link", name="Alle Termine").first.click()
            page.get_by_role("link", name=re.compile("Zweiter Termin")).click()
            expect(page.get_by_role("heading", name=EVENTS[OTHER]["name"])).to_be_visible()
            expect(page.get_by_role("link", name="Messepass & Gewinnspiel")).to_have_count(0)
            expect(page.get_by_role("link", name="Messe in 3D erkunden")).to_have_count(0)
            expect(page.get_by_role("link", name="Vor Ort tauschen")).to_have_count(0)
            assert_mobile_width(page)

            page.goto(base + f"/en/termine/{DAS_K}")
            expect(page.get_by_text("More options", exact=True)).to_be_visible()
            expect(page.get_by_role("link", name="Event pass & giveaway")).to_have_count(0)
            expect(page.get_by_role("link", name="Trade at the event")).to_have_attribute("href", f"/en/termine/{DAS_K}/vor-ort")
            assert_mobile_width(page)

            page.goto(base + f"/de/termine/{DAS_K}/haendler-challenge")
            expect(page.locator('input[name="event"]')).to_have_count(0)
            assert "/anmelden" not in page.url

            Fixture.linked = False
            checks_before_unlink = len(Fixture.trade_checks)
            page.goto(base + "/de")
            expect(page.get_by_role("link", name="Messepass & Gewinnspiel")).to_have_count(0)
            page.goto(base + "/de/termine")
            expect(page.get_by_role("link", name="Messepass & Gewinnspiel")).to_have_count(0)
            page.goto(base + f"/de/termine/{DAS_K}")
            expect(page.get_by_role("link", name="Messepass & Gewinnspiel")).to_have_count(0)
            expect(page.get_by_role("link", name="Vor Ort tauschen")).to_have_count(0)
            assert len(Fixture.trade_checks) == checks_before_unlink
            browser.close()
        print("Visitor event navigation passed: mobile DE/EN, calendar, hall plan, 3D return, linked and unlinked entry, guest receipt.")
    finally:
        app.terminate()
        app.wait(timeout=15)
        fixture.shutdown()


if __name__ == "__main__":
    run()
