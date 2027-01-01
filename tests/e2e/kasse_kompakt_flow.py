"""Compact cashier workspace on real React route with isolated mock backend, no real sales.
Run with staff_waitlist_mock.py and the local Next app as described in README.md.
"""
import os,re,sys
from playwright.sync_api import expect,sync_playwright
base=sys.argv[1]
event="00000000-0000-4000-8000-00000000e001"
with sync_playwright() as pw:
 with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"),args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--renderer-process-limit=2"]) as browser:
    ctx=browser.new_context(viewport={"width":390,"height":844})
    admin=ctx.new_page()
    admin.goto(base+"/de/registrieren");admin.get_by_label("E-Mail-Adresse").fill("staff-waitlist@example.com")
    admin.get_by_label("Nickname").fill("StaffWait")
    admin.get_by_label("Passwort",exact=True).fill("Sammeln-2027!")
    admin.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    admin.get_by_role("checkbox",name=re.compile("Community-Regeln")).check()
    admin.get_by_role("button",name="Konto erstellen").click()
    admin.get_by_label("Bestätigungscode").fill("123456")
    admin.get_by_role("button",name="Konto aktivieren").click()
    expect(admin).to_have_url(re.compile("/de/profil$"))
    admin.goto(base+f"/de/team/einlass/{event}?probe=1&tageskasse=steuerung")
    pos=ctx.new_page();pos.goto(base+f"/de/team/einlass/{event}?probe=1&tageskasse=1")
    station=pos.get_by_test_id("staff-station")
    expect(station).to_have_attribute("data-mode","closed",timeout=12000)
    expect(pos.get_by_test_id("staff-issue-button")).to_have_count(0)
    admin.get_by_role("button",name="Warteliste freigeben",exact=True).click()
    expect(station).to_have_attribute("data-mode","waitlist",timeout=12000)
    pos.get_by_role("button",name="Eine Person mehr").click()
    pos.get_by_test_id("staff-issue-button").click()
    expect(pos.get_by_test_id("staff-private-qr")).to_contain_text("K 1",timeout=12000)
    # Opening and calling a group are admin controls, not sales.
    admin.get_by_role("button",name="Tageskasse öffnen",exact=True).click()
    expect(station).to_have_attribute("data-mode","cash",timeout=12000)
    admin.get_by_role("button",name="Nächste Nummer rufen",exact=True).click()
    calc=pos.get_by_test_id("kasse-rechner")
    expect(calc.get_by_test_id("rechner-customer")).to_contain_text("Kunde K 1",timeout=12000)
    admin.close()
    # The complete cash workspace (all ticket tiers, tickets, tender and pay)
    # fits in one working screen after one initial positioning, even at 320px.
    # App scrolls inside #app-scroll on phones, not window.
    def scroll_position():
        return pos.evaluate("window.scrollY + document.getElementById('app-scroll').scrollTop")
    def in_workspace():
        lower = pos.evaluate("""() => {
            const bar = document.querySelector('nav.fixed');
            return bar && getComputedStyle(bar).display !== 'none' ? bar.getBoundingClientRect().top : innerHeight;
        }""")
        top = pos.locator("header.sticky").first.bounding_box()
        for locator in [calc.get_by_role("group",name="Kategorie"),calc.get_by_test_id("rechner-ticket-grid"),
                        calc.get_by_role("button",name="Passend",exact=True),calc.get_by_test_id("rechner-pay")]:
            box = locator.bounding_box()
            assert box and box["y"] >= top["y"]+top["height"]-2 and box["y"]+box["height"] <= lower+2,(pos.viewport_size,box,lower)
        assert pos.evaluate("document.documentElement.scrollWidth <= innerWidth")
    for width,height in [(390,844),(1366,768),(820,1180),(360,800),(320,640)]:
        pos.set_viewport_size({"width":width,"height":height})
        calc.evaluate("el => el.scrollIntoView({block:'start'})")
        in_workspace()
        print("Compact",width,height,round(calc.bounding_box()["height"]), "px")
        if len(sys.argv)>2 and width in (390,1366):
            pos.screenshot(path=os.path.join(sys.argv[2],f"kasse-{width}-leer.png"))
    pos.set_viewport_size({"width":390,"height":844})
    calc.evaluate("el => el.scrollIntoView({block:'start'})")
    before=scroll_position()
    adult=calc.get_by_role("button",name=re.compile("Erwachsene")).first
    adult.click();adult.click()
    calc.get_by_role("button",name="Erwachsene weniger").click();adult.click()
    expect(calc.get_by_test_id("rechner-count-adult")).to_have_text("2")
    expect(calc.get_by_test_id("rechner-total")).to_contain_text("29,80")
    calc.get_by_role("button",name=re.compile("50,00")).click()
    expect(calc.get_by_test_id("rechner-change")).to_contain_text("20,20")
    calc.get_by_label("Anderer Betrag (€)").fill("31.37")
    expect(calc.get_by_test_id("rechner-change")).to_contain_text("1,57")
    calc.get_by_role("button",name="Passend",exact=True).click()
    expect(calc.get_by_test_id("rechner-change")).to_contain_text("0,00")
    in_workspace()
    assert abs(scroll_position()-before)<=2,(before,scroll_position())
    if len(sys.argv)>2:
        pos.screenshot(path=os.path.join(sys.argv[2],"kasse-390-zahlung.png"))
        pos.set_viewport_size({"width":1366,"height":768})
        calc.evaluate("el => el.scrollIntoView({block:'start'})")
        in_workspace()
        pos.screenshot(path=os.path.join(sys.argv[2],"kasse-1366-zahlung.png"))
        pos.set_viewport_size({"width":390,"height":844})
        calc.evaluate("el => el.scrollIntoView({block:'start'})")
    calc.get_by_role("button",name="Kunde K 1 hat bezahlt",exact=True).click()
    expect(pos.get_by_test_id("paid-entry-range")).to_contain_text("E 10–11",timeout=12000)
    expect(calc.get_by_test_id("rechner-total")).to_contain_text("0,00")
    print("OK: kompakter Verkauf ohne Auf-/Abscrollen, Rückgeld und bezahlte E-Nummern")
