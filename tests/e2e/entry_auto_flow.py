"""Einlass-Bildschirm und App mit nachgestellten Daten; SQL separat in tests/db/entry.test.ts."""
import json
import os
import re
import sys
import time
from datetime import datetime, timezone

from playwright.sync_api import expect, sync_playwright


def iso(timestamp):
    return datetime.fromtimestamp(timestamp, timezone.utc).isoformat()


with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        base = sys.argv[1]
        monitor = browser.new_page(viewport={"width": 1280, "height": 720})
        phone = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
        monitor.goto(base + "/de/termine")
        event = monitor.get_by_role("link", name=re.compile("Messe Kornwestheim")).first.get_attribute("href")
        event_id = event.rsplit("/", 1)[-1]
        entrance = base + f"/de/einlass/{event_id}"
        status_path = re.compile(rf"/api/einlass/{event_id}(?:\?.*)?$")
        deadline = time.time() + 120
        state = dict(stopUntil=iso(deadline), initialSeconds=120, adjustmentMinutes=0, revision=1,
                     closed=False, hasQueue=True, calledThrough=0, lastCallFrom=0)

        def reply(route):
            if "nummer=" in route.request.url:
                route.fulfill(json={"ready": state["calledThrough"] >= 42 and not state.get("closed", False)})
                return
            if not state["closed"] and state["revision"] == 2 and time.time() >= deadline:
                state.update(revision=3, calledThrough=50, lastCallFrom=1)
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps({"state": dict(state, serverNow=iso(time.time()))}))

        monitor.route(status_path, reply)
        phone.route(status_path, reply)
        monitor.goto(entrance + "?bildschirm=1")
        expect(monitor.get_by_role("heading", name="Einlassstopp")).to_be_visible(timeout=15000)
        monitor.get_by_role("button", name="Vollbild starten").click()
        expect(monitor.locator(".tc-entry-screen:fullscreen")).to_be_visible()
        phone.goto(entrance)
        phone.get_by_label("Meine Wartenummer").fill("42")
        phone.get_by_role("button", name="Nummer merken").click()
        phone.get_by_role("link", name="Zum Event in der App").click()
        expect(phone).to_have_url(re.compile("/de/termine/"))
        sheet = phone.get_by_role("dialog", name="Nummer 42, du bist dran!")
        expect(sheet).to_be_hidden()

        deadline = time.time() + 2.8
        state.update(stopUntil=iso(deadline), revision=2)
        expect(monitor.get_by_role("heading", name="Einlass", exact=True)).to_be_visible(timeout=15000)
        expect(monitor.get_by_text("Nummern 1–50: Bitte zum Eingang")).to_be_visible()
        expect(sheet).to_be_visible(timeout=15000)

        state.update(revision=4, calledThrough=70, lastCallFrom=51)
        expect(monitor.get_by_text("Nummern 51–70: Bitte zum Eingang")).to_be_visible(timeout=15000)
        state.update(revision=5, closed=True, stopUntil=None, hasQueue=False)
        expect(monitor.get_by_role("heading", name="Geschlossen")).to_be_visible(timeout=15000)
        expect(monitor.get_by_text("Kein Einlass mehr. Es tut uns leid.")).to_be_visible()
        expect(monitor.get_by_text("Nummern 51–70: Bitte zum Eingang")).to_have_count(0)
        expect(sheet).to_be_hidden(timeout=15000)
        phone.goto(entrance)
        expect(phone.get_by_text("Kein Einlass mehr. Es tut uns leid.")).to_be_visible()
        expect(phone.get_by_label("Meine Wartenummer")).to_have_count(0)

print("Vollbild und Handy: Start der ersten Gruppe, 51–70, Schließen und Aufruf ausblenden geprüft.")
