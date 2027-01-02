"""Rapid physical tap batches with a server-confirmed but lost response; local fixture only."""
import os
import re
import secrets
import sys
from playwright.sync_api import sync_playwright,expect
base=sys.argv[1]
event="c770cd6b-d38a-4269-ab29-d157e2c71f03"
expect.set_options(timeout=60000)
with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"),args=["--no-sandbox"]) as browser:
        team=browser.new_context(viewport={"width":390,"height":844},permissions=["clipboard-read","clipboard-write"]).new_page()
        guest=browser.new_context(viewport={"width":390,"height":844},has_touch=True,is_mobile=True).new_page()
        for p in (team,guest):p.set_default_timeout(20000)
        team.goto(base+"/de/registrieren")
        team.get_by_label("E-Mail-Adresse").fill("chef@example.invalid")
        team.get_by_label("Nickname").fill("Chef")
        team.get_by_label("Passwort",exact=True).fill("Aa1!"+secrets.token_urlsafe(24))
        team.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
        team.get_by_role("checkbox",name=re.compile("Community-Regeln")).check()
        team.get_by_role("button",name="Konto erstellen").click()
        team.get_by_label("Bestätigungscode").fill("123456")
        team.get_by_role("button",name="Konto aktivieren").click()
        expect(team).to_have_url(re.compile(r"/de/profil$"))
        team.goto(base+"/de/termine",wait_until="domcontentloaded")
        team.goto(base+f"/de/team/einlass/{event}/zaehler?probe=1",wait_until="domcontentloaded")
        expect(team.get_by_test_id("hall-top")).to_be_visible()
        team.get_by_role("button",name=re.compile("^Eingang · Bändchen")).click()
        tap=team.get_by_role("button",name="Eine Person mit Bändchen rein")
        expect(tap).to_be_enabled()
        # One tap: visible in the same frame, saved right after it, and never shown twice while it is confirmed
        team.evaluate("""()=>{const el=document.querySelector('[data-testid="hall-mine"]');window.seen=[];
          new MutationObserver(()=>window.seen.push(el.textContent)).observe(el,{childList:true,characterData:true,subtree:true});}""")
        ms=tap.evaluate("""async el=>{const at=performance.now(),done=()=>document.querySelector('[data-testid="hall-saving"]').dataset.saved==="true";
          el.click();await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
          const shown=document.querySelector('[data-testid="hall-mine"]').textContent,first=performance.now()-at;
          while(!done())await new Promise(r=>setTimeout(r,20));
          return {shown,first:Math.round(first),saved:Math.round(performance.now()-at)};}""")
        assert ms["shown"]=="Von dir gezählt: 1",ms
        assert ms["saved"]<2500,ms
        expect(team.get_by_test_id("hall-pending")).to_have_count(0)
        team.get_by_role("button",name="−1 · vertippt").click()
        expect(team.get_by_test_id("hall-mine")).to_have_text("Von dir gezählt: 0")
        expect(team.get_by_test_id("hall-saving")).to_have_attribute("data-saved","true")
        assert team.evaluate("window.seen")==["Von dir gezählt: 1","Von dir gezählt: 0"],team.evaluate("window.seen")
        print("single tap",ms)
        lost=[]
        def lose_one(route):
            if not lost and route.request.method=="POST" and "next-action" in route.request.headers:
                response=route.fetch()
                assert response.ok
                lost.append(1)
                route.abort()
            else:
                route.continue_()
        team.route("**/zaehler?probe=1",lose_one)
        tap.evaluate("(el)=>{for(let i=0;i<80;i++)el.click()}")
        expect(team.get_by_test_id("hall-pending")).to_contain_text("80 Tipps")
        # Own taps are shown at once, in all numbers of this phone
        expect(team.get_by_test_id("hall-mine")).to_have_text("Von dir gezählt: 80")
        expect(team.get_by_test_id("hall-inside").first).to_have_text("80")
        expect(team.get_by_role("button",name="Zählstelle wechseln")).to_be_disabled()
        expect(team.get_by_test_id("hall-pending")).to_contain_text("Nicht erneut zählen")
        assert lost
        tap.evaluate("(el)=>{for(let i=0;i<10;i++)el.click()}")
        team.get_by_role("button",name="−1 · vertippt").click()
        expect(team.get_by_test_id("hall-mine")).to_have_text("Von dir gezählt: 89")
        expect(team.get_by_test_id("hall-saving")).to_have_attribute("data-saved","true",timeout=30000)
        expect(team.get_by_test_id("hall-pending")).to_have_count(0)
        team.unroute("**/zaehler?probe=1")
        team.reload(wait_until="domcontentloaded")
        expect(team.get_by_test_id("hall-mine")).to_have_text("Von dir gezählt: 89")
        # Saved on the server, answer lost, page reloaded: never counted twice on screen, at the entrance and the exit
        team.on("dialog",lambda d:d.accept())
        team.add_init_script("""window.halls=[];new MutationObserver(()=>{const e=document.querySelector('[data-testid="hall-inside"]');
          if(e&&window.halls.at(-1)!==e.textContent)window.halls.push(e.textContent);}).observe(document,{childList:true,characterData:true,subtree:true});""")
        for five,inside,mine in (("5 Personen mit Bändchen rein","94","94"),("5 Personen raus","89","5")):
            if mine=="5":
                team.get_by_role("button",name="Zählstelle wechseln").click()
                team.get_by_role("button",name=re.compile("^Ausgang")).click()
            gone=[]
            def lose_tick(route):
                if '"ops"' in (route.request.post_data or ""):
                    if not gone:
                        assert route.fetch().ok
                        gone.append(1)
                    route.abort()
                else:
                    route.continue_()
            team.route("**/zaehler?probe=1",lose_tick)
            team.get_by_role("button",name=five).click()
            expect(team.get_by_test_id("hall-pending")).to_be_visible()
            assert gone
            team.reload(wait_until="domcontentloaded")
            expect(team.get_by_test_id("hall-provisional")).to_be_visible()
            expect(team.get_by_test_id("hall-pending")).to_contain_text("vor dem Neuladen")
            expect(team.get_by_test_id("hall-inside").first).to_have_text(inside)
            expect(team.get_by_test_id("hall-mine")).to_have_text("Von dir gezählt: "+mine)
            team.unroute("**/zaehler?probe=1")
            expect(team.get_by_test_id("hall-saving")).to_have_attribute("data-saved","true")
            expect(team.get_by_test_id("hall-provisional")).to_have_count(0)
            expect(team.get_by_test_id("hall-inside").first).to_have_text(inside)
            assert team.evaluate("window.halls")==[inside],team.evaluate("window.halls")
        # Guest identity and independent counter, rapid taps with a disconnected phone.
        team.get_by_role("button",name="Security-Gastzugang · QR-Code").click()
        team.get_by_role("button",name="Neuen Einmal-QR erstellen").click()
        expect(team.get_by_alt_text("Einmal-QR für den Security-Gastzugang")).to_be_visible()
        team.get_by_role("button",name="Link kopieren").click()
        guest.goto(team.evaluate("navigator.clipboard.readText()"))
        guest.get_by_role("button",name=re.compile("Hauptausgang")).last.click()
        g_tap=guest.get_by_role("button",name="Eine Person zählen")
        expect(g_tap).to_be_enabled()
        guest.context.set_offline(True)
        g_tap.evaluate("(el)=>{for(let i=0;i<120;i++)el.click()}")
        expect(guest.get_by_test_id("hall-guest-pending")).to_contain_text("120 Tipps")
        expect(guest.get_by_test_id("hall-guest-count")).to_have_text("120")
        expect(guest.get_by_role("button",name="Position wechseln")).to_be_disabled()
        expect(guest.get_by_test_id("hall-guest-pending")).to_contain_text("Nicht erneut zählen")
        guest.get_by_role("button",name="Fünf Personen zählen").click()
        guest.get_by_role("button",name="−1 · vertippt").click()
        guest.context.set_offline(False)
        expect(guest.get_by_test_id("hall-guest-count")).to_have_text("124")
        expect(guest.get_by_test_id("hall-guest-saving")).to_have_attribute("data-saved","true",timeout=35000)
        expect(guest.get_by_test_id("hall-guest-pending")).to_have_count(0)
        guest.reload(wait_until="domcontentloaded")
        expect(guest.get_by_test_id("hall-guest-count")).to_have_text("124")
        assert guest.evaluate("document.documentElement.scrollWidth <= innerWidth")
print("Team: lost response, replay and 89 confirmed taps. Guest: offline burst 124 confirmed exactly once.")
