# Händler vor der Messe: „Meine Inserate“ mit Ansichten, Meldung beim Inserat-Limit, weitere Messe beantragen.
# Aufruf wie events_flow.py (siehe README.md, mit den Odoo-Variablen und frisch gestartetem mock_supabase.py):
# python3 tests/e2e/dealer_fair_flow.py http://127.0.0.1:3005 ./screenshots
import os, re, secrets, sys
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3005"
OUT = sys.argv[2] if len(sys.argv) > 2 else "screenshots"
os.makedirs(OUT, exist_ok=True)
MOBILE = {"viewport": {"width": 390, "height": 844}, "locale": "de-DE", "is_mobile": True, "has_touch": True, "device_scale_factor": 2}
PASSWORD = secrets.token_urlsafe(24)


def register(page, email, nickname):
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill(nickname)
    page.get_by_label("Passwort", exact=True).fill(PASSWORD)
    page.get_by_label("Passwort wiederholen").fill(PASSWORD)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))


def fill_listing(page, title):
    page.goto(f"{BASE}/de/marktplatz/neu?hand=1")
    page.get_by_role("textbox", name="Titel").fill(title)
    page.get_by_label("Art", exact=True).select_option("sealed")
    page.get_by_label("Preis (€)").fill("5")
    page.get_by_role("button", name="Inserat veröffentlichen").click()


def no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.url


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    a = b.new_context(**MOBILE).new_page()
    register(a, "haendler@example.invalid", "hooked")

    # --- Weitere Messe beantragen ------------------------------------------------
    a.goto(f"{BASE}/de/termine")  # holt die Termine aus Odoo
    expect(a.get_by_text("Messe Kornwestheim")).to_be_visible()
    a.goto(f"{BASE}/de/haendler")
    expect(a).to_have_url(re.compile(r"/de/profil$"))  # Händler landen weiter im Händlerprofil
    more = a.get_by_role("link", name=re.compile("Weitere Messe beantragen"))
    more.scroll_into_view_if_needed()
    a.screenshot(path=f"{OUT}/haendler-1-weitere-messe-link.png")
    more.click()
    expect(a).to_have_url(re.compile(r"/de/haendler\?weitere=1$"))
    expect(a.get_by_role("heading", name="Weitere Messe beantragen")).to_be_visible()
    expect(a.get_by_label("Name des Händlers (Shop-Name)")).to_have_value("Hooked Cards")
    no_overflow(a)
    a.screenshot(path=f"{OUT}/haendler-2-antrag.png", full_page=True)
    event = a.get_by_label("Auf welcher Messe stellst du aus?")
    event.select_option(label=next(x for x in event.locator("option").all_inner_texts() if "Messe Kornwestheim" in x))
    a.get_by_role("button", name="Händler werden beantragen").click()
    expect(a.get_by_text(re.compile("Messe Kornwestheim: Antrag wird geprüft"))).to_be_visible()
    a.goto(f"{BASE}/de/haendler?weitere=1")
    assert not any("Messe Kornwestheim" in x for x in a.locator("select[name=event] option").all_inner_texts())
    print("  ✓ Weitere Messe beantragt, danach nicht mehr zur Auswahl")

    # --- Meldung beim Limit und Ansichten ----------------------------------------
    for i in range(30):
        fill_listing(a, f"Booster {i + 1:02d}")
        expect(a.get_by_role("heading", name=f"Booster {i + 1:02d}")).to_be_visible()
    fill_listing(a, "Booster 31")
    alert = a.get_by_text("Du hast in den letzten 24 Stunden schon 30 neue Inserate eingestellt.", exact=False)
    expect(alert).to_be_visible()
    expect(a.get_by_text("Bitte warte kurz", exact=False)).to_have_count(0)
    alert.scroll_into_view_if_needed()
    a.screenshot(path=f"{OUT}/haendler-3-limit.png")
    print("  ✓ Ab dem 31. Inserat steht das echte Limit da")

    a.goto(f"{BASE}/de/meine-inserate")
    a.get_by_role("link", name=re.compile("Booster 30")).click()
    a.get_by_role("button", name="Erledigt").click()
    expect(a.get_by_text("Status geändert.")).to_be_visible()

    a.goto(f"{BASE}/de/profil")
    a.get_by_role("link", name="🛍️ Meine Inserate").click()
    expect(a).to_have_url(re.compile(r"/de/meine-inserate$"))
    views = a.get_by_role("navigation", name="Ansicht")
    expect(views.get_by_role("link", name="Inserate (29)")).to_have_attribute("aria-current", "page")
    expect(a.get_by_text("Booster 30")).to_have_count(0)
    no_overflow(a)
    a.screenshot(path=f"{OUT}/haendler-4-meine-inserate.png")
    views.get_by_role("link", name="Erledigt (1)").click()
    expect(a.get_by_text("Booster 30")).to_be_visible()
    views.get_by_role("link", name="Nur Sammlung (0)").click()
    expect(a.get_by_text("Alle deine Karten sind gerade", exact=False)).to_be_visible()
    print("  ✓ „Meine Inserate“ trennt Inserate, Erledigtes und Sammlung")

    # --- 320 px und Computer -------------------------------------------------------
    for size in [(320, 700), (1280, 900)]:
        a.set_viewport_size({"width": size[0], "height": size[1]})
        for path in ["/de/meine-inserate", "/en/meine-inserate", "/de/haendler?weitere=1", "/de/profil"]:
            a.goto(f"{BASE}{path}")
            no_overflow(a)
    print("  ✓ Nichts ragt seitlich heraus (320 und 1280 px, deutsch und englisch)")

    # --- Besucher ohne Händlerprofil: unverändert ---------------------------------
    v = b.new_context(**MOBILE).new_page()
    register(v, "besucher@example.invalid", "Besucher")
    v.goto(f"{BASE}/de/haendler")
    expect(v.get_by_role("heading", name="Händler werden", exact=True)).to_be_visible()
    expect(v.get_by_label("Name des Händlers (Shop-Name)")).to_have_value("")
    v.goto(f"{BASE}/de/meine-inserate")
    expect(v.get_by_text("Du hast noch keine Inserate.")).to_be_visible()
    print("  ✓ Für Besucher bleibt alles wie bisher")
    b.close()
