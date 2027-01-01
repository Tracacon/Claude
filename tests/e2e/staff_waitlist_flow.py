"""Real guest/desk React pages, isolated mock backend, no real payments or tickets."""
import os,re,sys
from playwright.sync_api import expect,sync_playwright
base=sys.argv[1]
event="00000000-0000-4000-8000-00000000e001"
with sync_playwright() as pw:
 with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"),args=["--no-sandbox"]) as browser:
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
    # Der Test liest nur den eigenen synthetischen, von der Kasse ausgegebenen Monitorcode.
    remote=pos.request.get(base+f"/api/einlass/{event}/monitor?lane=desk&probe=1").json()
    handoff=remote["handoff"]["code"]
    visitor=browser.new_context(viewport={"width":390,"height":844})
    visitor.add_cookies(ctx.cookies());guest=visitor.new_page()
    guest.goto(base+f"/de/einlass/{event}?probe=1&tageskasse=1#uebergabe={handoff}")
    expect(guest.get_by_test_id("desk-wait-guest")).to_contain_text("K 1",timeout=12000)
    assert handoff not in guest.url
    # Admin allein ändert den Arbeitsmodus; Kassensystem bleibt geöffnet.
    admin.get_by_role("button",name="Tageskasse öffnen",exact=True).click()
    expect(station).to_have_attribute("data-mode","cash",timeout=12000)
    expect(pos.get_by_test_id("staff-issue-button")).to_have_count(0)
    admin.get_by_role("button",name="Nächste Nummer rufen",exact=True).click()
    calc=pos.get_by_test_id("kasse-rechner")
    expect(calc.get_by_test_id("rechner-customer")).to_contain_text("Kunde K 1",timeout=12000)
    calc.get_by_role("button",name=re.compile("Erwachsene")).first.click()
    calc.get_by_role("button",name=re.compile("Erwachsene")).first.click()
    calc.get_by_role("button",name="Passend",exact=True).click()
    calc.get_by_role("button",name="Kunde K 1 hat bezahlt",exact=True).click()
    expect(pos.get_by_test_id("paid-entry-range")).to_contain_text("E 10–11",timeout=12000)
    e=guest.get_by_test_id("entry-wait-guest")
    expect(e).to_contain_text("E 10–11",timeout=22000)
    payload=e.locator("code").inner_text()
    assert payload.startswith("TRACACON:E:")
    guest.get_by_role("link",name="Meine Einlassnummer & QR-Code",exact=True).click()
    expect(guest.get_by_test_id("entry-wait-guest")).to_contain_text("E 10–11",timeout=12000)
    assert guest.get_by_test_id("entry-wait-guest").locator("code").inner_text()==payload
    # Zurück, Start, Reload: genau denselben E-Ort wieder aufrufen.
    guest.go_back()
    guest.goto(base+"/de");guest.reload()
    link=guest.get_by_test_id("my-waitlist-link").get_by_role("link",name=re.compile("Meine Warteliste.*Einlass"))
    expect(link).to_be_visible(timeout=12000);link.click()
    expect(guest.get_by_test_id("entry-wait-guest")).to_contain_text("E 10–11",timeout=12000)
    assert guest.get_by_test_id("entry-wait-guest").locator("code").inner_text()==payload
    assert handoff not in guest.url
    print("OK: Admin-Freigabe erscheint an Kasse, K-QR, Zahlung, identischer E-QR nach Zurück und Reload")
