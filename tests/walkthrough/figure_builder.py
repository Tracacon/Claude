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
                page.get_by_role("button", name="Meine Figur").click()
                dialog=page.get_by_role("dialog",name="Meine Legetrick-Figur")
                manual=dialog.locator("#avatar-manual")
                if not manual.evaluate("(e) => e.open"):
                    manual.locator("summary").click()
                expect(dialog.get_by_role("button",name="Überrasch mich")).to_be_visible()
                expect(dialog.get_by_role("button",name="Hasi")).to_be_visible()
                # The standalone iframe uses the same primary brand palette as the app.
                assert dialog.evaluate("""e => {
                    const css = getComputedStyle(e);
                    return css.getPropertyValue('--studio-accent').trim()==='#5ce5e9'
                        && css.getPropertyValue('--studio-ink').trim()==='#120d17'
                        && css.getPropertyValue('--studio-paper').trim()==='#fbf8f3'
                        && getComputedStyle(e.querySelector('.avatar-creator-head')).backgroundColor==='rgb(0, 0, 0)'
                        && getComputedStyle(e.querySelector('#avatar-confirm')).backgroundColor==='rgb(92, 229, 233)';
                }"""), "TRACACON brand palette"
                initial=dialog.locator("#avatar-preview").evaluate("(e)=>e.toDataURL()")
                dialog.get_by_role("button",name="Hasi").click()
                expect(dialog.get_by_label("Kopfbedeckung",exact=True)).to_have_value("hasenohren")
                dialog.get_by_role("button",name="Körper",exact=True).click()
                expect(dialog.get_by_label("Körpergröße",exact=True)).to_have_value("klein")
                dialog.get_by_label("Körpergröße",exact=True).select_option("gross")
                dialog.get_by_label("Hautfarbe",exact=True).select_option("tief")
                dialog.get_by_role("button",name="Outfit",exact=True).click()
                expect(dialog.get_by_label("Muster",exact=True)).to_have_value("herz")
                dialog.get_by_label("Hose",exact=True).select_option("cargo")
                dialog.get_by_label("Schuhe",exact=True).select_option("clown")
                dialog.get_by_label("Schuhfarbe",exact=True).select_option("gelb")
                dialog.get_by_role("button",name="Extras",exact=True).click()
                dialog.get_by_label("Accessoire",exact=True).select_option("fluegel")
                dialog.get_by_label("Brille",exact=True).check()
                result=dialog.locator("#avatar-preview").evaluate("(e)=>e.toDataURL()")
                assert result!=initial, "different preview"
                assert dialog.evaluate("(e)=>e.scrollWidth<=e.clientWidth+1"), "dialog fits viewport"
                if os.environ.get("TOUR_SHOTS"):
                    page.screenshot(path=f"{os.environ['TOUR_SHOTS']}/figur-baukasten-{width}.png")
                dialog.get_by_role("button",name="Figur übernehmen").click()
                expect(dialog).not_to_be_visible()
                model=page.evaluate("ZusammenProbe.avatar()")
                assert model["hat"]=="hasenohren" and model["height"]=="gross" and model["skin"]=="tief"
                assert model["pants"]=="cargo" and model["shoes"]=="clown" and model["accessory"]=="fluegel" and model["glasses"]
                page.reload()
                assert page.evaluate("ZusammenProbe.avatar()")==model, "guest device keeps figure"
                page.get_by_role("button",name="Figur ändern").click()
                if not manual.evaluate("(e) => e.open"):
                    manual.locator("summary").click()
                dialog.get_by_role("button",name="Überrasch mich").click()
                dialog.get_by_role("button",name="Zurücksetzen").click()
                expect(dialog.get_by_label("Frisur",exact=True)).to_have_value("kurz")
                dialog.get_by_role("button",name="Abbrechen").click()
                assert page.evaluate("ZusammenProbe.avatar()")==model, "cancel leaves old figure intact"
                assert not any(method=="POST" and "/figur" in path for method,path in calls), "no photo/upload or saved-account write"
                assert not errors, errors
                print(f"PASS {width}px: presets, all categories, preview, confirm, device save and cancel")
        browser.close()
finally:
    server.shutdown()
