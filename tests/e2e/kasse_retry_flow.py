"""Kasse nach Netzabbruch: Der nächste Kunde bekommt nie Personenzahl oder QR-Code des vorigen.

Testserver: KASSE_AUDIT_PHASE_FILE=<datei> python3 tests/e2e/kasse_audit_mock.py 54321 (frisch gestartet).
Aufruf: python3 tests/e2e/kasse_retry_flow.py http://127.0.0.1:3005
"""
import json, os, re, sys
from secrets import token_urlsafe
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
event = "c770cd6b-d38a-4269-ab29-d157e2c71f03"
sent, online = [], {"ok": False}

with sync_playwright() as pw, pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as b:
    p = b.new_page(viewport={"width": 390, "height": 844})
    p.goto(base + "/de/registrieren")
    p.get_by_label("E-Mail-Adresse").fill("staff-retry@example.com")
    p.get_by_label("Nickname").fill("RetryStaff")
    p.get_by_label("Passwort", exact=True).fill("Aa1!" + token_urlsafe(24))
    p.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    p.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    p.get_by_role("button", name="Konto erstellen").click()
    p.get_by_label("Bestätigungscode").fill("123456")
    p.get_by_role("button", name="Konto aktivieren").click()
    expect(p).to_have_url(re.compile("/de/profil$"))

    def guard(route):
        """Nur die Ausgabe für Direktkunden mitschreiben und das Netz dafür kappen."""
        body = route.request.post_data or ""
        if route.request.method == "POST" and '"direct":true' in body:
            sent.append(json.loads(body)[0])
            return route.abort()
        return route.continue_()

    p.route("**/team/einlass/**", guard)
    p.goto(base + f"/de/team/einlass/{event}?probe=1&tageskasse=1")
    calc = p.get_by_test_id("kasse-rechner")

    def sell(persons):
        for _ in range(persons):
            calc.get_by_role("button", name=re.compile("Erwachsene.*€")).first.click()
        calc.get_by_role("button", name="Passend").click()
        pay()

    def pay():
        n = len(sent)
        calc.get_by_test_id("rechner-pay").click()
        for _ in range(50):
            if len(sent) > n: break
            p.wait_for_timeout(100)
        expect(calc.get_by_test_id("rechner-pay")).to_be_enabled()

    sell(2)
    pay()
    assert len(sent) == 2 and sent[0] == sent[1], "Derselbe Kunde muss dieselbe Ausgabe wiederholen"
    calc.get_by_role("button", name="Leeren").click()
    sell(2)
    assert sent[2]["request"] != sent[0]["request"] and sent[2]["handoff"] != sent[0]["handoff"], "Nächster Kunde erbt den QR-Code"
    calc.get_by_role("button", name=re.compile("Erwachsene.*€")).first.click()
    calc.get_by_role("button", name="Passend").click()
    pay()
    assert sent[3]["persons"] == 3 and sent[3]["request"] != sent[2]["request"], "Falsche Personenzahl"
    print("OK: Wiederholung nur für denselben Kunden; neuer Kunde und andere Personenzahl bekommen eine eigene Ausgabe")
