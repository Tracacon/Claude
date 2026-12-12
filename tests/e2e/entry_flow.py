"""Live-Anzeige und App-Hinweis mit zwei Chromium-Fenstern und simulierten Statusabfragen."""
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3005"


def iso(timestamp):
    return datetime.fromtimestamp(timestamp, timezone.utc).isoformat()


with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        screen = browser.new_page(viewport={"width": 1280, "height": 720})
        screen.goto(base + "/de/termine")
        event = screen.get_by_role("link", name=re.compile("Messe Kornwestheim")).first
        href = event.get_attribute("href")
        event_id = href.rsplit("/", 1)[-1]
        guest_entry = base + f"/de/einlass/{event_id}"
        status_path = f"**/api/einlass/{event_id}"
        state = dict(stopUntil=iso(time.time() + 55 * 60), initialSeconds=3600, adjustmentMinutes=0,
                     revision=1, hasQueue=True, calledThrough=0, lastCallFrom=0)

        def reply(route):
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps({"state": dict(state, serverNow=iso(time.time()))}))

        screen.route(status_path, reply)
        screen.goto(guest_entry + "?bildschirm=1")
        expect(screen.get_by_role("heading", name="Einlassstopp")).to_be_visible(timeout=15000)
        expect(screen.get_by_test_id("entry-timer")).to_contain_text(re.compile(r"5[45]:\d\d"))
        screen.get_by_role("button", name="Vollbild starten").click()
        expect(screen.locator(".tc-entry-screen:fullscreen")).to_be_visible()
        expect(screen.get_by_role("button", name="Vollbild starten")).to_be_hidden()

        state.update(stopUntil=iso(time.time() + 35 * 60), adjustmentMinutes=-20, revision=2)
        expect(screen.get_by_role("status")).to_have_text("−20 Min.", timeout=15000)
        expect(screen.get_by_test_id("entry-timer")).to_contain_text(re.compile(r"3[45]:\d\d"))
        state.update(stopUntil=iso(time.time() + 45 * 60), adjustmentMinutes=10, revision=3)
        expect(screen.get_by_role("status")).to_have_text("+10 Min.", timeout=15000)

        guest = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        guest.route(status_path, reply)
        guest.goto(guest_entry)
        guest.get_by_label("Meine Wartenummer").fill("42")
        guest.get_by_role("button", name="Ton aktivieren").click()
        expect(guest.get_by_text("Ton ist für dieses App-Fenster an.")).to_be_visible()
        guest.get_by_role("button", name="Nummer merken").click()
        expect(guest.get_by_text("Gespeichert.", exact=False)).to_be_visible()
        guest.get_by_role("link", name="Zum Event in der App").click()
        expect(guest).to_have_url(re.compile("/de/termine/"))
        assert guest.evaluate("document.documentElement.scrollWidth <= innerWidth")

        state.update(stopUntil=iso(time.time() + 2.8), adjustmentMinutes=0, revision=4)
        expect(screen.get_by_role("heading", name="Einlass nach Nummern")).to_be_visible(timeout=12000)
        expect(screen.get_by_text("Bitte auf den Aufruf deiner Nummer warten.")).to_be_visible()
        expect(guest.get_by_role("dialog")).to_be_hidden()

        state.update(calledThrough=60, lastCallFrom=31, revision=5)
        expect(screen.get_by_text("Nummern 31–60: Bitte zum Eingang")).to_be_visible(timeout=12000)
        expect(screen.get_by_text("Aufgerufen bis einschließlich 60")).to_be_visible()
        call = guest.get_by_role("dialog", name="Nummer 42, du bist dran!")
        expect(call).to_be_visible(timeout=15000)
        call.get_by_role("button", name="Verstanden").click()
        expect(call).to_be_hidden()
        guest.goto(guest_entry)
        expect(guest.get_by_text("Nummern 31–60: Bitte zum Eingang")).to_be_visible()
        expect(guest.get_by_label("Meine Wartenummer")).to_have_value("42")
        expect(call).to_be_hidden()
print("Monitor-Vollbild, Korrekturen, automatische Grünphase, aktuelle Nummern und App-Aufruf geprüft.")
