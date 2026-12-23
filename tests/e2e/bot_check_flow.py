# Schutz vor Bots: Registrieren, Code erneut senden, Anmelden, Passwort vergessen mit eingeschalteter Prüfung.
# Testserver mit MOCK_CAPTCHA=1, App mit TURNSTILE_SITE_KEY=test starten (siehe README.md):
# python3 tests/e2e/bot_check_flow.py http://127.0.0.1:3005 ./screenshots
import os, re, secrets, sys
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3005"
OUT = sys.argv[2] if len(sys.argv) > 2 else "screenshots"
os.makedirs(OUT, exist_ok=True)
PASSWORD = secrets.token_urlsafe(24)
MOBILE = {"viewport": {"width": 390, "height": 844}, "locale": "de-DE", "is_mobile": True, "has_touch": True, "device_scale_factor": 2}

# Nachgestelltes Turnstile: antwortet nach DELAY ms mit einem neuen, einmaligen Ergebnis; ASK = Kästchen
FAKE = """
(() => {
  const all = {}; let n = 0;
  const run = (w) => { clearTimeout(w.timer); w.timer = setTimeout(() => {
    if (window.__ask) {
      w.o["before-interactive-callback"]();
      const b = document.createElement("button"); b.type = "button"; b.textContent = "Ich bin ein Mensch";
      b.onclick = () => { b.remove(); w.o.callback("ok-" + crypto.randomUUID()); };
      w.el.append(b);
    } else w.o.callback("ok-" + crypto.randomUUID());
  }, window.__delay ?? 50); };
  window.turnstile = {
    render: (el, o) => { const id = "w" + n++; all[id] = { el, o }; window.__renders = n; run(all[id]); return id; },
    reset: (id) => run(all[id]),
    remove: (id) => { clearTimeout(all[id].timer); delete all[id]; },
  };
})();
"""


def context(b, script="fake", init=""):
    c = b.new_context(**MOBILE)
    if init:
        c.add_init_script(init)
    c.route("https://challenges.cloudflare.com/**", lambda r: r.fulfill(content_type="text/javascript", body=FAKE) if script == "fake" else r.abort())
    return c.new_page()


def login(page, password):
    page.get_by_label("E-Mail-Adresse").fill("bot@example.invalid")
    page.get_by_label("Passwort", exact=True).fill(password)
    page.get_by_role("button", name="Anmelden").click()


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])

    # Schneller abgeschickt als geprüft: Das Formular wartet und geht von selbst raus
    a = context(b, init="window.__delay = 2000")
    a.goto(f"{BASE}/de/registrieren")
    a.get_by_label("E-Mail-Adresse").fill("bot@example.invalid")
    a.get_by_label("Nickname").fill("Mensch")
    a.get_by_label("Passwort", exact=True).fill(PASSWORD)
    a.get_by_label("Passwort wiederholen").fill(PASSWORD)
    a.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    a.get_by_role("button", name="Konto erstellen").click()
    # Fehler im Formular (Regeln fehlen): danach läuft die Prüfung neu
    expect(a.get_by_text("Bitte akzeptiere die Community-Regeln.")).to_be_visible()
    a.get_by_label("Passwort", exact=True).fill(PASSWORD)
    a.get_by_label("Passwort wiederholen").fill(PASSWORD)
    a.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    a.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    a.get_by_role("button", name="Konto erstellen").click()
    expect(a.get_by_label("Bestätigungscode")).to_be_visible()
    for _ in range(2):  # zweimal hintereinander braucht zwei Ergebnisse
        a.get_by_role("button", name="Code erneut senden").click()
        expect(a.get_by_text("Die Sicherheitsprüfung hat nicht geklappt", exact=False)).to_have_count(0)
        a.wait_for_timeout(2600)
    a.get_by_label("Bestätigungscode").fill("123456")
    a.get_by_role("button", name="Konto aktivieren").click()
    expect(a).to_have_url(re.compile(r"/de/profil$"))
    print("  ✓ Registrieren und Code erneut senden mit Prüfung")

    # Anmelden: falsches Passwort, dann richtig (jeder Versuch ein neues Ergebnis)
    c = context(b)
    c.goto(f"{BASE}/de/anmelden")
    login(c, "falsch-falsch")
    expect(c.locator(".error")).to_be_visible()
    expect(c.get_by_text("Die Sicherheitsprüfung hat nicht geklappt", exact=False)).to_have_count(0)
    login(c, PASSWORD)
    expect(c).to_have_url(re.compile(r"/de/profil$"))
    print("  ✓ Anmelden, auch im zweiten Versuch")

    # Kästchen nötig: Hinweis, nach dem Tippen geht es von selbst weiter
    d = context(b, init="window.__ask = true; window.__delay = 600")
    d.goto(f"{BASE}/de/anmelden")
    login(d, PASSWORD)
    expect(d.get_by_text("Bitte bestätige kurz, dass du ein Mensch bist.")).to_be_visible()
    d.screenshot(path=f"{OUT}/bot-1-kaestchen.png")
    d.get_by_role("button", name="Ich bin ein Mensch").click()
    expect(d).to_have_url(re.compile(r"/de/profil$"))
    print("  ✓ Kästchen bestätigt, Anmeldung läuft weiter")

    # Passwort vergessen
    e = context(b)
    e.goto(f"{BASE}/de/passwort-vergessen")
    e.get_by_label("E-Mail-Adresse").fill("bot@example.invalid")
    e.get_by_role("button", name=re.compile("Code")).click()
    expect(e.locator("input[name=token]")).to_be_visible()
    print("  ✓ Passwort vergessen mit Prüfung")

    # Cloudflare blockiert (z. B. Werbeblocker): klare Meldung statt Hängenbleiben
    f = context(b, script="blocked")
    f.goto(f"{BASE}/de/anmelden")
    login(f, PASSWORD)
    expect(f.get_by_text("Die Sicherheitsprüfung hat nicht geklappt", exact=False)).to_be_visible()
    f.screenshot(path=f"{OUT}/bot-2-blockiert.png")
    print("  ✓ Ohne Prüfung keine Anmeldung, aber eine verständliche Meldung")
    b.close()
