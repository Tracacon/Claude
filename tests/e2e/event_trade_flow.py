"""Mobile/desktop UI smoke test with local fixtures only. No real accounts or raffle data.

CHROME_PATH=/usr/bin/chromium python3 tests/e2e/event_trade_flow.py
"""
import json
import os
import re
import secrets
import socket
import subprocess
import threading
import time
from http.server import ThreadingHTTPServer
from urllib.parse import urlparse

from playwright.sync_api import expect, sync_playwright

import mock_supabase as supa
from visitor_event_navigation_flow import app_port, event


EVENT = "356265da-a72c-4000-8000-000000000001"
ANNA = "356265da-a72c-4000-8000-000000000002"
BEN = "356265da-a72c-4000-8000-000000000003"
CHAT = "356265da-a72c-4000-8000-000000000004"
CODE = "a" * 24
FIXTURE_PASSWORD = secrets.token_urlsafe(24)
people = set()
opens = []
supa.events[EVENT] = {**event(EVENT, "Testmesse", 5531), "starts_at": supa.odoo_time(-1).replace(" ", "T") + "Z",
                      "ends_at": supa.odoo_time(2).replace(" ", "T") + "Z"}
supa.checkin_codes[EVENT] = CODE
for user_id, nick in ((ANNA, "AnnaTrade"), (BEN, "BenTrade")):
    email = f"{nick.lower()}@example.invalid"
    supa.users[email] = {"id": user_id, "email": email, "confirmed": True, "role": "authenticated", "password": FIXTURE_PASSWORD}
    supa.profiles[user_id] = {"id": user_id, "nickname": nick, "role": "member", "profile_visibility": "public", "locale": "de", "avatar_id": None}


class Fixture(supa.Handler):
    def do_POST(self):
        rpc = urlparse(self.path).path.rsplit("/", 1)[-1]
        if rpc == "touch_presence":
            self.body()
            return self.send(204)
        if rpc not in ("event_trade_roster", "event_trade_set_presence", "event_trade_open_chat"):
            return super().do_POST()
        user = self.me()
        args = self.body()
        user_id = user and user["id"]
        checked = (args.get("p_event"), user_id) in supa.checkins
        if not user_id:
            return self.send(403, {"code": "42501"})
        if rpc == "event_trade_roster":
            if not checked:
                return self.send(200, {"status": "checkin"})
            rows = [{"id": uid, "nickname": supa.profiles[uid]["nickname"]} for uid in people if uid != user_id]
            return self.send(200, {"status": "ready", "people": rows,
                                   "available_until": supa.odoo_time(1) if user_id in people else None})
        if rpc == "event_trade_set_presence":
            if not checked:
                return self.send(200, "checkin")
            if args.get("p_visible") is True:
                people.add(user_id)
                return self.send(200, "ready")
            if args.get("p_visible") is False:
                people.discard(user_id)
                return self.send(200, "withdrawn")
            return self.send(400, {"message": "unexpected toggle"})
        target = args.get("p_target")
        if not checked or target not in people or target == user_id:
            return self.send(403, {"code": "42501"})
        opens.append((user_id, target))
        supa.conversations[CHAT] = {"id": CHAT, "listing_id": None, "listing_title": "", "seller_id": target,
                                    "buyer_id": user_id, "last_message_at": None, "buyer_hidden_at": None,
                                    "seller_hidden_at": None, "buyer_last_read_at": None, "seller_last_read_at": None}
        return self.send(200, CHAT)


def run():
    fixture = ThreadingHTTPServer(("127.0.0.1", 0), Fixture)
    threading.Thread(target=fixture.serve_forever, daemon=True).start()
    port = app_port()
    base = f"http://127.0.0.1:{port}"
    env = dict(os.environ, NEXT_PUBLIC_SUPABASE_URL=f"http://127.0.0.1:{fixture.server_port}",
               NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="test", EVENT_PASS_ENABLED="false", NEXT_TELEMETRY_DISABLED="1")
    env.pop("ODOO_API_KEY", None)
    app = subprocess.Popen(["node_modules/.bin/next", "dev", "--hostname", "127.0.0.1", "-p", str(port)], env=env)
    try:
        until = time.monotonic() + 45
        while time.monotonic() < until:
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
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH", "/usr/bin/chromium"),
                                         args=["--no-sandbox", "--disable-dev-shm-usage"])
            route = base + f"/de/termine/{EVENT}/vor-ort"

            def new_page(id=None, width=320):
                context = browser.new_context(viewport={"width": width, "height": 760})
                context.route(re.compile(r"^https?://"), lambda route: route.continue_()
                              if urlparse(route.request.url).netloc in {f"127.0.0.1:{port}", f"127.0.0.1:{fixture.server_port}"}
                              else route.abort())
                if id:
                    user = {k: v for k, v in next(x for x in supa.users.values() if x["id"] == id).items() if k != "password"}
                    token = supa.make_jwt(user)
                    raw = json.dumps({"access_token": token, "expires_in": 3600, "expires_at": int(time.time()) + 3600,
                                      "refresh_token": "fixture-only", "user": user})
                    context.add_cookies([{"name": "sb-127-auth-token", "value": "base64-" + supa.b64(raw.encode()), "url": base}])
                return context.new_page()

            guest = new_page()
            guest.goto(route)
            expect(guest.get_by_role("heading", name="Vor Ort tauschen")).to_be_visible(timeout=60000)
            login = guest.get_by_role("link", name="Anmelden", exact=True).last
            expect(login).to_have_attribute("href", f"/de/weiter/tausch-{EVENT}")
            login.click()
            expect(guest).to_have_url(base + f"/de/anmelden?weiter=tausch-{EVENT}")
            assert any(c["name"] == "tc_weiter" and c["value"] == f"tausch-{EVENT}" for c in guest.context.cookies())
            expect(guest.get_by_role("heading", name="Wer möchte tauschen?")).to_have_count(0)
            assert guest.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
            guest.get_by_label("E-Mail-Adresse").fill("annatrade@example.invalid")
            guest.get_by_label("Passwort", exact=True).fill(FIXTURE_PASSWORD)
            guest.get_by_role("button", name="Anmelden", exact=True).click()
            expect(guest).to_have_url(route)
            anna = guest
            ben = new_page(BEN, 1280)
            anna.goto(route)
            expect(anna.get_by_text("Scanne vor Ort den Check-in-QR-Code", exact=False)).to_be_visible()
            for page in [anna, ben]:
                page.goto(base + f"/de/checkin/{CODE}")
                expect(page).to_have_url(re.compile(r"eingecheckt=neu"))
                page.goto(route)
                expect(page.get_by_text("Du bist nicht in der Tauschliste sichtbar.")).to_be_visible()

            ben.get_by_role("button", name="Mich als tauschbereit anzeigen").click()
            expect(ben.get_by_text("Du bist als tauschbereit sichtbar.")).to_be_visible()
            anna.reload()
            expect(anna.get_by_text("BenTrade", exact=True)).to_be_visible()
            expect(anna.locator('[aria-labelledby="trader-list"]').get_by_text("AnnaTrade", exact=True)).to_have_count(0)
            assert anna.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
            anna.get_by_role("button", name="Anschreiben: BenTrade").click()
            expect(anna).to_have_url(base + f"/de/nachrichten/{CHAT}", timeout=60000)
            expect(anna.get_by_role("heading", name="BenTrade")).to_be_visible()
            assert opens == [(ANNA, BEN)] and not supa.messages
            anna.goto(route)
            expect(anna.get_by_text("BenTrade", exact=True)).to_be_visible()
            ben.get_by_role("button", name="Mich ausblenden").click()
            expect(ben.get_by_text("Du bist nicht in der Tauschliste sichtbar.")).to_be_visible()
            # A stale roster must not open another chat after a person withdraws.
            anna.get_by_role("button", name="Anschreiben: BenTrade").click()
            expect(anna.get_by_text("Das hat gerade nicht geklappt.", exact=False)).to_be_visible()
            anna.reload()
            expect(anna.get_by_text("BenTrade", exact=True)).to_have_count(0)
            browser.close()
        print("PASS: authorized route, sign-in, QR check-in, explicit opt-in, chat, withdrawal, mobile and desktop")
    finally:
        app.terminate()
        app.wait(timeout=15)
        fixture.shutdown()


if __name__ == "__main__":
    run()
