"""Public first contact, new browser; exercise only local mocks, no real scans."""
import os, re, sys
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright
base = sys.argv[1]
assert urlsplit(base).hostname in {"localhost", "127.0.0.1"}
chrome = os.environ.get("CHROME_PATH", "/usr/bin/chromium")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=chrome,args=["--no-sandbox","--disable-gpu"])
    for locale, width, scans, age, heading in [
        ("de", 320, "10 Gratis-Scans ohne Konto", "Konto ab 16 Jahren", "Was ist deine Karte wert?"),
        ("de", 390, "10 Gratis-Scans ohne Konto", "Konto ab 16 Jahren", "Was ist deine Karte wert?"),
        ("en", 1280, "10 free scans without an account", "Accounts are for ages 16 and up", "What is your card worth?"),
    ]:
        with browser.new_context(viewport={"width":width,"height":844},locale=locale) as ctx:
            page=ctx.new_page()
            page.goto(f"{base}/{locale}",timeout=120000)
            hero=page.get_by_test_id("guest-start")
            expect(hero).to_be_visible(timeout=30000)
            expect(hero.get_by_text(scans,exact=True)).to_be_visible()
            expect(hero.get_by_text(age,exact=False)).to_be_visible()
            for id in ["guest-scan-entry","guest-event-entry","guest-market-entry"]:
                button=hero.get_by_test_id(id)
                expect(button).to_be_visible()
                box=button.bounding_box()
                assert box["height"]>=44 and box["y"]+box["height"] < 844, (width,id,box)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            if width==390: page.screenshot(path="/tmp/first-contact-start.png")
            hero.get_by_test_id("guest-scan-entry").click()
            expect(page.get_by_role("heading",name=heading)).to_be_visible(timeout=30000)
            expect(page.get_by_test_id("guest-left")).to_contain_text("10")
            assert not page.locator("video").count()
            if width==390: page.screenshot(path="/tmp/first-contact-scan.png")
            page.goto(f"{base}/{locale}")
            hero.get_by_test_id("guest-market-entry").click()
            expect(page).to_have_url(re.compile(rf"/{locale}/marktplatz"))
            print(f"PASS {locale} {width}px")
