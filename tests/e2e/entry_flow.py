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
        status_path = re.compile(rf"/api/einlass/{event_id}(?:\?.*)?$")
        state = dict(stopUntil=iso(time.time() + 60 * 60), initialSeconds=3600, adjustmentMinutes=0,
                     revision=1, hasQueue=True, calledThrough=0, lastCallFrom=0)

        def reply(route):
            if "nummer=" in route.request.url:
                route.fulfill(json={"ready": state["calledThrough"] >= 42 and not state.get("closed", False)})
                return
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps({"state": dict(state, serverNow=iso(time.time()))}))

        screen.route(status_path, reply)
        screen.goto(guest_entry + "?bildschirm=1")
        expect(screen.get_by_role("heading", name="Einlassstopp")).to_be_visible(timeout=15000)
        expect(screen.get_by_test_id("entry-timer")).to_contain_text(re.compile(r"59:\d\d|01:00:00"))
        screen.get_by_role("button", name="Vollbild starten").click()
        expect(screen.locator(".tc-entry-screen:fullscreen")).to_be_visible()
        expect(screen.get_by_role("button", name="Vollbild starten")).to_be_hidden()

        timer = screen.get_by_test_id("entry-timer")
        track = screen.locator(".tc-entry-track")
        mascot = screen.locator(".tc-entry-mascot")
        door = screen.locator(".tc-entry-door")
        assert mascot.bounding_box()["x"] < track.bounding_box()["x"]
        assert door.bounding_box()["x"] > track.bounding_box()["x"] + .93 * track.bounding_box()["width"]
        assert "rgb(133, 13, 33)" in screen.locator(".tc-entry-track-fill").evaluate("(el) => getComputedStyle(el).backgroundImage")

        state.update(stopUntil=iso(time.time() + 55 * 60), adjustmentMinutes=0, revision=2)
        expect(timer).to_contain_text(re.compile(r"5[45]:\d\d"))
        before = mascot.bounding_box()["x"]

        def correction(minutes, remaining, revision, intermediate):
            screen.evaluate("""() => {
                window.entryFrames = [];
                window.entryObserver?.disconnect();
                window.entryObserver = new MutationObserver(() => {
                    const value = document.querySelector('[data-testid="entry-timer"]')?.textContent;
                    if (value && value !== window.entryFrames.at(-1)) window.entryFrames.push(value);
                });
                window.entryObserver.observe(document.querySelector('.tc-entry-clock-slot'),
                    {subtree:true, childList:true, characterData:true});
            }""")
            state.update(stopUntil=iso(time.time() + remaining * 60), adjustmentMinutes=minutes, revision=revision)
            delta = screen.locator(".tc-entry-delta")
            expect(delta).to_have_text(f"{'−' if minutes < 0 else '+'}{abs(minutes)} Min.", timeout=15000)
            assert delta.evaluate("(el) => getComputedStyle(el).fontSize") == timer.evaluate("(el) => getComputedStyle(el).fontSize")
            expect(timer).to_contain_text(re.compile(fr"^(?:{remaining-1}|{remaining}):\d\d$"))
            expect(delta).to_have_count(0)
            frames = screen.evaluate("window.entryFrames")
            assert len(frames) >= 8 and any(intermediate(int(v.split(':')[0])) for v in frames), frames

        correction(-20, 35, 3, lambda m: 38 < m < 53)
        assert mascot.bounding_box()["x"] > before
        # Set the baseline to 18, then add 20: must count up to 38 without showing green.
        state.update(stopUntil=iso(time.time() + 18 * 60), adjustmentMinutes=0, revision=4)
        expect(timer).to_contain_text(re.compile(r"1[78]:\d\d"))
        before = mascot.bounding_box()["x"]
        correction(20, 38, 5, lambda m: 20 < m < 35)
        assert mascot.bounding_box()["x"] < before
        expect(track).to_have_attribute("data-finished", "false")
        assert 0 < float(timer.evaluate("(el) => el.style.getPropertyValue('--entry-hue')")) < 35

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

        state.update(stopUntil="9999-12-31T00:00:00Z", capacityHold=True, revision=6)
        expect(screen.get_by_text(re.compile("Bitte warte auf die Freigabe"))).to_be_visible(timeout=12000)
        expect(timer).to_be_hidden()
        expect(track).to_be_hidden()
        expect(screen.get_by_role("heading", name="Einlassstopp")).to_be_visible()
        state.update(capacityHold=False, stopUntil=iso(time.time() + 2.8), adjustmentMinutes=0, revision=7)
        expect(screen.get_by_role("heading", name="Einlass nach Nummern")).to_be_visible(timeout=12000)
        expect(track).to_have_attribute("data-finished", "true")
        assert mascot.bounding_box()["x"] > track.bounding_box()["x"] + .90 * track.bounding_box()["width"]
        expect(screen.get_by_text("Bitte auf den Aufruf deiner Nummer warten.")).to_be_visible()
        expect(guest.get_by_role("dialog")).to_be_hidden()

        state.update(calledThrough=60, lastCallFrom=31, revision=7)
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
print("Monitor-Vollbild, Links-nach-rechts-Farbstrahl, animierte −20/+20, Grün erst bei null und App-Aufruf geprüft.")
