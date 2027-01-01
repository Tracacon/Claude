"""Public DAS K Hallenplan in a local read-only fixture; no production traffic."""
import os,re,socket,subprocess,threading,time
from http.server import ThreadingHTTPServer
from urllib.parse import urlparse
from playwright.sync_api import expect,sync_playwright
from visitor_event_navigation_flow import Fixture,DAS_K,app_port,assert_mobile_width

def run():
    fixture=ThreadingHTTPServer(("127.0.0.1",0),Fixture)
    threading.Thread(target=fixture.serve_forever,daemon=True).start()
    port=app_port(); base=f"http://localhost:{port}"
    env=dict(os.environ,NEXT_PUBLIC_SUPABASE_URL=f"http://127.0.0.1:{fixture.server_port}",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="test",SUPABASE_SECRET_KEY="test",EVENT_PASS_ENABLED="true",RUNDGANG_TEST="1",NEXT_TELEMETRY_DISABLED="1")
    env.pop("ODOO_API_KEY",None)
    app=subprocess.Popen(["node_modules/.bin/next","dev","--hostname","127.0.0.1","-p",str(port)],env=env)
    try:
        for i in range(120):
            try:
                with socket.create_connection(("127.0.0.1",port),timeout=.25):break
            except OSError:time.sleep(.25)
            if app.poll() is not None:raise RuntimeError("Next exited")
        else:raise TimeoutError("Next did not listen")
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"),args=["--no-sandbox","--disable-dev-shm-usage"])
            for width,height in [(320,700),(390,844),(1280,900)]:
                ctx=browser.new_context(viewport={"width":width,"height":height},is_mobile=width<500,has_touch=width<500,device_scale_factor=1)
                ctx.route(re.compile(r"^https?://"),lambda r:r.continue_() if urlparse(r.request.url).netloc==f"localhost:{port}" else r.abort())
                page=ctx.new_page()
                page.goto(base+f"/de/termine/{DAS_K}#hallenplan",wait_until="networkidle",timeout=120000)
                plan=page.locator("#hallenplan")
                search=plan.get_by_role("searchbox",name="Händler oder Stand suchen")
                expect(search).to_be_visible(timeout=60000)
                expect(plan.locator("[data-stand-chip]")).to_have_count(45)
                assert_mobile_width(page)
                search.fill("CardToon"); expect(plan.locator("[data-stand-chip]")).to_have_count(1)
                expect(plan.get_by_role("status")).to_have_text("1 Stand gefunden")
                chip=plan.locator("[data-stand-chip='31']")
                chip.scroll_into_view_if_needed(); before=page.evaluate("window.scrollY"); chip.click()
                card=plan.locator("[data-stand-karte='31']")
                expect(card.get_by_role("heading",name="CardToon")).to_be_visible()
                expect(card.get_by_text("Stand 7 · 8 Tische")).to_be_visible()
                assert abs(page.evaluate("window.scrollY")-before)<10,"selection moved document"
                expect(card.get_by_role("button",name="Im Plan zeigen")).to_be_visible()
                card.get_by_role("button",name="Im Plan zeigen").click()
                pane=plan.locator("[data-floor-map]")
                badge=pane.locator("[data-stand-schild='31'] > circle").first
                assert badge.bounding_box()["width"]>=44
                assert pane.locator("svg").bounding_box()["width"]>=2100
                print("map",width,pane.evaluate("(el)=>({x:el.scrollLeft,y:el.scrollTop,w:el.clientWidth,sw:el.scrollWidth,svg:el.querySelector('svg').clientWidth,overflow:getComputedStyle(el).overflow})"),flush=True)
                page.wait_for_function("document.querySelector('[data-floor-map]').scrollLeft>0",timeout=5000)
                assert_mobile_width(page)
                plan.get_by_role("button",name="Gesamt",exact=True).click()
                expect(plan.get_by_role("button",name="Karte verkleinern")).to_be_disabled()
                assert pane.locator("svg").bounding_box()["width"]<=pane.bounding_box()["width"]
                plan.get_by_role("button",name="Karte vergrößern").click()
                assert pane.locator("svg").bounding_box()["width"]>=1260
                # Query uses public stand number; 28 maps to internal key 42.
                search.fill("Stand 28")
                expect(plan.locator("[data-stand-chip]")).to_have_count(1)
                plan.locator("[data-stand-chip='42']").click()
                expect(plan.locator("[data-stand-karte='42']")).to_contain_text("Stand 28")
                search.fill("nicht vorhanden")
                expect(plan.get_by_role("status")).to_have_text("Kein Stand gefunden")
                expect(plan.locator("[data-stand-chip]")).to_have_count(0)
                plan.get_by_role("button",name="Löschen",exact=True).click()
                expect(plan.locator("[data-stand-chip]")).to_have_count(45)
                # Existing deep links retain their internal ID, not public number.
                page.goto(base+f"/de/termine/{DAS_K}?stand=42#hallenplan",wait_until="networkidle",timeout=120000)
                expect(plan.locator("[data-stand-karte='42']")).to_contain_text("Stand 28")
                assert_mobile_width(page)
                print(f"{width}px: 45 stands, search, zoom >=2100px, selected hit target >=44px, no document jump, internal link 42 -> public 28")
                ctx.close()
            browser.close()
    finally:
        app.terminate()
        try:app.wait(timeout=10)
        except subprocess.TimeoutExpired:app.kill()
        fixture.shutdown()
if __name__=="__main__":run()
