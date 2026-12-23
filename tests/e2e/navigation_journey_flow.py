"""Navigation audit, entirely synthetic local browser and local mock data.
Run with fresh mock_supabase and next dev, never against a live app.
"""
import os
import re
import secrets
import sys
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
assert urlsplit(base).hostname in ("127.0.0.1", "localhost")
secret = secrets.token_urlsafe(24)

def register(page, email, nickname, expected="/de/profil"):
    page.goto(f"{base}/de/registrieren") if not page.url.endswith("/de/registrieren") else None
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill(nickname)
    page.get_by_label("Passwort", exact=True).fill(secret)
    page.get_by_label("Passwort wiederholen").fill(secret)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(re.escape(expected)+"$"))

def hide_dev_indicator(page):
    # Next.js dev-only indicator overlaps small-screen navigation, not production UI.
    page.add_init_script("""document.addEventListener('DOMContentLoaded',()=> {
        const s=document.createElement('style');s.textContent='nextjs-portal { display:none !important }';document.head.appendChild(s);
    });""")

def nav(page, route):
    expect(page).to_have_url(re.compile(re.escape(base+route)+r"/?$"),timeout=20000)
    page.wait_for_timeout(350)

def back(page):
    page.locator("header.sticky").get_by_role("button", name="Zurück",exact=True).click()

def swipe(page, selector, direction):
    page.wait_for_timeout(700)  # React subscriptions must be ready after full page navigation
    page.evaluate("""async ([selector,left])=>{
        const el=document.querySelector(selector);
        const start=left?320:70,end=left?70:320;
        const ev=(type,x)=>{const t=new Touch({identifier:1,target:el,clientX:x,clientY:360});el.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches:type==='touchend'?[]:[t],changedTouches:[t]}));};
        ev('touchstart',start);
        for(let i=1;i<=8;i++){await new Promise(r=>setTimeout(r,25));ev('touchmove',start+(end-start)*i/8);}
        ev('touchend',end);
      }""",[selector,direction=="left"])
    page.wait_for_timeout(450)

def fit(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"), page.url
    assert page.locator("header.sticky").evaluate("el=>el.scrollWidth <= el.clientWidth+1"), page.url

with sync_playwright() as pw:
    with pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH","/usr/bin/google-chrome"), args=["--no-sandbox","--disable-dev-shm-usage"]) as browser:
        admin=browser.new_page(viewport={"width":390,"height":844},has_touch=True,is_mobile=True)
        hide_dev_indicator(admin)
        register(admin,"nav-admin@example.invalid","NavigationAdmin")
        guest=browser.new_page(viewport={"width":320,"height":700},has_touch=True,is_mobile=True)
        hide_dev_indicator(guest)
        guest.goto(base+"/de")
        guest.get_by_role("navigation",name="Hauptnavigation").get_by_role("link",name="Termine").click()
        nav(guest,"/de/termine")
        expect(guest.locator("header.sticky").get_by_role("button",name="Zurück",exact=True)).to_have_count(0)
        guest.locator("header.sticky").get_by_role("link",name="Suche").click()
        nav(guest,"/de/suche")
        back(guest);nav(guest,"/de/termine")
        guest.get_by_role("navigation",name="Hauptnavigation").get_by_role("link",name="Scannen").click()
        nav(guest,"/de/scannen/einstieg")
        expect(guest.locator("header.sticky").get_by_role("button",name="Zurück",exact=True)).to_have_count(0)
        fit(guest)
        # Guest profile action resumes exact public profile after login/signup without automatically following.
        guest.goto(base+"/de/u/NavigationAdmin")
        guest.get_by_role("link",name="Folgen",exact=True).click()
        expect(guest).to_have_url(re.compile(r"/de/anmelden\?weiter=profil-NavigationAdmin$"))
        guest.locator("main a[href='/de/registrieren']").first.click()
        register(guest,"nav-member@example.invalid","NavigationMember",expected="/de/u/NavigationAdmin")
        expect(guest.get_by_role("button",name="Folgen",exact=True)).to_be_visible()
        # Member role restriction
        guest.goto(base+"/de/team");nav(guest,"/de")
        guest.goto(base+"/de/admin");nav(guest,"/de")
        guest.goto(base+"/de/profil")
        guest.get_by_role("button",name="Profilmenü",exact=True).click()
        expect(guest.get_by_role("region",name="Profilmenü").get_by_role("link",name="Team",exact=True)).to_have_count(0)
        guest.keyboard.press("Escape")
        guest.goto(base+"/de/profil?tab=inserate&angebot=tausch")
        guest.set_viewport_size({"width":700,"height":844})
        # At 640–767px the bottom nav remains visible; language switch must not disappear behind it.
        footer=guest.locator("footer")
        footer.get_by_role("combobox").select_option("en")
        expect(guest).to_have_url(re.compile(r"/en/profil\?tab=inserate&angebot=tausch$"))
        guest.get_by_role("navigation",name="Main navigation").locator("a[href='/en/profil']").click()
        nav(guest,"/en/profil")
        fit(guest)
        # All primary labels remain visible at tablet, desktop and larger widths.
        for width in (768,1024,1280):
            admin.set_viewport_size({"width":width,"height":800})
            admin.goto(base+"/de/profil")
            header=admin.locator("header.sticky")
            items=[header.get_by_role("link",name=s,exact=True) for s in ("Tracacon","Termine","Scannen","Marktplatz","Mein Profil ansehen")]
            for link in items: expect(link).to_be_visible()
            rects=[link.bounding_box() for link in items]
            assert all(a["x"]<b["x"] for a,b in zip(rects,rects[1:])),rects
            fit(admin)
        admin.set_viewport_size({"width":390,"height":844})
        admin.goto(base+"/de/profil")
        admin.get_by_role("button",name="Profilmenü",exact=True).click()
        panel=admin.get_by_role("region",name="Profilmenü")
        swipe(admin,"[role=region][aria-label=Profilmenü]","right"); nav(admin,"/de/profil")
        panel.get_by_role("link",name="Team",exact=True).click()
        nav(admin,"/de/team")
        admin.get_by_role("link",name=re.compile("Termine & Check-in")).click()
        nav(admin,"/de/team/termine")
        back(admin);nav(admin,"/de/team")
        back(admin);nav(admin,"/de/profil")
        # A tab gesture stays in section; outside tabs the main navigation still works.
        admin.goto(base+"/de/profil?tab=sammlung")
        swipe(admin,"[data-tab-swipe]","left")
        nav(admin,"/de/profil?tab=inserate")
        swipe(admin,"[data-tab-swipe]","right")
        nav(admin,"/de/profil")
        swipe(admin,"[data-tab-swipe]","right")
        nav(admin,"/de/profil")
        swipe(admin,"main","right")
        nav(admin,"/de/marktplatz")
        # A collection scan can return to prior context; price scanner landing is a main tab.
        admin.goto(base+"/de/profil")
        admin.goto(base+"/de/scannen?modus=seite")
        expect(admin.locator("header.sticky").get_by_role("button",name="Zurück",exact=True)).to_be_visible()
        back(admin);nav(admin,"/de/profil")
        admin.goto(base+"/de/scannen?modus=preis&einstieg=1")
        expect(admin.locator("header.sticky").get_by_role("button",name="Zurück",exact=True)).to_have_count(0)
        expect(admin.get_by_role("dialog",name="Preis-Check")).to_have_count(0)
        swipe(admin,"main","left");nav(admin,"/de/marktplatz")
        # Role preview is a view, not a role mutation. Keep the route after switching.
        admin.goto(base+"/de/profil")
        admin.get_by_role("button",name="Profilmenü",exact=True).click()
        panel.get_by_role("button",name="Händler",exact=True).click()
        expect(admin.get_by_role("status").filter(has_text="Du siehst die App gerade")).to_be_visible()
        expect(panel).to_have_count(0)
        admin.get_by_role("status").filter(has_text="Du siehst die App gerade").get_by_role("button",name="Admin-Bereich öffnen").click()
        nav(admin,"/de/admin")
        expect(admin.get_by_role("heading",name="Verwaltung: Nutzer und Rollen")).to_be_visible()
        back(admin);nav(admin,"/de/profil")
        print("Navigation: Gast/Registrierung, Mitglied, Desktop 768/1024/1280, Team-Rückwege, Profilreiter, Scanner-Kontext, Händler- und Admin-Vorschau OK")
