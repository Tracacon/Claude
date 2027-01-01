"""Karten ohne Binder schnell einsortieren: einzeln, mehrere, neuer Binder, Rückgängig, Kartenseite. Nur lokaler Mock.
Aufruf: python3 tests/e2e/binder_move_flow.py http://127.0.0.1:3005 pc|android|iphone [Ordner für Bilder]  (Mock vorher neu starten)"""
import json
import os
import re
import secrets
import sys
import urllib.request

from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
which = sys.argv[2] if len(sys.argv) > 2 else "pc"
mock = os.environ.get("MOCK_URL", "http://127.0.0.1:54321")
shots = sys.argv[3] if len(sys.argv) > 3 else None
password = secrets.token_urlsafe(24)


def mock_post(path, payload, token=None):
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(mock + path, json.dumps(payload).encode(), headers, method="POST")
    with urllib.request.urlopen(req) as response:
        return json.load(response)


with sync_playwright() as pw:
    devices = {"pc": {"viewport": {"width": 1280, "height": 800}}, "android": pw.devices["Pixel 7"], "iphone": pw.devices["iPhone 13"]}
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH", "/usr/bin/google-chrome"), args=["--no-sandbox", "--disable-dev-shm-usage"])
    page = browser.new_context(**devices[which]).new_page()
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
    auth = mock_post("/auth/v1/token?grant_type=password", {"email": "scan@example.com", "password": password})
    token = auth["access_token"]
    mock_post("/rest/v1/rpc/add_scanned_cards", {"p_binder": None, "p_cards": [
        {"card_name": f"Karte {n}", "condition": "near_mint", "quantity": 1} for n in "ABCDE"]}, token)

    def where():
        rows = mock_post("/rest/v1/rpc/profile_collection", {"p_nickname": "KarteTest"}, token)
        names = {b["id"]: b["name"] for b in mock_post("/rest/v1/rpc/my_binders", {}, token)}
        return {r["title"][-1]: names.get(r.get("binder_id")) for r in rows}

    def shot(name):
        if shots:
            page.screenshot(path=f"{shots}/{name}-{which}.png")

    def card(letter):
        return page.get_by_role("button", name=f"Karte Karte {letter}", exact=True)

    notice = page.get_by_test_id("binder-moved")

    # 1. Neuer Binder direkt aus dem Kartenmenü, die Karte liegt gleich drin
    page.goto(f"{base}/de/u/KarteTest/binder/ohne")
    card("A").click()
    dialog = page.get_by_role("dialog", name="Karte A")
    dialog.get_by_role("button", name="+ Neuer Binder").click()
    dialog.get_by_label("Name des neuen Binders").fill("Tauschbinder")
    shot("neu")
    dialog.get_by_role("button", name="Anlegen").click()
    expect(notice).to_contain_text("Karte liegt jetzt in „Tauschbinder“.")
    expect(dialog).to_have_count(0)
    expect(card("A")).to_have_count(0)
    assert where()["A"] == "Tauschbinder", where()
    print("  ✓ Neuer Binder aus dem Kartenmenü")

    # 2. Zwei Handgriffe: Karte, Binder. Danach Rückgängig.
    card("B").click()
    dialog = page.get_by_role("dialog", name="Karte B")
    expect(dialog.get_by_role("button", name="Tauschbinder")).to_be_visible()
    expect(dialog.get_by_role("link", name="Ansehen")).to_be_visible()
    shot("menue")
    dialog.get_by_role("button", name="Tauschbinder").click()
    expect(card("B")).to_have_count(0)
    assert where()["B"] == "Tauschbinder", where()
    notice.get_by_role("button", name="Rückgängig").click()
    expect(card("B")).to_be_visible()
    expect(notice).to_have_count(0)
    assert where()["B"] is None, where()
    print("  ✓ Karte antippen, Binder antippen, Rückgängig")

    # 3. Mehrere auf einmal; in einen privaten Binder ohne Rückgängig (die Karten würden wieder sichtbarer)
    page.get_by_role("button", name="Mehrere einsortieren").click()
    bar = page.get_by_test_id("binder-select-bar")
    expect(bar.get_by_role("button", name="Scan-Testbinder")).to_have_count(0)
    card("B").click()
    card("C").click()
    expect(bar).to_contain_text("2 ausgewählt")
    expect(card("B")).to_have_attribute("aria-pressed", "true")
    page.wait_for_timeout(1500)  # der Hinweis „App aufs Handy holen“ darf die Auswahl nicht verdecken
    shot("mehrere")
    button = bar.get_by_role("button", name="Scan-Testbinder")
    box = button.bounding_box()
    top = page.evaluate("([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent", [box["x"] + box["width"] / 2, box["y"] + box["height"] - 8])
    assert top == "Scan-Testbinder", f"Knopf verdeckt: {top}"
    button.click()
    expect(notice).to_contain_text("2 Karten liegen jetzt in „Scan-Testbinder“.")
    expect(notice.get_by_role("button", name="Rückgängig")).to_have_count(0)
    expect(bar).to_have_count(0)
    shot("fertig")
    now = where()
    assert now["B"] == now["C"] == "Scan-Testbinder" and now["D"] is None, now
    print("  ✓ Mehrere Karten gemeinsam")

    # 4. Kartenseite: ohne „Bearbeiten“
    rows = mock_post("/rest/v1/rpc/profile_collection", {"p_nickname": "KarteTest"}, token)
    ids = {r["title"][-1]: r["id"] for r in rows}
    page.goto(f"{base}/de/marktplatz/{ids['D']}")
    page.get_by_role("button", name="In einen Binder legen").click()
    shot("kartenseite")
    page.get_by_role("button", name="Tauschbinder").click()
    expect(page.get_by_text("Karte liegt jetzt in „Tauschbinder“.")).to_be_visible()
    expect(page.get_by_role("button", name="In anderen Binder legen")).to_be_visible()
    assert where()["D"] == "Tauschbinder", where()
    print("  ✓ Kartenseite")

    # 5. Letzte Karte: danach ist „Ohne Binder“ leer. Aus einem Binder in den nächsten, Rückgängig ins alte Fach
    page.goto(f"{base}/de/u/KarteTest/binder/ohne")
    card("E").click()
    page.get_by_role("dialog").get_by_role("button", name="Tauschbinder").click()
    expect(page.get_by_text("Alles einsortiert.")).to_be_visible()
    notice.get_by_role("link", name="Binder öffnen").click()
    expect(page.get_by_role("heading", name="Tauschbinder")).to_be_visible()
    card("D").click()
    dialog = page.get_by_role("dialog", name="Karte D")
    dialog.get_by_role("button", name="In anderen Binder legen").click()
    expect(dialog.get_by_role("button", name="Tauschbinder")).to_have_count(0)
    dialog.get_by_role("button", name="Scan-Testbinder").click()
    expect(card("D")).to_have_count(0)
    assert where()["D"] == "Scan-Testbinder", where()
    # Privat → öffentlich lehnt die Datenbank ab: verständliche Meldung, Karte bleibt
    page.goto(f"{base}/de/u/KarteTest/binder/00000000-0000-4000-8000-00000000b001")
    card("D").click()
    dialog = page.get_by_role("dialog", name="Karte D")
    dialog.get_by_role("button", name="In anderen Binder legen").click()
    dialog.get_by_role("button", name="Tauschbinder").click()
    expect(dialog.get_by_text("würde dadurch sichtbarer")).to_be_visible()
    assert where()["D"] == "Scan-Testbinder", where()
    print("  ✓ Von Binder zu Binder, Schutz privater Karten")
    browser.close()
print("OK", which)
