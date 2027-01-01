"""Entry-console workspaces: real routes, mocked Supabase, responsive and full queue/monitor interaction."""
import os
import base64
import json
from datetime import datetime, timedelta, timezone
from urllib.request import Request, urlopen
from urllib.parse import urlparse
import re
import sys
from pathlib import Path
from secrets import token_urlsafe
from playwright.sync_api import expect, sync_playwright

# Generate an ephemeral password for the local test fixture; no real user credentials.
fixture_password = "Aa1!" + token_urlsafe(24)

base = sys.argv[1]
shots = Path(sys.argv[2]) if len(sys.argv) > 2 else None

# Optional faster setup: seed ONLY a loopback mock instead of repeating auth UI.
# Entrypoint, all controls and subsequent API calls are still exercised in Chromium.
def seed_mock(team, mock):
    assert urlparse(mock).hostname in ("127.0.0.1", "localhost") and urlparse(base).hostname in ("127.0.0.1", "localhost")
    def rpc(path, values, token=None):
        headers={"Content-Type":"application/json"}
        if token:
            headers["Authorization"]="Bearer "+token
        with urlopen(Request(mock+path, data=json.dumps(values).encode(),headers=headers),timeout=10) as r:
            return json.load(r)
    email="entry-compact-test@example.com"
    rpc("/auth/v1/signup",{"email":email,"password":fixture_password,"data":{"locale":"de"}})
    session=rpc("/auth/v1/verify",{"email":email,"token":"123456","type":"email"})
    token=session["access_token"]
    rpc("/rest/v1/rpc/complete_onboarding",{"p_nickname":"EntryCompact","p_confirm_age":True,"p_accept_terms":True},token)
    now=datetime.now(timezone.utc)
    rpc("/rest/v1/rpc/sync_events",{"p":{"since":now.isoformat(),"events":[{"odoo_id":8,"name":"Messe Kornwestheim","starts_at":(now+timedelta(days=1)).isoformat(),"ends_at":(now+timedelta(days=1,hours=7)).isoformat(),"timezone":"Europe/Berlin","venue":"Das K","city":"Kornwestheim","published":True}]}}, "sb_secret_test")
    event=rpc("/rest/v1/rpc/list_events",{"p_past":False,"p_limit":30},token)[0]["id"]
    # The mock predates the new paidWait field. Seed a fresh Eventim total and capacity,
    # then return the known zero paid entries in the mocked GET for a normal working view.
    rpc("/rest/v1/rpc/entry_hall_scan",{"p_event":event,"p_rehearsal":True,"p_scanned":350},token)
    rpc("/rest/v1/rpc/entry_hall_set",{"p_event":event,"p_rehearsal":True,"p_inside":350,"p_capacity":900},token)
    def hall_fixture(route):
        response=route.fetch()
        result=response.json()
        if "inside" in result:
            result["paidWait"]=0
        route.fulfill(response=response,json=result)
    team.route(re.compile(r"/api/einlass/[^/]+/team-state\?kind=hall"),hall_fixture)
    key="sb-"+urlparse(mock).hostname.split(".")[0]+"-auth-token"
    value="base64-"+base64.urlsafe_b64encode(json.dumps(session,separators=(",",":")).encode()).decode().rstrip("=")
    team.context.add_cookies([{"name":key,"value":value,"url":base}])
    team.goto(base+f"/de/team/einlass/{event}?probe=1",wait_until="domcontentloaded")

with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-webgl", "--in-process-gpu", "--no-zygote", "--single-process"]) as browser:
        team = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
        team.set_default_timeout(20000)
        if os.environ.get("ENTRY_TEST_MOCK"):
            seed_mock(team, os.environ["ENTRY_TEST_MOCK"])
        else:
            team.goto(base + "/de/registrieren")
            team.get_by_label("E-Mail-Adresse").fill("entry-compact-test@example.com")
            team.get_by_label("Nickname").fill("EntryCompact")
            team.get_by_label("Passwort", exact=True).fill(fixture_password)
            team.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
            team.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
            team.get_by_role("button", name="Konto erstellen").click()
            team.get_by_label("Bestätigungscode").fill("123456")
            team.get_by_role("button", name="Konto aktivieren").click()
            expect(team).to_have_url(re.compile(r"/de/profil$"), timeout=30000)
            team.goto(base + "/de/termine")
            team.goto(base + "/de/team/einlass")
            team.get_by_role("heading", name="Messe Kornwestheim").locator("..").get_by_role("link", name="Probe starten").click()

        gate = team.get_by_test_id("entry-gate")
        occupancy = team.get_by_test_id("entry-occupancy")
        workspaces = team.get_by_test_id("entry-workspace")
        queue = team.get_by_test_id("entry-panel-queue")
        monitor = team.get_by_test_id("entry-panel-monitor")
        expect(gate).to_be_visible()
        expect(occupancy.get_by_test_id("hall-inside")).to_be_visible(timeout=30000)
        expect(queue).to_be_visible()
        expect(gate.get_by_test_id("entry-mode")).not_to_contain_text("Live-Verbindung unterbrochen", timeout=30000)
        expect(monitor).to_be_hidden()

        def pane(name):
            workspaces.get_by_role("button", name=re.compile(f"^{name}")).click()
            expect(gate).to_be_visible()
            expect(occupancy).to_be_visible()

        def press(name, locator=team):
            locator.get_by_role("button", name=name, exact=True).click()

        for width, height in [(320, 720), (390, 844), (800, 900), (1280, 900)]:
            team.set_viewport_size({"width": width, "height": height})
            team.evaluate("document.getElementById('app-scroll').scrollTop=0; window.scrollTo(0,0)")
            assert team.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
            for name in ["Offen", "Pause", "Geschlossen"]:
                rect = gate.get_by_role("button", name=name, exact=True).bounding_box()
                assert rect["y"] + rect["height"] <= height, (width, name, rect)
                assert rect["height"] >= 44, (width, name, rect)
            if shots:
                team.screenshot(path=str(shots / f"entry-start-{width}.png"), full_page=(width>=768))
        team.set_viewport_size({"width":390,"height":844})
        expect(queue.get_by_role("link", name="Wartelisten-QR prüfen")).to_be_visible()
        expect(team.get_by_role("region", name="Ticket der Tageskasse prüfen")).to_have_count(0)
        # Ticket verification and physical entry stay distinct.
        expect(queue.get_by_text("Der Wartelisten-QR bestätigt nur den Warteplatz.", exact=False)).to_be_visible()
        pane("Monitor")
        expect(monitor.get_by_role("button", name="Monitor öffnen")).to_be_visible()
        monitor.get_by_text("Einlasszeiten für den Monitor").click()
        monitor.get_by_label("Messe endet um").fill("17:00")
        press("Zeiten speichern")
        expect(monitor.get_by_text(re.compile("^Gespeichert"))).to_be_visible()

        pane("Warteliste")
        press("Pause", gate)
        press("Einlasspause starten · 15 Min.", gate)
        expect(gate.get_by_test_id("entry-mode")).to_contain_text("Einlasspause")
        for value in (1, 2):
            press("Nächste Nummer ausgeben", queue)
            expect(queue.get_by_text(f"Nr. E {value}", exact=True)).to_be_visible()
        press("Offen", gate)
        # One pane switch never loses waiting numbers or current status.
        pane("Monitor")
        pane("Warteliste")
        press("Nummern E 1–2 aufrufen", queue)
        press("Ja, E 1–2 auf dem Monitor zeigen", queue)
        expect(queue.get_by_role("button", name="1", exact=True)).to_be_enabled()
        expect(queue.get_by_role("button", name="E 1 · Einlass bestätigen", exact=True)).to_be_enabled()
        if shots:
            for width,height in [(390,844),(1280,900)]:
                team.set_viewport_size({"width":width,"height":height})
                if width<768:
                    queue.get_by_role("button",name="E 1 · Einlass bestätigen",exact=True).scroll_into_view_if_needed()
                else:
                    team.evaluate("document.getElementById('app-scroll').scrollTop=0; window.scrollTo(0,0)")
                team.screenshot(path=str(shots/f"entry-call-{width}.png"),full_page=(width>=768))
        press("E 1 · Einlass bestätigen", queue)
        expect(queue.get_by_text("Nummer E 1 als eingelassen markiert.")).to_be_visible()
        expect(queue.get_by_role("button", name="1", exact=True)).to_have_count(0)
        expect(queue.get_by_role("button", name="2", exact=True)).to_be_enabled()
        # Clicking an explicitly selected chip is still possible.
        press("2", queue)
        press("E 2 · Nicht erschienen", queue)
        expect(queue.get_by_text("Nummer E 2 als nicht erschienen markiert.")).to_be_visible()
        pane("Monitor")
        expect(monitor.get_by_test_id("monitor-status")).to_be_visible()
        expect(monitor.locator(".tc-park-preview")).to_be_visible()
        press("Geschlossen", gate)
        expect(gate.get_by_role("alertdialog")).to_be_visible()
        press("Jetzt schließen und Aufruf stoppen", gate)
        expect(gate.get_by_test_id("entry-mode")).to_have_text("Einlass geschlossen")
        pane("Warteliste")
        assert team.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if shots:
            team.screenshot(path=str(shots / "entry-closed.png"), full_page=True)
        print("Entry compact: four viewports, primary controls above fold, isolated panes, issue/call/admit/no-show/close, monitor preview.")
