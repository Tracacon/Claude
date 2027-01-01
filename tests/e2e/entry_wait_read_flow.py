"""Real mobile guest status page + local synthetic Supabase, no real tickets.

Run the fixture with: python tests/e2e/entry_wait_read_flow.py --mock 54321
Then start the local app pointing to that mock, and run:
python tests/e2e/entry_wait_read_flow.py http://127.0.0.1:3005
"""
import os
import re
import sys
from secrets import token_hex

EVENT = "00000000-0000-4000-8000-00000000e001"
# Synthetic identifiers match the format of a private code, not any real credential.
CODE = "0123456789ABCDEF12345678"
OTHER = "1123456789ABCDEF12345678"

if sys.argv[1] == "--mock":
    from staff_waitlist_mock import StaffHandler, ThreadingHTTPServer, now_iso

    class ReadHandler(StaffHandler):
        def rpc_inner(self, name, data):
            if name == "entry_wait_status":
                if data["p_action"] != "read" or data["p_event"] != EVENT or data["p_rehearsal"]:
                    return self.send(200, {"error": "invalid"})
                if data["p_code"] == CODE and data["p_source"] == "entry":
                    return self.send(200, dict(status="called", persons=2, paid=False, **{"from": 7, "to": 8},
                        ready=2, admitted=0, deskNumber=None, source="door", checked=False,
                        scanCode=token_hex(16).upper(), notify=False, at=now_iso()))
                if data["p_code"] == OTHER and data["p_source"] == "desk":
                    return self.send(200, dict(status="paused", persons=1, paid=True, **{"from": 10, "to": 10},
                        ready=0, admitted=0, deskNumber=1, source="cash", checked=False,
                        scanCode=token_hex(16).upper(), notify=False, at=now_iso()))
                return self.send(200, {"error": "invalid"})
            return super().rpc_inner(name, data)

    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[2])), ReadHandler).serve_forever()
    sys.exit()

from playwright.sync_api import expect, sync_playwright
base = sys.argv[1]
with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"),
            args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--renderer-process-limit=2"]) as browser:
        for lane, private, query, expected in (("entry", CODE, "", "E 7–8"), ("desk", OTHER, "?vonKasse=1", "E 10")):
            ctx = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            ctx.add_init_script(f"localStorage.setItem('tc.{lane}.wait.{EVENT}.false','{private}');")
            guest = ctx.new_page()
            reads = []
            guest.on("request", lambda req: reads.append(req) if "/api/entry-wait/" in req.url else None)
            guest.goto(base + f"/de/einlass/{EVENT}" + query, wait_until="domcontentloaded")
            panel = guest.get_by_test_id("entry-wait-guest")
            expect(panel).to_contain_text(expected, timeout=30000)
            expect(panel.locator("code")).to_have_text(re.compile(r"TRACACON:E:[A-F0-9]{32}"))
            assert private not in guest.url
            assert reads
            # A transient network failure keeps the known E number visible.
            guest.route("**/api/entry-wait/**", lambda route: route.fulfill(status=429,
                content_type="application/json", body='{"error":"unavailable"}'))
            guest.evaluate("window.dispatchEvent(new Event('pageshow'))")
            expect(panel).to_contain_text(expected)
            expect(panel).to_contain_text(re.compile("offline|Verbindung", re.I), timeout=20000)
            guest.unroute("**/api/entry-wait/**")
            guest.evaluate("window.dispatchEvent(new Event('pageshow'))")
            expect(panel.locator("code")).to_have_text(re.compile(r"TRACACON:E:[A-F0-9]{32}"), timeout=20000)
            guest.reload(wait_until="domcontentloaded")
            expect(panel).to_contain_text(expected, timeout=30000)
            for req in reads:
                assert req.method == "POST" and req.url == base + f"/api/entry-wait/{EVENT}"
                assert req.post_data_json == {"rehearsal": False, "source": lane, "code": private}
                assert "next-action" not in req.headers
                assert private not in req.url
            ctx.close()
        print("OK: anonymous mobile E and paid K→E, private read-only requests, 429 recovery, reload")
