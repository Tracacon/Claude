"""Monitor am Eingang: Zeiten, Probe, Einlassstopp mit Uhr, Wartenummern, Halle voll. Start mit entry_desk_mock.py."""
import os
import re
import sys
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
shots = sys.argv[2] if len(sys.argv) > 2 else None

with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        ctx = browser.new_context(viewport={"width": 390, "height": 844})
        team = ctx.new_page()
        team.goto(base + "/de/registrieren")
        team.get_by_label("E-Mail-Adresse").fill("entry-test@example.com")
        team.get_by_label("Nickname").fill("ParkTeam")
        team.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
        team.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
        team.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
        team.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
        team.get_by_role("button", name="Konto erstellen").click()
        team.get_by_label("Bestätigungscode").fill("123456")
        team.get_by_role("button", name="Konto aktivieren").click()
        expect(team).to_have_url(re.compile(r"/de/profil$"))
        team.wait_for_load_state("networkidle")

        team.goto(base + "/de/termine")  # holt die Termine beim ersten Aufruf
        expect(team.get_by_text("Messe Kornwestheim").first).to_be_visible(timeout=15000)
        team.goto(base + "/de/team/einlass", wait_until="domcontentloaded")
        team.get_by_role("heading", name="Messe Kornwestheim").locator("..").get_by_role("link", name="Probe starten").click()
        team.get_by_text("Einlasszeiten für den Monitor").click(timeout=15000)
        team.get_by_label("Messe endet um").fill("13:00")
        team.get_by_role("button", name="Zeiten speichern").click()
        expect(team.get_by_text("Die Zeiten müssen nacheinander kommen.")).to_be_visible()
        team.get_by_label("Messe endet um").fill("17:00")
        team.get_by_role("button", name="Zeiten speichern").click()
        expect(team.get_by_text(re.compile("^Gespeichert"))).to_be_visible()
        if shots:
            team.screenshot(path=f"{shots}/park-team.png")
        assert team.evaluate("document.documentElement.scrollWidth") <= 390
        # Es gibt nur noch einen Monitor
        assert team.get_by_role("link", name=re.compile("[Mm]onitor.*öffnen")).count() == 1
        url = team.get_by_role("link", name="Monitoransicht öffnen").get_attribute("href")
        public = url.replace("&probe=1", "")
        assert "bildschirm=1" in public and "probe" not in public

        monitor = ctx.new_page()
        errors = []
        monitor.on("pageerror", lambda e: errors.append(str(e)))
        monitor.on("response", lambda r: r.status >= 400 and errors.append(f"{r.status} {r.url}"))
        monitor.set_viewport_size({"width": 1280, "height": 900})
        monitor.add_init_script("window.ton=[];const p=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){ton.push(this.src.split('/').pop());return p.call(this)}")
        monitor.goto(base + url)
        stage = monitor.locator(".tc-park")

        def shot(name, wait=1300):
            if shots:
                monitor.wait_for_timeout(wait)
                stage.screenshot(path=f"{shots}/park-{name}.png")

        def fits():
            """Alles auf der Tafel und der Karte muss hineinpassen."""
            over = monitor.evaluate("[...document.querySelectorAll('.tc-park-board>div,.tc-park-card b,.tc-park-card span,.tc-park h1')].filter(e=>e.scrollWidth>e.clientWidth+1||e.matches('div')&&e.scrollHeight>e.clientHeight+2).map(e=>e.className+e.textContent)")
            assert not over, over

        monitor.get_by_role("button", name="10 Minuten vor Beginn").click()
        expect(monitor.get_by_role("heading", name="Gleich geht’s los")).to_be_visible(timeout=15000)
        fits(); shot("vor")
        monitor.get_by_role("button", name="Ton an").click()
        monitor.get_by_role("button", name="Öffnung Early Access").click()
        expect(monitor.get_by_text("Early Access öffnet in")).to_be_visible(timeout=5000)
        shot("zahl")
        expect(monitor.get_by_role("heading", name="Early Access")).to_be_visible(timeout=15000)
        fits(); shot("early")
        monitor.get_by_role("button", name="Öffnung Regulärer Einlass").click()
        expect(monitor.get_by_text("Regulärer Einlass öffnet in")).to_be_visible(timeout=5000)
        expect(monitor.get_by_role("heading", name="Regulärer Einlass")).to_be_visible(timeout=15000)
        fits(); shot("regulaer")
        played = monitor.evaluate("ton")
        assert played[:2] == ["musik.mp3", "fanfare.mp3"] and played.count("fanfare.mp3") == 2, played

        # Halle voll in der Teamansicht schaltet den Monitor um
        team.bring_to_front()
        team.get_by_role("button", name="Halle voll", exact=False).click()
        expect(team.get_by_role("button", name="Freigabe prüfen")).to_be_visible(timeout=10000)
        monitor.bring_to_front()
        expect(monitor.get_by_role("heading", name="Booster-Pause")).to_be_visible(timeout=10000)
        assert "pause.mp3" in monitor.evaluate("ton")
        fits(); shot("pause")
        team.bring_to_front()
        team.get_by_role("button", name="Freigabe prüfen").click()
        team.get_by_role("button", name=re.compile("Plätze bestätigt")).click()
        monitor.bring_to_front()
        expect(monitor.get_by_role("heading", name="Regulärer Einlass")).to_be_visible(timeout=10000)

        # Einlassstopp mit Uhr und Wartenummern auf demselben Monitor
        monitor.get_by_role("button", name="Einlassstopp 15 Min.").click()
        timer = monitor.get_by_test_id("entry-timer")
        expect(timer).to_contain_text(re.compile(r"1[45]:\d\d"), timeout=10000)
        expect(monitor.get_by_text("Wartenummer beim Team abholen", exact=False)).to_be_visible()
        fits(); shot("stopp")
        monitor.get_by_role("button", name="5 Min. länger").click()
        expect(monitor.locator(".tc-entry-delta")).to_have_text("+5 Min.")
        expect(timer).to_contain_text(re.compile(r"(19|20):\d\d"), timeout=10000)
        monitor.get_by_role("button", name="5 Nummern ausgeben").click()
        monitor.get_by_role("button", name="Einlass öffnen").click()
        expect(monitor.get_by_role("heading", name="Einlass nach Nummern")).to_be_visible(timeout=10000)
        expect(monitor.get_by_alt_text("QR-Code zum Einlassstatus")).to_be_visible()
        fits(); shot("warten", 4600)
        monitor.get_by_role("button", name="Nächste 5 aufrufen").click()
        expect(monitor.get_by_role("heading", name="Nummern 1–5")).to_be_visible(timeout=10000)
        fits(); shot("nummern", 4600)
        team.bring_to_front()
        expect(team.get_by_text("5 vergeben", exact=False).first).to_be_visible(timeout=15000)
        monitor.bring_to_front()

        monitor.get_by_role("button", name="Öffnung Late Access").click()
        expect(monitor.get_by_text("Late Access", exact=True).first).to_be_visible(timeout=20000)
        fits(); shot("late", 4600)

        # Verbindung weg kurz vor der Öffnung: nichts ankündigen. Danach gilt sofort die Sperre des Teams.
        monitor.get_by_role("button", name="Öffnung Regulärer Einlass").click()
        monitor.get_by_role("button", name="Zurücksetzen").click()
        status = re.compile(r"/status\?")
        monitor.route(status, lambda route: route.abort())
        monitor.wait_for_timeout(3000)
        before = monitor.evaluate("ton.length")
        monitor.get_by_role("button", name="Öffnung Regulärer Einlass").click()
        expect(monitor.get_by_role("heading", name="Bitte auf das Team achten")).to_be_visible(timeout=5000)
        fits(); shot("verbindung")
        expect(monitor.get_by_test_id("park-clock")).to_have_text("11:00 Uhr", timeout=15000)
        expect(monitor.get_by_role("heading", name="Bitte auf das Team achten")).to_be_visible()
        assert monitor.get_by_text("öffnet in").count() == 0 and monitor.evaluate("ton.length") == before
        team.bring_to_front()
        team.get_by_role("button", name="Halle voll", exact=False).click()
        expect(team.get_by_role("button", name="Freigabe prüfen")).to_be_visible(timeout=10000)
        monitor.bring_to_front()
        monitor.unroute(status)
        expect(monitor.get_by_role("heading", name="Booster-Pause")).to_be_visible(timeout=10000)
        assert "fanfare.mp3" not in monitor.evaluate(f"ton.slice({before})")
        # Eine Sperre bleibt auch nach dem geplanten Ende stehen
        monitor.get_by_role("button", name="Messe-Ende").click()
        expect(monitor.get_by_test_id("park-clock")).to_have_text("17:00 Uhr", timeout=10000)
        expect(monitor.get_by_role("heading", name="Booster-Pause")).to_be_visible()
        monitor.get_by_role("button", name="Einlass öffnen").click()
        expect(monitor.get_by_role("heading", name="Bis bald!")).to_be_visible(timeout=10000)
        fits(); shot("ende")
        assert not errors, errors

        # Öffentlich, ohne Anmeldung, ohne Probeknöpfe
        guest = browser.new_page(viewport={"width": 1280, "height": 720})
        guest.goto(base + public)
        expect(guest.locator(".tc-park-board h1")).to_be_visible(timeout=15000)
        assert guest.get_by_text(re.compile("[Aa]usprobieren:")).count() == 0
        guest.goto(base + public.replace("/de/", "/en/"))
        expect(guest.get_by_role("button", name="Sound on")).to_be_visible(timeout=15000)
        if shots:
            guest.wait_for_timeout(1300)
            guest.screenshot(path=f"{shots}/park-gast.png")
        print("ok", played)
