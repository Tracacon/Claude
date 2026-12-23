"""Reale Touch-Ereignisse in Chromium, ausschließlich auf lokalem App-Mock."""
import os, re, sys
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright
base=sys.argv[1]
assert urlparse(base).hostname in ("127.0.0.1","localhost")
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH","/usr/bin/google-chrome"),args=["--no-sandbox","--disable-dev-shm-usage"])
    page=browser.new_page(viewport={"width":390,"height":844},has_touch=True,is_mobile=True)
    # Dispatch touch events on the main area (not on protected carousel/inputs).
    def swipe(left=True):
        page.evaluate("""async (left) => {
          const el=document.querySelector('main');
          const start=left?320:70, end=left?70:320;
          const ev=(type,x)=>{const t=new Touch({identifier:1,target:el,clientX:x,clientY:360}); el.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches:type==='touchend'?[]:[t],changedTouches:[t]}));};
          ev('touchstart',start);
          for(let i=1;i<=8;i++){await new Promise(r=>setTimeout(r,25));ev('touchmove',start+(end-start)*i/8);}
          ev('touchend',end);
        }""",left)
    def nav(path):
        expect(page).to_have_url(re.compile(re.escape(base+"/de"+path)+r"/?$"),timeout=20000)
        page.wait_for_timeout(450)
    page.goto(base+"/de")
    nav("")
    swipe(); nav("/termine")
    swipe(); nav("/scannen/einstieg")
    swipe(); nav("/marktplatz")
    swipe(False); nav("/scannen/einstieg")
    swipe(False); nav("/termine")
    swipe(False); nav("")
    page.goto(base+"/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("swipe@example.com")
    page.get_by_label("Nickname").fill("SwipeTest")
    page.get_by_label("Passwort",exact=True).fill("Sammeln-2026!")
    page.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox",name=re.compile("Community-Regeln")).check()
    page.get_by_role("button",name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button",name="Konto aktivieren").click()
    nav("/profil")
    page.goto(base+"/de")
    nav("")
    swipe(); nav("/termine")
    swipe(); nav("/scannen?modus=preis&einstieg=1")
    expect(page.get_by_role("heading",name="Preis-Check")).to_be_visible(timeout=20000)
    expect(page.get_by_role("dialog",name="Preis-Check")).to_have_count(0)
    swipe(); nav("/marktplatz")
    swipe(); nav("/profil")
    print("Start -> Termine -> Scanner (ohne Kamera) -> Marktplatz -> Profil, Gast auch rückwärts: OK")
    browser.close()
