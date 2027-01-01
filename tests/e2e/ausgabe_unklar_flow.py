"""Warteplatz ohne klare Antwort: Das Personal wählt ausdrücklich „dieselbe Gruppe“ oder „nächste Gruppe“.

Tageskasse: Testserver desk_wait_mock.py, Aufruf: python3 tests/e2e/ausgabe_unklar_flow.py http://127.0.0.1:3005
Einlass: Testserver kasse_audit_mock.py (mit KASSE_AUDIT_PHASE_FILE), gleicher Aufruf mit dem Zusatz „einlass“. Beide frisch gestartet.
"""
import json, os, re, sys
from secrets import token_urlsafe
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
sent, net = [], {"ok": False}

with sync_playwright() as pw, pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"]) as b:
    p = b.new_page(viewport={"width": 390, "height": 844})
    p.goto(base + "/de/registrieren")
    p.get_by_label("E-Mail-Adresse").fill("desk-wait@example.com")
    p.get_by_label("Nickname").fill("UnklarTeam")
    p.get_by_label("Passwort", exact=True).fill("Aa1!" + token_urlsafe(24))
    p.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    p.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    p.get_by_role("button", name="Konto erstellen").click()
    p.get_by_label("Bestätigungscode").fill("123456")
    p.get_by_role("button", name="Konto aktivieren").click()
    expect(p).to_have_url(re.compile("/de/profil$"))

    def guard(route):
        """Ausgaben mitschreiben; ohne Netz kommt keine Antwort zurück."""
        body = route.request.post_data or ""
        if route.request.method == "POST" and '"persons":' in body and '"request":' in body:
            sent.append(json.loads(body)[0])
            if not net["ok"]:
                return route.abort()
        return route.continue_()

    def check(control, issue_name, number):
        """Gleiche Personenzahl, aber zwei verschiedene Gruppen: nie derselbe Platz ohne ausdrückliche Wahl."""
        sent.clear()
        net["ok"] = False
        issue = control.get_by_role("button", name=issue_name, exact=True)
        box = control.get_by_test_id("open-issue")
        issue.click()
        expect(box).to_be_visible()
        expect(issue).to_be_disabled()
        p.reload()  # die offene Ausgabe übersteht das Neuladen
        expect(box).to_be_visible()
        box.get_by_role("button", name=re.compile("^Dieselbe Gruppe")).click()
        for _ in range(50):
            if len(sent) == 2: break
            p.wait_for_timeout(100)
        assert len(sent) == 2 and sent[0] == sent[1], "Dieselbe Gruppe muss dieselbe Ausgabe wiederholen"
        expect(box.get_by_role("button", name=re.compile("^Nächste Gruppe"))).to_be_enabled()
        box.get_by_role("button", name=re.compile("^Nächste Gruppe")).click()
        expect(box).to_have_count(0)
        assert len(sent) == 2, "Neu beginnen darf noch nichts ausgeben"
        net["ok"] = bool(number)
        issue.click()
        if number:
            expect(p.get_by_test_id("private-desk-qr")).to_contain_text(number)
            expect(box).to_have_count(0)
        else:
            expect(box).to_be_visible()
        assert sent[2]["request"] != sent[0]["request"], "Die nächste Gruppe erbt den Platz"
        assert sent[2].get("code", sent[2].get("handoff")) != sent[0].get("code", sent[0].get("handoff")), "Die nächste Gruppe erbt den QR-Code"

    p.route("**/team/einlass/**", guard)
    if "einlass" in sys.argv:
        p.goto(base + "/de/team/einlass/c770cd6b-d38a-4269-ab29-d157e2c71f03?probe=1")
        # Nummern gibt es am Einlass nur während einer Pause
        p.get_by_role("button", name="Pause", exact=True).click()
        p.get_by_role("button", name="Bis zur Freigabe", exact=True).click()
        p.get_by_role("button", name=re.compile("^Pause starten")).click()
        check(p.get_by_test_id("entry-wait-control"), "Einlass-Wartelistennummer erstellen", None)
        print("ok  Einlass")
    else:
        p.goto(base + "/de/team/einlass")
        p.get_by_role("heading", name="Messe Kornwestheim").locator("..").get_by_role("link", name="Probe starten").click()
        p.get_by_role("link", name="Tageskassen-Steuerung", exact=True).click()
        check(p.get_by_test_id("desk-wait-control"), "Wartelistennummer erstellen", "K 1")
        # Platz angelegt, aber der QR-Code lässt sich nicht zeichnen: Nach dem Neuladen gibt es denselben Platz, keinen zweiten
        sent.clear()
        control, box = p.get_by_test_id("desk-wait-control"), p.get_by_test_id("open-issue")
        p.evaluate("() => { HTMLCanvasElement.prototype.toDataURL = () => { throw new Error('QR') } }")
        control.get_by_role("button", name="Wartelistennummer erstellen", exact=True).click()
        expect(box).to_be_visible()
        p.reload()
        expect(box).to_be_visible()
        box.get_by_role("button", name=re.compile("^Dieselbe Gruppe")).click()
        expect(p.get_by_test_id("private-desk-qr")).to_contain_text("K 2")
        expect(box).to_have_count(0)
        assert len(sent) == 2 and sent[0] == sent[1], "Nach dem QR-Fehler darf kein zweiter Platz entstehen"
        print("ok  Tageskasse, auch nach QR-Fehler")
