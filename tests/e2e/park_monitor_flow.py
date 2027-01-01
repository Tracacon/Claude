"""Steuerpult und Monitor am Eingang: Vorschau, Fensterverbindung, Einlassstopp, Wartenummern, Halle voll. Start mit entry_desk_mock.py."""
import os
import re
import sys
from secrets import token_urlsafe
from playwright.sync_api import expect, sync_playwright

# Generate an ephemeral password for the local test fixture; no real user credentials.
fixture_password = "Aa1!" + token_urlsafe(24)

base = sys.argv[1]
shots = sys.argv[2] if len(sys.argv) > 2 else None

with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as browser:
        ctx = browser.new_context(viewport={"width": 1280, "height": 900})
        ctx.route(re.compile(r"/api/einlass/[^/]+/monitor\?"), lambda route: route.fulfill(json={"error": "missing"}))
        team = ctx.new_page()
        team.goto(base + "/de/registrieren")
        team.get_by_label("E-Mail-Adresse").fill("entry-test@example.com")
        team.get_by_label("Nickname").fill("ParkTeam")
        team.get_by_label("Passwort", exact=True).fill(fixture_password)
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
        workspace = team.get_by_test_id("entry-workspace")
        def select(name):
            workspace.get_by_role("button", name=re.compile(f"^{name}")).click()
        select("Monitor")
        team.get_by_text("Einlasszeiten für den Monitor").click(timeout=15000)
        team.get_by_label("Messe endet um").fill("13:00")
        team.get_by_role("button", name="Zeiten speichern").click()
        expect(team.get_by_text("Die Zeiten müssen nacheinander kommen.")).to_be_visible()
        team.get_by_label("Messe endet um").fill("17:00")
        team.get_by_role("button", name="Zeiten speichern").click()
        expect(team.get_by_text(re.compile("^Gespeichert"))).to_be_visible()
        assert team.get_by_text("Gästeansicht").count() == 0 and team.get_by_text("Tageskasse live").count() == 0
        status = team.get_by_test_id("monitor-status")
        preview = team.locator(".tc-park-preview h1")
        expect(status).to_have_text("Kein Monitor offen")

        def look(name, width=1280, height=900):
            if shots:
                team.set_viewport_size({"width": width, "height": height})
                team.wait_for_timeout(700)
                team.screenshot(path=f"{shots}/menue-{name}.png", full_page=True)
                assert team.evaluate("document.documentElement.scrollWidth <= innerWidth")
                team.set_viewport_size({"width": 1280, "height": 900})
        look("start"); look("handy", 390, 844)

        errors = []
        ctx.add_init_script("""window.ton=[];window.durchsagen=[];
            const p=HTMLMediaElement.prototype.play;
            HTMLMediaElement.prototype.play=function(){ton.push(this.src.split('/').pop());return p.call(this)};
            Object.defineProperty(window,"speechSynthesis",{value:{
                getVoices:()=>[],cancel:()=>{},speak:u=>{durchsagen.push(u.text);setTimeout(()=>u.onend?.(),100)}
            }});""")
        with team.expect_popup() as popup:
            team.get_by_role("button", name="Monitor öffnen").click()
        monitor = popup.value
        monitor.on("pageerror", lambda e: errors.append(str(e)))
        monitor.on("response", lambda r: r.status >= 400 and errors.append(f"{r.status} {r.url}"))
        monitor.set_viewport_size({"width": 1280, "height": 720})
        stage = monitor.locator(".tc-park")
        # Die bewegte Szene läuft; die stehende Zeichnung ist nur der Ersatz ohne WebGL.
        expect(monitor.locator(".tc-park-figure img")).to_have_attribute("data-on", "false", timeout=20000)
        title = monitor.locator(".tc-park h1")
        expect(status).to_have_text("Monitor läuft", timeout=15000)
        public = monitor.url.replace(base, "").replace("&probe=1", "")

        def shot(name, wait=1300):
            if shots:
                monitor.wait_for_timeout(wait)
                stage.screenshot(path=f"{shots}/park-{name}.png")

        def fits():
            """Alles auf der Tafel und der Karte muss hineinpassen, auf dem Monitor und in der Vorschau."""
            for page in (monitor, team):
                over = page.evaluate("[...document.querySelectorAll('.tc-park-board>div,.tc-park-card b,.tc-park-card span,.tc-park-stage h1')].filter(e=>e.scrollWidth>e.clientWidth+2||e.matches('div')&&e.scrollHeight>e.clientHeight+3).map(e=>e.className+e.textContent)")
                assert not over, over

        def both(text, timeout=15000):
            """Monitor und Vorschau zeigen dasselbe."""
            expect(title).to_have_text(text, timeout=timeout)
            select("Monitor")
            expect(preview).to_have_text(text, timeout=8000)

        def press(name, **kw):
            if isinstance(name, str): kw.setdefault("exact", True)
            team.get_by_role("button", name=name, **kw).click()

        # Vollbild und Ton kommen aus dem Menü, auf dem Monitor gibt es nichts zu steuern
        assert monitor.get_by_role("button", name=re.compile("Halle voll|Öffnung|Nummern|Min")).count() == 0
        press("Vollbild auf dem Monitor")
        expect(monitor.locator(".tc-park:fullscreen")).to_be_visible(timeout=5000)
        expect(team.get_by_role("button", name="Vollbild auf dem Monitor")).to_be_hidden(timeout=5000)
        press("Ton an")
        monitor.wait_for_timeout(500)
        if team.get_by_text("Für den Ton einmal direkt").count():
            stage.click()
        expect(team.get_by_text("Für den Ton einmal direkt")).to_be_hidden(timeout=5000)

        # Eine Stunde vorher: große Uhr mit Tipps, zehn Minuten vorher die Uhr bildschirmfüllend
        press("1 Stunde vor Beginn")
        both("Early Access öffnet in")
        expect(monitor.locator(".tc-park-soon")).to_have_text(re.compile(r"^\d{1,2}:\d\d(:\d\d)?$"), timeout=5000)
        expect(monitor.locator(".tc-park-tips li")).to_have_count(2)
        fits(); shot("stunde")
        press("10 Minuten vor Beginn")
        expect(monitor.locator('.tc-park-last[data-long="true"]')).to_contain_text("Early Access öffnet in", timeout=5000)
        expect(monitor.locator(".tc-park-last b")).to_have_text(re.compile(r"^(10|9):\d\d$"))
        fits(); shot("vor")
        press("Öffnung Early Access")
        expect(monitor.get_by_text("Early Access öffnet in")).to_be_visible(timeout=5000)
        shot("zahl")
        both("Early Access")
        fits(); shot("early")
        press("Öffnung Regulärer Einlass")
        expect(monitor.get_by_text("Regulärer Einlass öffnet in")).to_be_visible(timeout=5000)
        both("Regulärer Einlass")
        fits(); shot("regulaer")
        played = monitor.evaluate("ton")
        assert "musik.mp3" in played and played.count("fanfare.mp3") == 2, played
        assert "fanfare.mp3" not in team.evaluate("window.ton ?? []")  # die Vorschau bleibt stumm

        press("Pause"); press("Bis zur Freigabe"); press("Pause starten · bis zur Freigabe")
        both("Booster-Pause")
        monitor.wait_for_function("durchsagen.some(t => t.includes('Halle ist momentan voll')) || durchsagen.some(t => t.includes('vorübergehend pausiert'))", timeout=10000)
        fits(); shot("pause"); look("voll")
        press("Offen")
        press(re.compile("Plätze bestätigt"))
        both("Regulärer Einlass")

        # Einlassstopp und Wartenummern: Schritt für Schritt im Menü, sofort auf dem Monitor
        press("Pause")
        press("Einlasspause starten · 15 Min.")
        timer = monitor.get_by_test_id("entry-timer")
        expect(timer).to_contain_text(re.compile(r"1[45]:\d\d"), timeout=10000)
        fits(); shot("stopp")
        press("5 Min. länger")
        expect(monitor.locator(".tc-entry-delta")).to_have_text("+5 Min.")
        expect(timer).to_contain_text(re.compile(r"(19|20):\d\d"), timeout=10000)
        monitor.wait_for_function("durchsagen.some(t => t.includes('Wartezeit wurde aktualisiert'))", timeout=10000)
        select("Warteliste")
        for number in range(1, 8):
            press("Nächste Nummer ausgeben")
            expect(team.get_by_text(f"Nr. E {number}", exact=True)).to_be_visible(timeout=8000)
        look("stopp"); look("stopp-handy", 390, 844)
        press("Offen")
        both("Einlass nach Nummern")
        fits(); shot("warten", 4600)
        select("Warteliste")
        press("Nummern E 1–5 aufrufen")
        press("Ja, E 1–5 auf dem Monitor zeigen")
        both("Nummern E 1–5")
        monitor.wait_for_function("durchsagen.some(t => t.includes('Wartenummern E 1 bis 5'))", timeout=10000)
        fits(); shot("nummern", 4600); look("nummern")
        select("Warteliste")
        team.get_by_role("button", name="3", exact=True).click()
        press("E 3 · Einlass bestätigen")
        expect(team.get_by_text("Nummer E 3 als eingelassen markiert.")).to_be_visible()

        # Hin und her im Menü: Der Monitor läuft weiter und wird jedes Mal wiedergefunden
        monitor.evaluate("window.derselbe = true")
        team.get_by_role("link", name="Tageskassen-Steuerung", exact=True).click()
        expect(team.get_by_role("heading", name="Tageskassen-Monitor")).to_be_visible(timeout=15000)
        expect(status).to_have_text("Kein Monitor offen")
        with team.expect_popup() as popup:
            press("Monitor öffnen")
        desk = popup.value
        desk.on("pageerror", lambda e: errors.append(str(e)))
        desk.set_viewport_size({"width": 1280, "height": 720})
        expect(status).to_have_text("Monitor läuft", timeout=15000)
        expect(desk.locator(".tc-desk h1")).to_be_visible(timeout=15000)
        expect(team.locator(".tc-park-preview .tc-desk h1")).to_have_text(desk.locator(".tc-desk h1").inner_text(), ignore_case=True)
        look("kasse"); look("kasse-handy", 390, 844)
        if shots:
            desk.screenshot(path=f"{shots}/park-kasse.png")
        team.get_by_role("link", name="Einlass", exact=True).click()
        select("Monitor")
        expect(status).to_have_text("Monitor läuft", timeout=15000)
        both("Nummern E 1–5")
        monitor.wait_for_function("durchsagen.some(t => t.includes('Wartenummern E 1 bis 5'))", timeout=10000)
        team.get_by_role("link", name="Termine", exact=True).first.click()  # ganz aus dem Menü hinaus
        expect(team).to_have_url(re.compile("/de/termine$"))
        team.go_back()
        select("Monitor")
        expect(status).to_have_text("Monitor läuft", timeout=15000)
        team.reload()
        select("Monitor")
        expect(status).to_have_text("Monitor läuft", timeout=15000)
        assert len(ctx.pages) == 3, [p.url for p in ctx.pages]  # keine zusätzlichen Fenster
        assert monitor.evaluate("window.derselbe")
        monitor.evaluate("document.exitFullscreen()")
        press("Vollbild auf dem Monitor")  # klappt auch nach dem Neuladen des Menüs
        expect(monitor.locator(".tc-park:fullscreen")).to_be_visible(timeout=5000)
        press("Öffnung Late Access")
        expect(monitor.get_by_text("Late Access", exact=True).first).to_be_visible(timeout=20000)
        fits(); shot("late", 4600)

        # Echter Einlass offen, Monitor zeigt noch die Probe: warnen und umschalten
        team.get_by_role("link", name="Zum echten Einlass").click()
        select("Monitor")
        expect(status).to_have_text("Monitor zeigt etwas anderes", timeout=15000)
        press("Monitor auf den echten Einlass umschalten")
        expect(monitor).to_have_url(re.compile(r"bildschirm=1$"), timeout=15000)
        expect(status).to_have_text("Monitor läuft", timeout=15000)
        team.get_by_role("link", name="Zur Probe").click()
        select("Monitor")
        press("Monitor auf diese Probe umschalten")
        expect(monitor).to_have_url(re.compile("probe=1"), timeout=15000)
        expect(status).to_have_text("Monitor läuft", timeout=15000)

        # Verbindung weg kurz vor der Öffnung: nichts ankündigen. Danach gilt sofort die Sperre des Teams.
        press("Uhr zurücksetzen")
        route = re.compile(r"/status\?")
        monitor.wait_for_timeout(2500)
        monitor.route(route, lambda r: r.abort())
        expect(status).to_have_text("Monitor ohne Internet", timeout=8000)
        before = monitor.evaluate("ton.length")
        press("Öffnung Regulärer Einlass")
        expect(title).to_have_text("Bitte auf das Team achten", timeout=5000)
        shot("verbindung")
        expect(monitor.get_by_test_id("park-clock")).to_have_text("11:00 Uhr", timeout=15000)
        expect(title).to_have_text("Bitte auf das Team achten")
        assert monitor.get_by_text("öffnet in").count() == 0 and "fanfare.mp3" not in monitor.evaluate(f"ton.slice({before})")
        press("Pause"); press("Bis zur Freigabe"); press("Pause starten · bis zur Freigabe")
        expect(team.get_by_test_id("entry-mode")).to_contain_text("Halle voll", timeout=10000)
        monitor.unroute(route)
        both("Booster-Pause")
        assert "fanfare.mp3" not in monitor.evaluate(f"ton.slice({before})")
        # Eine Sperre bleibt auch nach dem geplanten Ende stehen
        press("Messe-Ende")
        expect(monitor.get_by_test_id("park-clock")).to_have_text("17:00 Uhr", timeout=10000)
        expect(title).to_have_text("Booster-Pause")
        press("Offen")
        press(re.compile("Plätze bestätigt"))
        both("Bis bald!")
        fits(); shot("ende")
        press("Monitor schließen")
        expect(status).to_have_text("Kein Monitor offen", timeout=10000)
        assert monitor.is_closed()
        assert not errors, errors

        # Öffentlich, ohne Anmeldung
        guest = browser.new_page(viewport={"width": 1280, "height": 720})
        guest.goto(base + public)
        expect(guest.locator(".tc-park-board h1")).to_be_visible(timeout=15000)
        guest.goto(base + public.replace("/de/", "/en/"))
        expect(guest.get_by_role("button", name="Start full screen")).to_be_visible(timeout=15000)
        if shots:
            guest.wait_for_timeout(1300)
            guest.screenshot(path=f"{shots}/park-gast.png")
        print("ok", played)
