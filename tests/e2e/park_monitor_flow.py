"""Freizeitpark-Monitor: Zeiten eintragen, Probe durchspielen, Halle voll. Start mit entry_desk_mock.py."""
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
        team.get_by_text("Einlasszeiten und Freizeitpark-Monitor").click(timeout=15000)
        expect(team.get_by_text("Speichere zuerst die Zeiten")).to_be_visible()
        team.get_by_label("Messe endet um").fill("13:00")
        team.get_by_role("button", name="Zeiten speichern").click()
        expect(team.get_by_text("Die Zeiten müssen nacheinander kommen.")).to_be_visible()
        team.get_by_label("Messe endet um").fill("17:00")
        team.get_by_role("button", name="Zeiten speichern").click()
        expect(team.get_by_text(re.compile("^Gespeichert"))).to_be_visible()
        if shots:
            team.screenshot(path=f"{shots}/park-team.png")
        assert team.evaluate("document.documentElement.scrollWidth") <= 390
        url = team.get_by_role("link", name="Ausprobieren (Probe)").get_attribute("href")
        public = team.get_by_role("link", name="Freizeitpark-Monitor öffnen").get_attribute("href")

        monitor = ctx.new_page()
        errors = []
        monitor.on("pageerror", lambda e: errors.append(str(e)))
        monitor.on("response", lambda r: r.status >= 400 and errors.append(f"{r.status} {r.url}"))
        monitor.set_viewport_size({"width": 1280, "height": 900})
        monitor.add_init_script("window.ton=[];const p=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){ton.push(this.src.split('/').pop());return p.call(this)}")
        monitor.goto(base + url)
        stage = monitor.locator(".tc-park")

        def shot(name):
            if shots:
                monitor.wait_for_timeout(1300)
                stage.screenshot(path=f"{shots}/park-{name}.png")

        def fits():
            """Alles auf der Tafel und der Karte muss hineinpassen."""
            over = monitor.evaluate("[...document.querySelectorAll('.tc-park-board>div,.tc-park-ticket b,.tc-park-ticket span')].filter(e=>e.scrollWidth>e.clientWidth+1||e.matches('div')&&e.scrollHeight>e.clientHeight+2).map(e=>e.className+e.textContent)")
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
        expect(monitor.get_by_role("heading", name="Kurze Pause")).to_be_visible(timeout=10000)
        assert "pause.mp3" in monitor.evaluate("ton")
        fits(); shot("pause")
        team.bring_to_front()
        team.get_by_role("button", name="Freigabe prüfen").click()
        team.get_by_role("button", name=re.compile("Plätze bestätigt")).click()
        monitor.bring_to_front()
        expect(monitor.get_by_role("heading", name="Regulärer Einlass")).to_be_visible(timeout=10000)
        monitor.get_by_role("button", name="Öffnung Late Access").click()
        expect(monitor.get_by_role("heading", name="Late Access")).to_be_visible(timeout=20000)
        fits(); shot("late")
        monitor.get_by_role("button", name="Messe-Ende").click()
        expect(monitor.get_by_role("heading", name="Bis bald!")).to_be_visible(timeout=10000)
        fits(); shot("ende")
        assert not errors, errors

        # Öffentlich, ohne Anmeldung, ohne Probeknöpfe
        guest = browser.new_page(viewport={"width": 1280, "height": 720})
        guest.goto(base + public)
        expect(guest.locator(".tc-park-board h1")).to_be_visible(timeout=15000)
        assert guest.get_by_text("Ausprobieren:").count() == 0
        guest.goto(base + public.replace("/de/", "/en/"))
        expect(guest.get_by_role("button", name="Sound on")).to_be_visible(timeout=15000)
        if shots:
            guest.wait_for_timeout(1300)
            guest.screenshot(path=f"{shots}/park-gast.png")
        print("ok", played)
