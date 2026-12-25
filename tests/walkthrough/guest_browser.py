"""Guest vs account: actual browser controls on local mocked worker only."""
import os, sys
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright
base = sys.argv[1]
assert urlsplit(base).hostname in {"localhost", "127.0.0.1"}
chrome = os.environ.get("CHROME_PATH", "/usr/bin/chromium")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=chrome,args=["--no-sandbox","--disable-gpu","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    for width, account in [(390, None), (1280, "member")]:
        with browser.new_context(viewport={"width":width,"height":844}) as ctx:
            if account: ctx.add_cookies([{"name":"tour-fixture","value":account,"url":base}])
            page=ctx.new_page()
            errors=[]
            page.on("pageerror",lambda e: errors.append(str(e)))
            page.goto(base+"/event")
            page.get_by_role("link",name="Messe in 3D erkunden").click()
            frame=page.frame_locator("iframe")
            frame.get_by_role("button",name="Meine Figur").click()
            dlg=frame.get_by_role("dialog",name="Meine Legetrick-Figur")
            expect(dlg).to_be_visible(timeout=20000)
            if account:
                expect(dlg.get_by_role("checkbox",name="Ich erlaube die Auswertung",exact=False)).to_be_visible(timeout=10000)
                expect(dlg.get_by_role("button",name="Foto auswählen")).to_be_disabled()
            else:
                expect(dlg.get_by_text("Für ein KI-Selfie brauchst du",exact=False)).to_be_visible(timeout=10000)
                expect(dlg.get_by_role("button",name="Foto auswählen")).to_be_hidden()
                expect(dlg.locator("#avatar-fields")).to_be_visible()
            dlg.get_by_role("button",name="Figur übernehmen").click()
            expect(frame.get_by_text("1 im Rundgang",exact=True)).to_be_visible(timeout=30000)
            if account:
                expect(frame.locator("#probe-compact")).to_be_visible()
                frame.locator("#probe-compact").click()
                expect(frame.locator("#probe-message")).to_be_enabled()
            else:
                expect(frame.locator("#probe-compact")).to_be_hidden()
                expect(frame.locator("#probe-log")).to_be_hidden()
                expect(frame.locator("#probe-message")).to_be_disabled()
                assert frame.locator("#map-button").is_visible()
            assert not errors,errors
            print(f"PASS {width}px account={bool(account)}: play available, chat and photo access correct")
