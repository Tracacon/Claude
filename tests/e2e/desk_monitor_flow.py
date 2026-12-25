"""Besuchermonitor der Tageskasse in allen Zuständen mit nachgestellten Daten. Start mit kasse_mock.py."""
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
shots = sys.argv[2] if len(sys.argv) > 2 else None


def iso(timestamp):
    return datetime.fromtimestamp(timestamp, timezone.utc).isoformat()


with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        page = browser.new_page(viewport={"width": 1280, "height": 720})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(base + "/de/termine")
        event = page.get_by_role("link", name=re.compile("Messe Kornwestheim")).first.get_attribute("href").rsplit("/", 1)[-1]
        empty = dict(stopUntil=None, initialSeconds=0, adjustmentMinutes=0, revision=1, closed=False, cashManaged=True,
                     cashCurrent=None, hasQueue=False, calledThrough=0, lastCallFrom=0)
        state = {}
        page.route(re.compile(rf"/api/einlass/{event}\?"), lambda r: r.fulfill(content_type="application/json",
                   body=json.dumps({"state": state and dict(state, serverNow=iso(time.time()))})))
        cases = [
            ("offen", {}, "Tageskasse offen"),
            ("kunde", dict(cashCurrent=128, hasQueue=True, calledThrough=128), "Nummer K 128"),
            ("letzter", dict(cashCurrent=7, calledThrough=7), "Nummer K 7"),
            ("bedient", dict(hasQueue=True, calledThrough=12), "Tageskasse offen"),
            ("warten", dict(hasQueue=True), "Nummer abwarten"),
            ("block", dict(cashManaged=False, hasQueue=True, calledThrough=120, lastCallFrom=101), "Nummern K 101–120"),
            ("stopp", dict(cashManaged=False, stopUntil=iso(time.time() + 900), initialSeconds=900, hasQueue=True), "Booster-Pause"),
            ("zu", dict(closed=True), "Kasse geschlossen"),
            ("zu-nummern", dict(closed=True, cashManaged=False), "Kasse geschlossen"),
        ]
        for lang in ("de", "en"):
            state = dict(empty)
            page.goto(f"{base}/{lang}/einlass/{event}?bildschirm=1&tageskasse=1")
            for name, change, title in cases:
                state = dict(empty) | change
                if lang == "de":
                    expect(page.locator(".tc-desk h1")).to_have_text(title, timeout=8000)
                page.wait_for_timeout(3300)
                over = page.evaluate("[...document.querySelectorAll('.tc-park-board>div,.tc-desk h1,.tc-park-strip')].filter(e=>e.scrollWidth>e.clientWidth+2||e.matches('div')&&e.scrollHeight>e.clientHeight+3).map(e=>e.className+e.textContent)")
                errors.extend(f"{lang} {name}: {text}" for text in over)
                if shots and lang == "de":
                    page.mouse.move(5, 5)
                    page.evaluate("document.querySelector('.tc-monitor-bar').style.display='none'")
                    page.screenshot(path=f"{shots}/kasse-{name}.png")
        assert not errors, errors
print("Kassenmonitor: alle Zustände deutsch und englisch, nichts läuft über.")
