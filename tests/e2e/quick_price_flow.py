"""Preis im Schnellmenü des Binders: 12.50 und 12,50 sind 12,50 €, Fehler bleiben sichtbar. Nur lokaler Mock.
Aufruf: python3 tests/e2e/quick_price_flow.py http://127.0.0.1:3005 [Bilderordner]"""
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
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    token = mock_post("/auth/v1/token?grant_type=password", {"email": "scan@example.com", "password": password})["access_token"]
    mock_post("/rest/v1/rpc/add_scanned_cards", {"p_binder": binder_id, "p_cards": [
        {"card_name": n, "condition": "near_mint", "quantity": q, "pocket": k} for n, q, k in [("Eins", 1, 0), ("Zwei", 3, 18), ("Drei", 1, 19), ("Vier", 1, 20)]]}, token)

    page.goto(base + binder_path)
    page.get_by_role("button", name=re.compile("Eins")).click()
    sheet = page.get_by_role("dialog")
    sheet.get_by_role("button", name=re.compile("Verkauf$")).click()
    field = sheet.locator("input[inputmode=decimal]")
    save = sheet.get_by_role("button", name="Übernehmen")
    done = sheet.get_by_role("status")
    sent = []
    page.on("request", lambda r: sent.append(r.post_data) if r.method == "POST" else None)
    for text, shown in (("12.50", "12,50"), ("12,50", "12,50"), ("1.250,00", "1.250,00")):
        field.fill(text)
        expect(done).to_have_count(0)
        save.click()
        expect(done).to_be_visible()
        expect(sheet.get_by_text(re.compile(rf"^{re.escape(shown)}\s€$"))).to_be_visible()
        print(f"  ✓ {text} erscheint im Binder als {shown} €")
    before = len(sent)
    field.fill("12,505")
    save.click()
    expect(sheet.get_by_text("Bitte gib einen gültigen Preis ein", exact=False)).to_be_visible()
    assert len(sent) == before
    print("  ✓ Unklarer Preis wird abgelehnt und nicht gesendet")
    page.route("**/*", lambda route: route.abort() if route.request.method == "POST" else route.continue_())
    field.fill("13")
    save.click()
    expect(sheet.get_by_text("Etwas ist schiefgelaufen", exact=False)).to_be_visible()
    expect(field).to_have_value("13")
    print("  ✓ Netz weg: Meldung statt Fehlerseite, der Preis bleibt stehen")
    browser.close()
print("Preis im Schnellmenü: alles in Ordnung")
