"""Oberflächentest: Zurück führt wieder an dieselbe Stelle, neue Seiten beginnen ganz oben (Handy und Computer).

Voraussetzungen wie in tests/e2e/README.md (frisch gestarteter mock_supabase.py auf Port 54321!).
Aufruf: python3 tests/e2e/scroll_back_flow.py http://127.0.0.1:3005
"""
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3005"
PHONE = {"viewport": {"width": 390, "height": 844}, "locale": "de-DE", "has_touch": True, "is_mobile": True}
DESKTOP = {"viewport": {"width": 1280, "height": 800}, "locale": "de-DE"}
TOP = "Math.round(Math.max(scrollY, document.getElementById('app-scroll').scrollTop))"


def register(page, name):
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(f"{name.lower()}@example.invalid")
    page.get_by_label("Nickname").fill(name)
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))


def add_listings(page, count):
    """Inserate direkt im Testserver anlegen (mit der Anmeldung dieser Seite)."""
    page.evaluate("""async (count) => {
        const parts = document.cookie.split('; ').filter(c => /^sb-.*auth-token(\\.\\d+)?=/.test(c)).sort();
        const raw = parts.map(c => decodeURIComponent(c.slice(c.indexOf('=') + 1))).join('').replace(/^base64-/, '');
        const token = JSON.parse(atob(raw.replace(/-/g, '+').replace(/_/g, '/'))).access_token;
        for (let i = 0; i < count; i++) {
            const r = await fetch('http://127.0.0.1:54321/rest/v1/rpc/create_listing', { method: 'POST',
                headers: { apikey: 'test', authorization: 'Bearer ' + token, 'content-type': 'application/json' },
                body: JSON.stringify({ p: { title: 'Karte ' + i, tcg: 'pokemon', kind: 'single', offer: 'sell', price_cents: 500, handover_shipping: true, photos: [] } }) });
            if (!r.ok) throw Error(await r.text());
        }
    }""", count)


def scroll(page, y):
    page.evaluate("y => { const a = document.getElementById('app-scroll'); a.scrollTop = y; if (!a.scrollTop) scrollTo(0, y); }", y)
    page.wait_for_timeout(250)
    return page.evaluate(TOP)


def open_visible(page, selector):
    """Antippen, was gerade zu sehen ist, ohne dass der Test selbst scrollt."""
    page.evaluate("""s => [...document.querySelectorAll(s)].find(e => { const r = e.getBoundingClientRect();
        return r.height > 0 && r.top > 100 && r.top < innerHeight - 100; }).click()""", selector)


def at(page, y):
    page.wait_for_function(f"y => Math.abs({TOP} - y) <= 2", arg=y, timeout=6000)


with sync_playwright() as p:
    launch = {"args": ["--no-sandbox"]}
    if os.environ.get("CHROME_PATH"):
        launch["executable_path"] = os.environ["CHROME_PATH"]
    with p.chromium.launch(**launch) as browser:
        member = browser.new_context(**PHONE).new_page()
        register(member, "Scrollerin")
        add_listings(member, 29)
        card = "main a[href*='/marktplatz/'][href*='-']"
        for name, options in (("Handy", PHONE), ("Computer", DESKTOP)):
            page = browser.new_context(**options).new_page()
            arrow = page.locator("header.sticky").get_by_role("button", name="Zurück", exact=True)
            page.goto(f"{BASE}/de/marktplatz")
            page.wait_for_timeout(500)
            y = scroll(page, 900)
            assert y > 500, y
            open_visible(page, card)
            expect(page).to_have_url(re.compile(r"/marktplatz/[0-9a-f-]{36}$"))
            at(page, 0)
            arrow.click()
            expect(page).to_have_url(re.compile(r"/marktplatz$"))
            at(page, y)
            print(f"  ✓ {name}: Inserat beginnt oben, Pfeil führt an dieselbe Stelle")

            open_visible(page, card)
            expect(page).to_have_url(re.compile(r"/marktplatz/[0-9a-f-]{36}$"))
            page.evaluate("setTimeout(() => history.back(), 0)")
            expect(page).to_have_url(re.compile(r"/marktplatz$"))
            at(page, y)
            page.reload()
            at(page, y)
            print(f"  ✓ {name}: Zurück-Taste und Neuladen behalten die Stelle")

            page.evaluate("document.querySelector(\"a[href='/de/termine']\").click()")
            expect(page).to_have_url(re.compile(r"/termine$"))
            at(page, 0)
            page.evaluate("document.querySelector(\"a[href='/de/marktplatz']\").click()")
            expect(page).to_have_url(re.compile(r"/marktplatz$"))
            at(page, 0)
            print(f"  ✓ {name}: Ein neu angetippter Bereich beginnt oben")

            # Der Startfeed lädt beim Scrollen nach; auch diese Inserate sind nach dem Zurückgehen noch da.
            page.goto(f"{BASE}/de")
            posts = page.locator("main article")
            page.wait_for_timeout(500)
            first = posts.count()
            for y in range(600, 6001, 600):
                y = scroll(page, y)
            page.wait_for_timeout(500)
            loaded, y = posts.count(), page.evaluate(TOP)
            assert loaded > first, (first, loaded)
            open_visible(page, card)
            expect(page).to_have_url(re.compile(r"/marktplatz/[0-9a-f-]{36}$"))
            arrow.click()
            expect(page).to_have_url(re.compile(r"/de/?$"))
            at(page, y)
            assert posts.count() >= loaded
            print(f"  ✓ {name}: Startfeed behält nachgeladene Inhalte und Stelle")
        # Ein Herz bleibt nach dem Zurückgehen sichtbar (sonst nimmt das nächste Antippen es wieder weg).
        fan = browser.new_context(**PHONE).new_page()
        register(fan, "Fan")
        register(browser.new_context(**PHONE).new_page(), "Scrollerin2")
        fan.goto(f"{BASE}/de/marktplatz")
        heart = fan.locator("main button[aria-pressed][aria-label*='·']").first
        heart.click()
        expect(heart).to_have_attribute("aria-pressed", "true")
        expect(heart).to_be_enabled()
        open_visible(fan, card)
        expect(fan).to_have_url(re.compile(r"/marktplatz/[0-9a-f-]{36}$"))
        fan.locator("header.sticky").get_by_role("button", name="Zurück", exact=True).click()
        expect(fan).to_have_url(re.compile(r"/marktplatz$"))
        expect(heart).to_have_attribute("aria-pressed", "true")
        print("  ✓ Herz bleibt nach dem Zurückgehen")

        # Herunterziehen holt neue Inhalte in den Startfeed.
        fan.goto(f"{BASE}/de")
        newest = fan.locator(card).first
        old = newest.get_attribute("href")
        fan.wait_for_timeout(1100)
        member.goto(f"{BASE}/de/marktplatz")
        add_listings(member, 1)  # Zahl der aktiven Inserate: genau bis zur Höchstgrenze
        touch = fan.context.new_cdp_session(fan)
        touch.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": 200, "y": 200}]})
        for y in range(220, 500, 20):
            touch.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": 200, "y": y}]})
        touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        expect(newest).not_to_have_attribute("href", old)
        print("  ✓ Herunterziehen zeigt neue Inhalte")
        # Kontowechsel ohne Neuladen: Herzen und Feed des vorigen Kontos dürfen nicht auftauchen.
        fan.goto(f"{BASE}/de/marktplatz")
        for state in ("false", "true"):  # Herz nach dem Laden neu setzen, damit es im Gedächtnis der App steht
            expect(fan.locator("main button[aria-pressed][aria-label*='·']").first).to_be_enabled()
            target = fan.locator("main button[aria-pressed='true'][aria-label*='·']") if state == "false" else heart
            target.first.click()
            expect(fan.locator("main button[aria-pressed='true'][aria-label*='·']")).to_have_count(0 if state == "false" else 1)
            fan.wait_for_timeout(500)
        fan.evaluate("document.querySelector(\"a[href='/de/profil']\").click()")
        expect(fan).to_have_url(re.compile(r"/de/profil$"))
        fan.evaluate("window.ohneNeuladen = true")
        fan.get_by_role("button", name="Profilmenü").click()
        fan.get_by_role("button", name="Abmelden").click()
        expect(fan).to_have_url(re.compile(r"/de/?$"))
        fan.evaluate("document.querySelector(\"a[href='/de/anmelden']\").click()")
        expect(fan).to_have_url(re.compile(r"/de/anmelden$"))
        fan.get_by_label("E-Mail-Adresse").fill("scrollerin2@example.invalid")
        fan.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
        fan.get_by_role("button", name="Anmelden", exact=True).click()
        fan.wait_for_url(lambda url: "/anmelden" not in url)
        fan.evaluate("document.querySelector(\"a[href='/de/marktplatz']\").click()")
        expect(fan).to_have_url(re.compile(r"/marktplatz$"))
        liked = fan.locator("main button[aria-pressed='true'][aria-label*='·']")
        expect(heart).to_be_visible()
        expect(liked).to_have_count(0)
        open_visible(fan, card)
        expect(fan).to_have_url(re.compile(r"/marktplatz/[0-9a-f-]{36}$"))
        fan.evaluate("setTimeout(() => history.back(), 0)")
        expect(fan).to_have_url(re.compile(r"/marktplatz$"))
        expect(heart).to_be_visible()
        fan.wait_for_timeout(500)
        assert fan.evaluate("window.ohneNeuladen") is True, "Die Seite wurde neu geladen, der Wechsel ist so nicht geprüft"
        expect(liked).to_have_count(0)
        print("  ✓ Nach dem Kontowechsel erscheinen keine Herzen des vorigen Kontos")
        print("Zurück an dieselbe Stelle: alles in Ordnung")
