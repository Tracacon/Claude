"""Tageskasse öffnet und schließt: Durchsage und Meldung auf dem Monitor am Eingang, „Bar“ ist vorgewählt. Läuft mit kasse_mock.py."""
import os
import re
import sys
from playwright.sync_api import expect, sync_playwright

base, shots = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None
with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"]) as browser:
        ctx = browser.new_context(viewport={"width": 1280, "height": 720})
        ctx.add_init_script("window.ton=[];const p=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){ton.push(this.src.split('/').pop());return p.call(this)}")
        ctx.set_default_timeout(12000)
        team = ctx.new_page()
        team.goto(base + "/de/registrieren")
        team.get_by_label("E-Mail-Adresse").fill("durchsage@example.invalid")
        team.get_by_label("Nickname").fill("DurchsageTeam")
        team.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
        team.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
        team.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
        team.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
        team.get_by_role("button", name="Konto erstellen").click()
        team.get_by_label("Bestätigungscode").fill("123456")
        team.get_by_role("button", name="Konto aktivieren").click()
        expect(team).to_have_url(re.compile(r"/de/profil$"))
        team.goto(base + "/de/termine", wait_until="domcontentloaded")
        team.goto(base + "/de/team/einlass", wait_until="domcontentloaded")
        team.locator("li", has_text="Messe Kornwestheim").get_by_role("link", name="Probe starten").click()
        expect(team).to_have_url(re.compile("probe=1"))
        event = re.search(r"/einlass/([0-9a-f-]+)", team.url).group(1)
        monitor = ctx.new_page()
        monitor.goto(f"{base}/de/einlass/{event}?probe=1&bildschirm=1", wait_until="domcontentloaded")
        monitor.evaluate("localStorage.length")
        if monitor.get_by_role("button", name="Ton an").count():
            monitor.get_by_role("button", name="Ton an").click(force=True)
        notice = monitor.locator(".tc-park-notice")
        monitor.wait_for_timeout(5000)
        expect(notice).to_have_count(0)  # beim Einschalten keine Durchsage

        team.goto(f"{base}/de/team/einlass/{event}?probe=1&tageskasse=steuerung", wait_until="domcontentloaded")
        team.get_by_role("button", name="Tageskasse öffnen").click()
        expect(notice).to_contain_text("Tageskasse geöffnet!")
        assert monitor.evaluate("ton").count("kasse-auf.mp3") == 1, monitor.evaluate("ton")
        assert notice.evaluate("e=>e.scrollWidth<=e.clientWidth")
        if shots:
            monitor.evaluate("document.activeElement.blur()")
            monitor.locator(".tc-monitor-bar").evaluate("e=>e.style.display=\"none\"")
            monitor.wait_for_timeout(700)
            monitor.screenshot(path=shots + "/durchsage-auf.png")
        # Bar steht schon bereit, die Buchung wird weiter zuerst geprüft
        team.goto(re.sub(r"tageskasse=[a-z0-9]+", "tageskasse=verkauf", team.url) if "tageskasse=" in team.url else team.url + ("&" if "?" in team.url else "?") + "tageskasse=verkauf", wait_until="domcontentloaded")  # Verkauf mit Tickets: nur noch in der Probe
        expect(team.get_by_test_id("kasse-method")).to_have_text("Zahlart: Karte / PayPal")
        expect(team.get_by_role("button", name="Bar", exact=True)).to_have_count(0)
        team.get_by_role("button", name=re.compile("Erwachsene")).first.click()
        team.get_by_role("button", name="Buchung prüfen").click()
        expect(team.get_by_role("alertdialog")).to_contain_text("Karte / PayPal")
        team.get_by_role("alertdialog").get_by_role("button").first.click()
        expect(team.get_by_test_id("kasse-tickets")).to_be_visible()

        team.get_by_role("link", name="Tageskassen-Steuerung", exact=True).click()
        team.get_by_role("button", name="Tageskasse schließen").click()
        expect(notice).to_contain_text("Tageskasse geschlossen")
        monitor.wait_for_function("ton.includes('kasse-zu.mp3')", timeout=15000)
        assert monitor.evaluate("ton").count("kasse-auf.mp3") == 1
        if shots:
            monitor.evaluate("document.activeElement.blur()")
            monitor.locator(".tc-monitor-bar").evaluate("e=>e.style.display=\"none\"")
            monitor.wait_for_timeout(700)
            monitor.screenshot(path=shots + "/durchsage-zu.png")
        expect(notice).to_have_count(0, timeout=30000)
print("Tageskasse: Durchsage und Meldung am Eingang, nur Karte / PayPal: geprüft.")
