"""Local visual/interaction regression for the modular guest avatar. No real API."""
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from pathlib import Path
import os, threading
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[2] / "public"
server = ThreadingHTTPServer(("127.0.0.1", 0), partial(SimpleHTTPRequestHandler, directory=root))
threading.Thread(target=server.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{server.server_port}/rundgang-das-k/index.html"
chrome = os.environ.get("CHROMIUM") or os.environ.get("CHROME_PATH")
try:
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chrome, args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        for width, height in [(390, 844), (1280, 900)]:
            with browser.new_context(viewport={"width": width, "height": height}) as ctx:
                calls=[]
                def mock(route):
                    calls.append((route.request.method, route.request.url))
                    return route.fulfill(status=401)
                ctx.route("**/api/rundgang/**", mock)
                page=ctx.new_page()
                errors=[]
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(url)
                # Der erste Schritt ist immer die Figur, ohne einen weiteren Knopf.
                dialog=page.get_by_role("dialog",name="Meine Legetrick-Figur")
                expect(dialog).to_be_visible()
                expect(dialog.get_by_role("button",name="Abbrechen")).to_be_hidden()
                tab=lambda name: dialog.locator(".builder-tab",has_text=name).click()
                pick=lambda name: dialog.get_by_role("button",name=name,exact=True).click()
                chosen=lambda name: expect(dialog.get_by_role("button",name=name,exact=True)).to_have_attribute("aria-pressed","true")
                initial=dialog.locator("#avatar-preview").evaluate("(e)=>e.toDataURL()")
                pick("Look: Hasi")
                tab("Hut"); chosen("Kopfbedeckung: Hasenohren")
                tab("Körper"); chosen("Körpergröße: Klein")
                pick("Körpergröße: Groß"); pick("Hautfarbe: Dunkel")
                tab("Oberteil"); chosen("Muster: Herz")
                tab("Hose"); pick("Hose: Cargohose")
                tab("Schuhe"); pick("Schuhe: Clownschuhe"); pick("Schuhfarbe: Gelb")
                tab("Extras"); pick("Accessoire: Flügel"); pick("Brille")
                result=dialog.locator("#avatar-preview").evaluate("(e)=>e.toDataURL()")
                assert result!=initial, "different preview"
                assert dialog.evaluate("(e)=>e.scrollWidth<=e.clientWidth+1"), "dialog fits viewport"
                assert dialog.locator("#avatar-confirm").evaluate("e=>e.getBoundingClientRect().bottom<=innerHeight"), "next stays in view"
                if os.environ.get("TOUR_SHOTS"):
                    page.screenshot(path=f"{os.environ['TOUR_SHOTS']}/figur-baukasten-{width}.png")
                dialog.get_by_role("button",name="Los geht’s").click()
                expect(dialog).not_to_be_visible()
                model=page.evaluate("ZusammenProbe.avatar()")
                assert model["hat"]=="hasenohren" and model["height"]=="gross" and model["skin"]=="tief"
                assert model["pants"]=="cargo" and model["shoes"]=="clown" and model["accessory"]=="fluegel" and model["glasses"]
                page.reload()
                assert page.evaluate("ZusammenProbe.avatar()")==model, "guest device keeps figure"
                expect(dialog).to_be_visible()
                dialog.get_by_role("button",name="Zufall").click()
                tab("Look"); pick("Look: Standard")
                tab("Haare"); chosen("Frisur: Kurz")
                # Ohne „Weiter“ bleibt die alte Figur. Danach steht die Map-Auswahl da.
                page.keyboard.press("Escape")
                expect(page.get_by_role("heading",name="Wohin?")).to_be_visible()
                assert page.evaluate("ZusammenProbe.avatar()")==model, "cancel leaves old figure intact"
                page.locator("#explore").click()
                page.locator("#menu-button").click()
                page.get_by_role("button",name="Figur ändern").click()
                tab("Hut"); pick("Kopfbedeckung: Krone")
                dialog.get_by_role("button",name="Fertig").click()
                expect(page.locator("#play-screen")).to_be_visible()
                assert page.evaluate("ZusammenProbe.avatar().hat")=="krone", "change while playing"
                assert not any(method=="POST" and "/figur" in path for method,path in calls), "no photo/upload or saved-account write"
                assert not errors, errors
                print(f"PASS {width}px: presets, all categories, preview, confirm, device save and cancel")
        browser.close()
finally:
    server.shutdown()
