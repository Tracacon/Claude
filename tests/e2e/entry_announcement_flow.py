"""Browserprobe der echten Einlassmonitor-Seite mit isoliertem Status und Web-Speech-Testdoppel.

Start mit entry_desk_mock.py; keine echten Konten, Tickets, Datenbank oder Lautsprecher.
"""
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
state = {"serverNow": "", "stopUntil": None, "initialSeconds": 0, "adjustmentMinutes": 0,
         "revision": 1, "hasQueue": False, "calledThrough": 0, "lastCallFrom": 0}
def iso(dt=None):
    return (dt or datetime.now(timezone.utc)).isoformat()

with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        ctx = browser.new_context(viewport={"width": 1280, "height": 720})
        team = ctx.new_page()
        team.goto(base + "/de/registrieren")
        team.get_by_label("E-Mail-Adresse").fill("entry-speech-test@example.com")
        team.get_by_label("Nickname").fill("SpeechTeam")
        team.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
        team.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
        team.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
        team.get_by_role("button", name="Konto erstellen").click()
        team.get_by_label("Bestätigungscode").fill("123456")
        team.get_by_role("button", name="Konto aktivieren").click()
        expect(team).to_have_url(re.compile(r"/de/profil$"))
        team.goto(base + "/de/termine")
        expect(team.get_by_text("Messe Kornwestheim").first).to_be_visible(timeout=15000)
        team.goto(base + "/de/team/einlass")
        link = team.get_by_role("heading", name="Messe Kornwestheim").locator("..").get_by_role("link", name="Probe starten")
        href = link.get_attribute("href")
        event = re.search(r"/einlass/([0-9a-f-]{36})", href).group(1)
        # Der bestehende DB-Mock kennt das neuere Remote-Monitor-RPC noch nicht.
        # Die Browsergrenze wird hier gezielt nachgebildet; die DB-Regeln bleiben separate Tests.
        ctx.route(re.compile(r"/api/einlass/[^/]+/monitor\?"), lambda route: route.fulfill(json={
            "handoff": None, "notice": False, "sound": True, "volume": 80,
            "connected": True, "full": False, "offline": False}))
        ctx.route(re.compile(r"/api/einlass/[^/]+/zeiten$"), lambda route: route.fulfill(json={
            "times": {"early": "10:00", "regular": "11:00", "late": "14:00", "ends": "18:00"},
            "now": int(datetime.now(timezone.utc).replace(hour=11, minute=0, second=0).timestamp()*1000)}))
        offline = False
        def status(route):
            if offline:
                route.fulfill(status=503, json={"error":"fixture offline"})
            else:
                route.fulfill(json={"state": {**state, "serverNow": iso()}})
        ctx.route(re.compile(r"/de/einlass/[^/]+/status\?probe=1$"), status)
        ctx.route(re.compile(r"/de/einlass/[^/]+/status\?probe=1&tageskasse=1$"), lambda r: r.fulfill(json={"state": None}))
        ctx.add_init_script("""window.durchsagen=[]; window.ton=[];
          HTMLMediaElement.prototype.play=function(){ton.push(this.src.split('/').pop());if(!this.src.endsWith("/musik.mp3"))setTimeout(()=>this.dispatchEvent(new Event("ended")),100);return Promise.resolve()};
          Object.defineProperty(window,"speechSynthesis",{value:{
            getVoices:()=>[],cancel:()=>{},speak:u=>{durchsagen.push(u.text);setTimeout(()=>u.onend?.(),100)}
          }});""")
        monitor = ctx.new_page()
        monitor.goto(base + f"/de/einlass/{event}?bildschirm=1&probe=1")
        expect(monitor.locator(".tc-park h1")).to_have_text("Regulärer Einlass", timeout=20000)
        expect(monitor.get_by_role("button", name="Testdurchsage")).to_be_enabled(timeout=10000)
        monitor.get_by_role("button", name="Testdurchsage").click()
        monitor.wait_for_function("durchsagen.some(t=>t.includes('Testdurchsage'))", timeout=10000)
        def wait_speech(fragment):
            monitor.wait_for_function("(x)=>durchsagen.some(t=>t.includes(x))", arg=fragment, timeout=10000)
        def change(**kwargs):
            state.update(kwargs); state["revision"] += 1
        monitor.wait_for_timeout(1000)
        change(pauseReason="spread", stopUntil=iso(datetime.now(timezone.utc)+timedelta(minutes=15)), initialSeconds=900)
        expect(monitor.locator(".tc-park h1")).to_have_text("Booster-Pause", timeout=10000)
        wait_speech("Besucher in der Halle verteilen")
        change(pauseReason="wardrobe")
        wait_speech("An der Garderobe")
        change(pauseReason="full")
        wait_speech("Halle ist momentan voll")
        change(pauseReason="short")
        wait_speech("Danke für eure Geduld")
        change(stopUntil=iso(datetime.now(timezone.utc)+timedelta(minutes=20)))
        wait_speech("Wartezeit wurde aktualisiert")
        change(capacityHold=True)
        wait_speech("bis zur Freigabe")
        change(capacityHold=False, stopUntil=None, hasQueue=True)
        wait_speech("Einlass wird fortgesetzt")
        wait_speech("Aufruf eurer Wartenummer")
        change(calledThrough=5, lastCallFrom=1)
        wait_speech("Wartenummern E 1 bis 5")
        count=monitor.evaluate("durchsagen.filter(t=>t.includes('Wartenummern E 1 bis 5')).length")
        monitor.wait_for_timeout(5200)
        assert count == 1 == monitor.evaluate("durchsagen.filter(t=>t.includes('Wartenummern E 1 bis 5')).length")
        change(paidCalling=[12])
        wait_speech("Tageskassen-Wartenummer K 12")
        offline=True
        monitor.wait_for_timeout(5000)
        assert not monitor.evaluate("durchsagen.some(t=>t.includes('Live-Anzeige ist gerade nicht verfügbar'))")
        change(calledThrough=7, lastCallFrom=7)
        offline=False
        wait_speech("Wartenummern E 6 bis 7")
        offline=True
        monitor.wait_for_function("durchsagen.some(t=>t.includes('Live-Anzeige ist gerade nicht verfügbar'))", timeout=60000)
        change(calledThrough=9, lastCallFrom=8)
        offline=False
        monitor.wait_for_timeout(6500)
        assert not monitor.evaluate("durchsagen.some(t=>t.includes('E 8 bis 9'))")
        change(closed=True)
        wait_speech("Einlass ist geschlossen")
        monitor.reload()
        expect(monitor.locator(".tc-park h1")).to_have_text("Kein Einlass mehr", timeout=15000)
        monitor.wait_for_timeout(4000)
        assert not monitor.evaluate("durchsagen.some(t=>t.includes('Einlass ist geschlossen'))")
        print("OK: 4 Pausengründe, Zeitkorrektur, manuell, Freigabe, Warteliste, Nummern, Kasse, Offline, Reload, Testdurchsage")
