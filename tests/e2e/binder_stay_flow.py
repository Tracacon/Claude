"""Profil-Reihenfolge, Löschen im Schnellmenü und auf der Kartenseite: man bleibt auf derselben Binderseite. Nur lokaler Mock.
Aufruf: python3 tests/e2e/binder_stay_flow.py http://127.0.0.1:3005 [Bilderordner]"""
import json, os, re, secrets, sys, urllib.request
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else None
mock = os.environ.get("MOCK_URL", "http://127.0.0.1:54321")
binder_id = "00000000-0000-4000-8000-00000000b001"
binder_path = f"/de/u/KarteTest/binder/{binder_id}"
password = secrets.token_urlsafe(24)


def mock_post(path, payload, token=None):
    headers = {"Content-Type": "application/json", **({"Authorization": "Bearer " + token} if token else {})}
    with urllib.request.urlopen(urllib.request.Request(mock + path, json.dumps(payload).encode(), headers, method="POST")) as r:
        return json.load(r)


def shot(page, name):
    if out:
        os.makedirs(out, exist_ok=True)
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(out, f"{name}.png"))


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH", "/usr/bin/google-chrome"), args=["--no-sandbox", "--disable-dev-shm-usage"])
    page = browser.new_context(viewport={"width": 390, "height": 844}, has_touch=True, device_scale_factor=2, locale="de-DE").new_page()
    page.goto(base + "/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("scan@example.com")
    page.get_by_label("Nickname").fill("KarteTest")
    page.get_by_label("Passwort", exact=True).fill(password)
    page.get_by_label("Passwort wiederholen").fill(password)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    token = mock_post("/auth/v1/token?grant_type=password", {"email": "scan@example.com", "password": password})["access_token"]
    mock_post("/rest/v1/rpc/add_scanned_cards", {"p_binder": binder_id, "p_cards": [
        {"card_name": n, "condition": "near_mint", "quantity": q, "pocket": k} for n, q, k in [("Eins", 1, 0), ("Zwei", 3, 18), ("Drei", 1, 19), ("Vier", 1, 20)]]}, token)

    page.goto(base + "/de/profil")
    tabs = page.locator("#profil-inhalt").get_by_role("link")
    # Das erste Konto auf dem Testserver ist Verwaltung, kein Händler: vier Reiter
    expect(tabs).to_have_count(4)
    names = [t.split("(")[0].strip() for t in tabs.all_inner_texts()]
    assert names == ["Sammlung", "Inserate", "Beiträge", "Abzeichen"], names
    expect(tabs.first).to_have_attribute("aria-current", "page")
    shot(page, "profil-reihenfolge")
    for name, query in (("Inserate", "inserate"), ("Beiträge", "beitraege"), ("Abzeichen", "abzeichen")):
        page.locator("#profil-inhalt").get_by_role("link", name=re.compile(name)).click()
        expect(page).to_have_url(re.compile(rf"/de/profil\?tab={query}$"))
    page.locator("#profil-inhalt").get_by_role("link", name="Sammlung").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    print("  ✓ Profil öffnet die Sammlung; Reihenfolge stimmt")

    page.get_by_role("link", name=re.compile("Scan-Testbinder")).first.click()
    expect(page).to_have_url(re.compile(binder_path + "$"))
    picker = page.get_by_role("combobox", name="Zu einer Binderseite springen")
    picker.select_option("2")
    expect(picker).to_have_value("2")

    page.get_by_role("button", name=re.compile("Zwei")).click()
    sheet = page.get_by_role("dialog")
    shot(page, "schnellmenue")
    sheet.get_by_role("button", name="Löschen").click()
    expect(sheet.get_by_text("Alle 3 Exemplare werden gelöscht.")).to_be_visible()
    shot(page, "schnellmenue-frage")
    sheet.get_by_role("button", name="Abbrechen").click()
    for size in ((320, 568), (390, 844)):
        page.set_viewport_size({"width": size[0], "height": size[1]})
        sheet.get_by_role("button", name="Löschen").scroll_into_view_if_needed()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    sheet.get_by_role("button", name="Löschen").click()
    sheet.get_by_role("button", name="Ja, löschen").click()
    expect(page.get_by_role("dialog")).to_have_count(0)
    expect(page.get_by_role("button", name=re.compile("Zwei"))).to_have_count(0)
    expect(picker).to_have_value("2")
    expect(page.get_by_text("3 belegte Fächer", exact=False)).to_be_visible()
    print("  ✓ Löschen im Schnellmenü, man bleibt auf Seite 3")

    page.get_by_role("button", name=re.compile("Drei")).click()
    page.get_by_role("dialog").get_by_role("link", name="Ansehen").click()
    expect(page).to_have_url(re.compile(r"/de/marktplatz/[0-9a-f-]{36}$"))
    page.get_by_role("button", name="Löschen", exact=True).click()
    page.get_by_role("button", name="Ja, endgültig löschen").click()
    expect(page).to_have_url(re.compile(binder_path + "$"))
    expect(picker).to_have_value("2")
    expect(page.get_by_role("button", name=re.compile("Vier"))).to_be_in_viewport()
    expect(page.get_by_role("button", name=re.compile("Drei"))).to_have_count(0)
    page.get_by_role("button", name="Zurück").first.click()
    expect(page).to_have_url(re.compile(r"/de/profil(\?tab=sammlung)?$"))
    print("  ✓ Löschen auf der Kartenseite führt auf dieselbe Binderseite, danach Zurück zur Sammlung")

    page.get_by_role("link", name=re.compile("Scan-Testbinder")).first.click()
    page.locator("summary[aria-label='Weitere Binder-Optionen']").click()
    page.get_by_role("button", name="Binder löschen").click()
    expect(page.get_by_role("note")).to_contain_text("nicht öffentlich")
    shot(page, "binder-loeschen")
    page.get_by_role("button", name="Binder mit allen Karten löschen").click()
    expect(page.get_by_text("Alle 2 belegten Fächer", exact=False)).to_be_visible()
    shot(page, "binder-loeschen-frage")
    page.get_by_role("button", name="Ja, alles löschen").click()
    expect(page).to_have_url(re.compile(r"/de/profil\?tab=sammlung$"))
    expect(page.get_by_role("link", name=re.compile("Scan-Testbinder"))).to_have_count(0)
    browser.close()
print("  ✓ Ganzer Binder samt Karten gelöscht")
