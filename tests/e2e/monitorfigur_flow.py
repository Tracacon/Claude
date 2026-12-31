"""Eigene Figur auf dem Messe-Monitor: Häkchen im Rundgang, Freigabe durch das Team, Monitor, Zurückziehen. Start mit entry_desk_mock.py."""
import os
import re
import sys
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
shots = sys.argv[2] if len(sys.argv) > 2 else None
AVATAR = {"shirt": "violett", "hair": "braun", "style": "kurz", "skin": "sand", "glasses": False}

with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"),
                            args=["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"]) as browser:
        ctx = browser.new_context(viewport={"width": 390, "height": 844})
        page = ctx.new_page()
        page.on("pageerror", lambda e: print("Seitenfehler:", e))
        page.goto(base + "/de/registrieren")
        page.get_by_label("E-Mail-Adresse").fill("entry-test@example.com")
        page.get_by_label("Nickname").fill("ParkTeam")
        page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
        page.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
        page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
        page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
        page.get_by_role("button", name="Konto erstellen").click()
        page.get_by_label("Bestätigungscode").fill("123456")
        page.get_by_role("button", name="Konto aktivieren").click()
        expect(page).to_have_url(re.compile(r"/de/profil$"))
        page.wait_for_load_state("networkidle")
        page.goto(base + "/de/termine")
        event = page.get_by_role("link", name=re.compile("Messe Kornwestheim")).first.get_attribute("href").rsplit("/", 1)[-1]

        # Der Rundgang-Raum läuft nur bei Cloudflare; hier antwortet ein Platzhalter für das Konto.
        page.route(re.compile("/api/rundgang/figur-konto"), lambda r: r.fulfill(json={"avatar": AVATAR, "picture": None, "user": "u1"}))
        page.route(re.compile("/api/rundgang/figur$"), lambda r: r.fulfill(json={"artEnabled": False}))
        tour = f"{base}/rundgang-das-k/index.html?termin={event}&sprache=de"
        box = page.get_by_role("switch", name="Meine Figur auf den Messe-Monitoren zeigen")

        def dialog():
            page.goto(tour)
            expect(box).to_be_visible(timeout=15000)

        def look(target, name):
            if shots:
                target.screenshot(path=f"{shots}/{name}.png")

        # Ohne Häkchen wird nichts übertragen
        sent = []
        page.on("request", lambda r: sent.append(r.method) if "/api/monitorfigur" in r.url and r.method != "GET" else None)
        dialog()
        expect(box).not_to_be_checked()
        page.get_by_role("button", name="Los geht’s", exact=True).click()
        expect(page.locator("#avatar-dialog")).not_to_be_visible()
        assert sent == [], sent
        dialog()
        box.check()
        look(page, "monitorfigur-haekchen")
        page.get_by_role("button", name="Los geht’s", exact=True).click()
        expect(page.locator("#avatar-dialog")).not_to_be_visible(timeout=15000)
        assert sent == ["POST"], sent
        dialog()
        expect(box).to_be_checked()
        expect(page.get_by_text("Wartet auf die Freigabe durch das Team.")).to_be_visible()

        # Ungeprüft nicht öffentlich
        guest = browser.new_context(viewport={"width": 1280, "height": 720})
        assert guest.request.get(f"{base}/api/einlass/{event}/figuren").json() == []
        team = ctx.new_page()
        team.goto(base + "/de/team/monitorfiguren")
        image = team.get_by_role("img", name="Figur von ParkTeam")
        expect(image).to_be_visible()
        team.wait_for_function("[...document.querySelectorAll('main img')].every(i => i.naturalWidth > 30)")
        look(team, "monitorfigur-team")
        assert guest.request.get(base + image.get_attribute("src")).status == 404
        team.get_by_role("button", name="Freigeben: ParkTeam").click()
        expect(team.get_by_text("Läuft auf dem Monitor")).to_be_visible()

        # Auf dem Monitor mit Team-Sitzung, nicht öffentlich
        assert guest.request.get(f"{base}/api/einlass/{event}/figuren").json() == []
        shown = ctx.request.get(f"{base}/api/einlass/{event}/figuren").json()
        assert [f["name"] for f in shown] == ["ParkTeam"], shown
        assert guest.request.get(f"{base}/api/einlass/{event}/figuren/{shown[0]['id']}").status == 404
        picture = ctx.request.get(f"{base}/api/einlass/{event}/figuren/{shown[0]['id']}")
        assert picture.status == 200 and picture.headers["content-type"] in ("image/png", "image/webp")
        assert picture.headers["cache-control"] == "private, no-store"
        monitor = ctx.new_page()
        monitor.on("pageerror", lambda e: print("Seitenfehler:", e))
        # Zufall festhalten, damit die Figur im Test gleich an der Reihe ist
        monitor.add_init_script("Math.random = () => 0.1")
        with monitor.expect_request(re.compile(f"/figuren/{shown[0]['id']}"), timeout=30000):
            monitor.goto(f"{base}/de/einlass/{event}?bildschirm=1")
        monitor.wait_for_timeout(7000)
        look(monitor, "monitorfigur-monitor")

        # Häkchen weg: gelöscht
        dialog()
        expect(page.get_by_text("Freigegeben: Deine Figur läuft auf den Monitoren.")).to_be_visible()
        box.uncheck()
        page.get_by_role("button", name="Los geht’s", exact=True).click()
        expect(page.locator("#avatar-dialog")).not_to_be_visible(timeout=15000)
        assert sent == ["POST", "DELETE"], sent
        assert ctx.request.get(f"{base}/api/einlass/{event}/figuren").json() == []
        print("Eigene Figur: Häkchen, Freigabe, Monitor und Zurückziehen geprüft.")
