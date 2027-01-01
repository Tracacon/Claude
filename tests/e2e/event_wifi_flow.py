"""Loopback-only real Next event route, guest/public data and mobile copy controls."""
import os, json, socket, subprocess, threading, time
from http.server import ThreadingHTTPServer
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
from visitor_event_navigation_flow import Fixture, DAS_K, OTHER, app_port, assert_mobile_width

class WifiFixture(Fixture):
    def do_POST(self):
        if urlparse(self.path).path.endswith("/event_wifi_read"):
            args=json.loads(self.rfile.read(int(self.headers.get("Content-Length","0"))) or b"{}")
            data=[]
            if args["p_event"]==DAS_K:
                data=[{"audience":"guest"}]
                if args.get("p_credentials"):
                    data=[{"audience":"guest","ssid":"Fixture-Guest","password":"Fixture-Public-Only"}]
            return self.send_json(data)
        return super().do_POST()

def run():
    fixture=ThreadingHTTPServer(("127.0.0.1",0),WifiFixture)
    threading.Thread(target=fixture.serve_forever,daemon=True).start()
    port=app_port()
    base=f"http://localhost:{port}"
    env=dict(os.environ,NEXT_PUBLIC_SUPABASE_URL=f"http://127.0.0.1:{fixture.server_port}",
             NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="test",SUPABASE_SECRET_KEY="test",
             NEXT_TELEMETRY_DISABLED="1")
    env.pop("ODOO_API_KEY",None)
    app=subprocess.Popen(["node_modules/.bin/next","dev","--webpack","--hostname","127.0.0.1","-p",str(port)],env=env)
    try:
        for _ in range(120):
            try:
                with socket.create_connection(("127.0.0.1",port),timeout=.25): break
            except OSError: time.sleep(.25)
            if app.poll() is not None: raise RuntimeError("Next exited before listening")
        else: raise TimeoutError("Next did not listen")
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"),args=["--no-sandbox","--disable-dev-shm-usage"])
            for width in (320,390):
                context=browser.new_context(viewport={"width":width,"height":700},permissions=["clipboard-read","clipboard-write"])
                context.route("**/*",lambda route: route.continue_() if urlparse(route.request.url).hostname in ("localhost","127.0.0.1") else route.abort())
                page=context.new_page()
                response=page.goto(f"{base}/de/termine/{DAS_K}",wait_until="domcontentloaded",timeout=120000)
                assert "Fixture-Public-Only" not in response.text()
                page.wait_for_load_state("networkidle",timeout=60000)
                expect(page.get_by_role("button",name="WLAN",exact=False)).to_be_visible(timeout=60000)
                page.get_by_role("button",name="WLAN",exact=False).click()
                expect(page.get_by_text("Fixture-Guest",exact=True)).to_be_visible(timeout=60000)
                expect(page.get_by_text("Fixture-Public-Only",exact=True)).to_be_visible()
                expect(page.get_by_text("Team-WLAN",exact=True)).to_have_count(0)
                expect(page.get_by_text("Händler-WLAN",exact=True)).to_have_count(0)
                assert_mobile_width(page)
                page.get_by_role("button",name="Passwort: Kopieren").click()
                expect(page.get_by_role("button",name="Passwort: Kopieren")).to_contain_text("Kopiert")
                assert page.evaluate("navigator.clipboard.readText()")=="Fixture-Public-Only"
                page.goto(f"{base}/de/termine/{OTHER}",wait_until="domcontentloaded")
                expect(page.get_by_role("button",name="WLAN",exact=False)).to_have_count(0)
                context.close()
                print(f"PASS: {width}px")
            browser.close()
    finally:
        app.terminate()
        try: app.wait(timeout=10)
        except subprocess.TimeoutExpired: app.kill()
        fixture.shutdown()
if __name__=="__main__":run()
