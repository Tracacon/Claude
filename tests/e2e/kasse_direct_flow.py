"""Browser check for compact cashier and exact ticket verification; use the local Kasse fixture."""
import os
import re
import sys
from playwright.sync_api import expect, sync_playwright

base=sys.argv[1]
with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"),args=["--no-sandbox"]) as browser:
        team=browser.new_page(viewport={"width":390,"height":844},has_touch=True,is_mobile=True)
        team.set_default_timeout(12000)
        team.goto(base+"/de/registrieren")
        team.get_by_label("E-Mail-Adresse").fill("entry-test@example.com")
        team.get_by_label("Nickname").fill("DirektTeam")
        team.get_by_label("Passwort",exact=True).fill("Sammeln-2026!")
        team.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
        team.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
        team.get_by_role("checkbox",name=re.compile("Community-Regeln")).check()
        team.get_by_role("button",name="Konto erstellen").click()
        team.get_by_label("Bestätigungscode").fill("123456")
        team.get_by_role("button",name="Konto aktivieren").click()
        expect(team).to_have_url(re.compile(r"/de/profil$"))
        team.goto(base+"/de/termine")
        team.goto(base+"/de/team/einlass")
        team.get_by_role("heading",name="Messe Kornwestheim").locator("..").get_by_role("link",name="Probe starten").click()
        team.get_by_role("link", name="Tageskassen-Steuerung", exact=True).click()
        team.get_by_role("button",name="Tageskasse öffnen").click()
        team.goto(re.sub(r"tageskasse=[a-z0-9]+", "tageskasse=verkauf", team.url) if "tageskasse=" in team.url else team.url + ("&" if "?" in team.url else "?") + "tageskasse=verkauf", wait_until="domcontentloaded")  # Verkauf mit Tickets: nur noch in der Probe
        expect(team.get_by_role("heading",name="Direktverkauf")).to_be_visible()
        expect(team.get_by_role("button",name="Wartenummer ausgeben")).to_be_hidden()
        prices=team.get_by_test_id("kasse-controls")
        for width,height in [(390,844),(360,800),(800,1024)]:
            team.set_viewport_size({"width":width,"height":height})
            team.evaluate("window.scrollTo(0,0)")
            pay=prices.get_by_role("button",name="Buchung prüfen")
            assert pay.bounding_box()["y"]+pay.bounding_box()["height"]<=height,(width,height,pay.bounding_box())
            assert team.evaluate("document.documentElement.scrollWidth <= innerWidth")
        team.set_viewport_size({"width":390,"height":844})
        prices.get_by_role("button",name=re.compile("Erwachsene")).first.click()
        prices.get_by_role("button",name=re.compile("Kinder")).first.click()
        prices.get_by_role("button",name="Buchung prüfen").click()
        expect(prices.get_by_role("alertdialog")).to_contain_text(re.compile("15,90"))
        prices.get_by_role("button",name="Zahlung bestätigen").click()
        tickets=team.get_by_test_id("kasse-tickets").locator("code")
        expect(tickets).to_have_count(2,timeout=12000)
        codes=[c.replace(" ","") for c in tickets.all_inner_texts()]
        assert all(re.fullmatch(r"[A-Z0-9]{6}",c) for c in codes) and codes[0]!=codes[1],codes
        team.get_by_role("link",name="Einlass",exact=True).click()
        check=team.get_by_role("region",name="Ticket der Tageskasse prüfen")
        check.get_by_label("Ticketnummer").fill(codes[1])
        check.get_by_role("button",name="Ticket prüfen").click()
        admit=check.get_by_role("button",name="Alle 2 einlassen")
        expect(admit).to_be_disabled()
        team.get_by_role("button",name="Offen",exact=True).click()
        admit.click(timeout=12000)
        expect(check.get_by_role("status")).to_have_text("2 Personen eingelassen")
        check.get_by_role("button",name="Ticket prüfen").click()
        expect(check.get_by_text("schon eingelassen",exact=False)).to_be_visible()
        expect(check.get_by_role("button",name="Diese Person einlassen")).to_have_count(0)
        # Verkauf ohne Nummer geht weiter, auch wenn Nummern warten oder aufgerufen sind
        team.get_by_role("link", name="Tageskassen-Steuerung", exact=True).click()
        for n in (1,2):
            team.get_by_role("button",name="Wartenummer ausgeben").click()
            expect(team.get_by_text(f"Wartenummer K {n}",exact=True)).to_be_visible()
        team.goto(re.sub(r"tageskasse=[a-z0-9]+", "tageskasse=verkauf", team.url) if "tageskasse=" in team.url else team.url + ("&" if "?" in team.url else "?") + "tageskasse=verkauf", wait_until="domcontentloaded")  # Verkauf mit Tickets: nur noch in der Probe

        def sell(button):
            prices.get_by_role("button",name=re.compile("Kinder")).first.click()
            prices.get_by_role("button",name="Buchung prüfen").click()
            prices.get_by_role("button",name=button).click()
        expect(team.get_by_role("heading",name="Direktverkauf")).to_be_visible()
        sell("Zahlung bestätigen")
        expect(team.get_by_test_id("kasse-tickets")).to_be_visible()
        team.get_by_role("link", name="Tageskassen-Steuerung", exact=True).click()
        team.get_by_role("button",name="Nächste Nummer rufen").click()
        expect(team.get_by_test_id("kasse-called")).to_contain_text("Kunde K 1")
        team.goto(re.sub(r"tageskasse=[a-z0-9]+", "tageskasse=verkauf", team.url) if "tageskasse=" in team.url else team.url + ("&" if "?" in team.url else "?") + "tageskasse=verkauf", wait_until="domcontentloaded")  # Verkauf mit Tickets: nur noch in der Probe
        # Aufgerufen: das Kassensystem verkauft von selbst an die Nummer, „Ohne Nummer“ bleibt wählbar
        expect(team.get_by_role("heading",name="Kunde K 1")).to_be_visible()
        if len(sys.argv)>2: team.screenshot(path=os.path.join(sys.argv[2],"kasse-wahl.png"))
        prices.get_by_role("button",name="Ohne Nummer").click()
        expect(team.get_by_role("heading",name="Direktverkauf")).to_be_visible()
        sell("Zahlung bestätigen")
        expect(team.get_by_test_id("kasse-tickets")).to_be_visible()
        # Nach dem Direktverkauf steht wieder die aufgerufene Nummer bereit
        expect(team.get_by_role("heading",name="Kunde K 1")).to_be_visible()
        sell("Kunde K 1 verbindlich bestätigen")
        expect(team.get_by_role("heading",name="Kunde K 2")).to_be_visible()

        # Probe neu starten: erst nachfragen, dann steht alles auf 0
        team.get_by_role("button",name="Probe neu starten").click()
        if len(sys.argv)>2: team.screenshot(path=os.path.join(sys.argv[2],"kasse-neustart.png"))
        team.get_by_role("button",name="Zurück").last.click()
        expect(team.get_by_role("heading",name="Kunde K 2")).to_be_visible()
        # Kunde zahlt bar an der offenen Kasse: Nummer abschließen, kein Betrag in der App
        prices.get_by_role("button",name="Kunde K 2 zahlt bar (offene Kasse)").click()
        expect(prices.get_by_role("alertdialog")).to_contain_text("hier wird kein Betrag gebucht")
        prices.get_by_role("button",name="Ja, bar bezahlt").click()
        expect(team.get_by_test_id("kasse-cash-done")).to_contain_text("Kunde K 2: bar an der offenen Kasse bezahlt")
        expect(team.get_by_role("heading",name="Direktverkauf")).to_be_visible()
        if len(sys.argv)>2: team.screenshot(path=os.path.join(sys.argv[2],"kasse-bar-offen.png"))
        team.get_by_role("button",name="Probe neu starten").click()
        team.get_by_role("button",name="Ja, alles auf 0").click()
        expect(team.get_by_test_id("kasse-pos-closed")).to_be_visible()
        expect(team.get_by_role("heading",name="Direktverkauf")).to_be_visible()
        team.get_by_text("Letzte Buchungen",exact=True).click()
        expect(team.get_by_text("Nummern: 0 ausgegeben · bis 0 aufgerufen · 0 bezahlt. 0 Personen eingelassen.")).to_be_visible()
        team.get_by_role("link", name="Tageskassen-Steuerung", exact=True).click()
        team.get_by_role("button",name="Tageskasse öffnen").click()
        team.goto(re.sub(r"tageskasse=[a-z0-9]+", "tageskasse=verkauf", team.url) if "tageskasse=" in team.url else team.url + ("&" if "?" in team.url else "?") + "tageskasse=verkauf", wait_until="domcontentloaded")  # Verkauf mit Tickets: nur noch in der Probe
        sell("Zahlung bestätigen")
        expect(team.get_by_test_id("kasse-tickets")).to_be_visible()
        assert team.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if len(sys.argv)>2: team.screenshot(path=os.path.join(sys.argv[2],"kasse-frisch.png"))
        # Im Echtbetrieb gibt es den Knopf nicht
        team.goto(team.url.replace("probe=1&",""))
        expect(team.get_by_role("link",name="Kassensystem",exact=True)).to_be_visible()
        expect(team.get_by_role("button",name="Probe neu starten")).to_have_count(0)
print("Verkauf ohne Nummer trotz Warteschlange, Auswahl der Nummer und Neustart der Probe geprüft.")
print("360/390px Handy und 800px Tablet: kompakter Direktverkauf, Code, offene Tür und Sperre bei erneutem Vorzeigen geprüft.")
