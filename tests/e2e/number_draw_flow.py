# Zufallsgenerator: Losfarben, Nummern und Gewinne festlegen, ziehen, Beamerfenster, ohne Internet, 320 px.
# python3 tests/e2e/number_draw_flow.py http://127.0.0.1:3005 ./screenshots
import os, re, secrets, sys
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3005"
OUT = sys.argv[2] if len(sys.argv) > 2 else "screenshots"
os.makedirs(OUT, exist_ok=True)
PASSWORD = secrets.token_urlsafe(24)
EMAIL = "team@example.invalid"  # das erste Konto auf dem Testserver ist Admin


def add_range(page, color, first, last):
    page.get_by_label("Farbe der Lose").select_option(label=color)
    page.get_by_label("Von Nummer").fill(str(first))
    page.get_by_label("Bis Nummer").fill(str(last))
    page.get_by_role("button", name="Lose hinzufügen").click()


def add_prize(page, name, count):
    page.get_by_label("Gewinn", exact=True).fill(name)
    page.get_by_label("Wie oft?").fill(str(count))
    page.get_by_role("button", name="Gewinn hinzufügen").click()


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    c = b.new_context(viewport={"width": 390, "height": 844}, locale="de-DE", device_scale_factor=2)
    c.add_init_script("""(() => {
      window.drawAudioStarts = [];
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(...args) {
        window.drawAudioStarts.push(this.buffer?.duration ?? 0);
        return start.apply(this,args);
      };
    })()""")
    a = c.new_page()
    errors = []
    a.on("pageerror", lambda e: errors.append(str(e)))
    a.goto(f"{BASE}/de/registrieren")
    a.get_by_label("E-Mail-Adresse").fill(EMAIL)
    a.get_by_label("Nickname").fill("Buehnenteam")
    a.get_by_label("Passwort", exact=True).fill(PASSWORD)
    a.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    a.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    a.get_by_role("button", name="Konto erstellen").click()
    a.get_by_label("Bestätigungscode").fill("123456")
    a.get_by_role("button", name="Konto aktivieren").click()
    expect(a).to_have_url(re.compile(r"/de/profil$"))

    a.goto(f"{BASE}/de/team")
    a.get_by_role("link", name=re.compile("Zufallsgenerator")).click()
    expect(a.get_by_role("heading", name="Zufallsgenerator")).to_be_visible()
    expect(a.get_by_text("Leg zuerst Lose und Gewinne fest.")).to_be_visible()

    add_range(a, "Rot", 9, 3)
    expect(a.get_by_text("„Bis“ darf nicht kleiner sein", exact=False)).to_be_visible()
    add_range(a, "Rot", 101, 102)
    add_range(a, "Rot", 102, 110)
    expect(a.get_by_text("Diese Farbe hat schon Lose mit diesen Nummern.")).to_be_visible()
    add_range(a, "Gelb", 101, 102)
    add_range(a, "Blau", 1, 50)
    a.get_by_role("button", name="Blau 1 bis 50 entfernen").click()
    expect(a.get_by_text("4 Lose sind im Lostopf.")).to_be_visible()
    add_prize(a, "Booster-Display", 1)
    add_prize(a, "Falsch", 1)
    a.get_by_role("button", name="Falsch entfernen").click()
    add_prize(a, "Booster-Pack", 2)
    expect(a.get_by_text("Insgesamt werden 3 Lose gezogen.")).to_be_visible()
    a.screenshot(path=f"{OUT}/ziehung-1-vorbereitung.png", full_page=True)
    print("  ✓ Losfarben, Nummern und Gewinne festgelegt")

    with c.expect_page() as popup:
        a.get_by_role("button", name="Beamerfenster öffnen").click()
    stage = popup.value
    stage.set_viewport_size({"width": 1280, "height": 720})
    expect(stage.get_by_text("Die nächste Ziehung folgt.")).to_be_visible()
    expect(stage.locator(".tc-number-board")).to_be_visible()
    expect(stage.locator(".tc-park-scene")).to_be_attached()
    stage.screenshot(path=f"{OUT}/ziehung-0-wartebild.png")
    viewport = stage.locator(".tc-number-board").bounding_box()
    assert abs(viewport["width"] / viewport["height"] - 16 / 9) < .02, viewport

    expect(stage.get_by_role("button", name="Ton aktivieren")).to_be_disabled()
    expect(stage.get_by_text("Keine Tonspur geladen – die Ziehung bleibt stumm.")).to_be_visible()
    stage.get_by_role("slider", name=re.compile("Lautstärke")).fill("55")
    expect(stage.get_by_text("55%")).to_be_visible()
    c.set_offline(True)
    a.get_by_role("button", name="Los ziehen für Booster-Display").click()
    number = a.get_by_test_id("drawn-number")
    ticket = lambda: f"{a.get_by_test_id('drawn-color').inner_text()} {number.inner_text()}"
    on_stage = lambda text: expect(stage.locator("[data-stage-color]")).to_have_text(re.compile(rf"{text.split()[0]}\s*{text.split()[1]}$", re.I))
    first = ticket()
    assert re.fullmatch(r"(ROT|GELB) 10[12]", first), first
    expect(stage.locator("[data-stage-intro]")).to_be_visible()
    expect(stage.locator("[data-stage-number]")).to_be_hidden()
    assert stage.evaluate("window.drawAudioStarts.length") == 0, "Alter Ersatzsound spielt noch"
    stage.wait_for_timeout(600)
    expect(stage.locator("[data-stage-number]")).to_be_hidden()
    stage.screenshot(path=f"{OUT}/ziehung-1-spannung.png")
    expect(stage.locator("[data-stage-card]")).to_be_visible(timeout=8000)
    on_stage(first)
    expect(stage.locator("[data-stage-card]")).to_contain_text("Booster-Display")
    stage.wait_for_timeout(900)
    stage.screenshot(path=f"{OUT}/ziehung-2-beamer.png")
    stage.emulate_media(reduced_motion="reduce")
    expect(stage.locator("[data-stage-intro]")).to_be_hidden()
    expect(stage.locator("[data-stage-number]")).to_be_visible()
    stage.emulate_media(reduced_motion="no-preference")
    a.screenshot(path=f"{OUT}/ziehung-3-gezogen.png", full_page=True)
    # Fehlerreproduktion: bestehende Ziehung darf die Tonspurwahl nicht sperren.
    import wave
    test_audio = f"{OUT}/tonspur-probe.wav"
    with wave.open(test_audio, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(16000)
        w.writeframes(b"\x00\x00" * 16000 * 6)
    expect(stage.locator("button").filter(has_text="Tonspur auswählen")).to_be_enabled()
    stage.get_by_label("Tonspur auswählen", exact=True).set_input_files(test_audio)
    expect(stage.get_by_text("Eigene Tonspur: tonspur-probe.wav")).to_be_visible(timeout=5000)
    on_stage(first)
    assert ticket() == first
    stage.get_by_role("button", name="Ton aktivieren").click()
    expect(stage.get_by_text("Ton bereit")).to_be_visible(timeout=5000)
    stage.get_by_role("button", name="Sound testen").click()
    assert stage.evaluate("window.drawAudioStarts.some(d => Math.abs(d - 6) < .05)"), "Import-Ton fehlt"
    # Zweites Fenster darf nicht zugleich dieselbe MP3 abspielen.
    c.set_offline(False)
    stage2 = c.new_page()
    stage2.goto(stage.url)
    expect(stage2.get_by_text("Eigene Tonspur: tonspur-probe.wav")).to_be_visible(timeout=5000)
    stage2.get_by_role("button", name="Ton aktivieren").click()
    expect(stage2.get_by_text("Ton nicht verfügbar – anderes Beamerfenster schließen und erneut versuchen")).to_be_visible(timeout=5000)
    assert stage2.evaluate("window.drawAudioStarts.length") == 0
    stage2.close()
    c.set_offline(True)
    first_sounds = stage.evaluate("window.drawAudioStarts.length")
    stage.get_by_role("button", name="Vollbild starten").click()
    # Headless-Chromium-Ausgaben ohne Fullscreen-API müssen den bestehenden
    # Fallback anzeigen; auf echter Browserinstallation bleibt Vollbild Pflicht.
    if os.environ.get("CHROME_NO_FULLSCREEN") == "1":
        expect(stage.locator("[data-stage-controls]").get_by_role("status")).to_contain_text("Vollbild konnte nicht gestartet werden")
    else:
        expect(stage.locator("[data-stage-screen]")).to_have_attribute("data-presenting", "true")
    stage.wait_for_timeout(3000)
    assert stage.evaluate("window.drawAudioStarts.length") == first_sounds, "Vollbild wiederholt Ton"
    card, bar = stage.locator("[data-stage-card]").bounding_box(), stage.locator(".tc-stage-bar").bounding_box()
    height = stage.evaluate("innerHeight")
    assert card["y"] >= bar["y"] + bar["height"] - 1 and card["y"] + card["height"] <= height, (card, bar, height)
    stage.screenshot(path=f"{OUT}/ziehung-5-{'fenster' if os.environ.get('CHROME_NO_FULLSCREEN') == '1' else 'vollbild'}.png")
    a.get_by_role("button", name="Nicht da · neu ziehen").click()
    second = ticket()
    assert second != first
    expect(stage.locator("[data-stage-number]")).to_be_visible(timeout=12000)
    on_stage(second)
    assert stage.evaluate("window.drawAudioStarts.length") == first_sounds + 1, "Neuziehung ohne Ton"
    assert abs(stage.evaluate("window.drawAudioStarts.at(-1)") - 6.56) < .03, "Rücksetzton und MP3 nicht verbunden"
    assert abs(float(stage.locator("[data-stage-reveal]").evaluate("el => el.style.getPropertyValue('--tc-draw-reveal')").rstrip("s")) - 2.96) < .01
    if os.environ.get("CHROME_NO_FULLSCREEN") != "1":
        stage.evaluate("document.exitFullscreen()")
    expect(stage.get_by_role("button", name="Tonspur entfernen")).to_be_enabled()
    stage.get_by_role("button", name="Tonspur entfernen").click()
    expect(stage.get_by_text("Keine Tonspur geladen – die Ziehung bleibt stumm.")).to_be_visible()
    on_stage(second)
    assert ticket() == second
    expect(stage.get_by_role("button", name="Ton aktivieren")).to_be_disabled()
    muted_sounds = stage.evaluate("window.drawAudioStarts.length")
    a.get_by_role("button", name="Gewinn übergeben").click()
    expect(stage.get_by_text("Die nächste Ziehung folgt.")).to_be_visible()
    seen = {first, second}
    for _ in range(2):
        a.get_by_role("button", name="Los ziehen für Booster-Pack").click()
        seen.add(ticket())
        a.get_by_role("button", name="Gewinn übergeben").click()
    assert stage.evaluate("window.drawAudioStarts.length") == muted_sounds, "Stumm schaltet nicht ab"
    assert len(seen) == 4, seen
    expect(a.get_by_text("Alle Gewinne sind vergeben.")).to_be_visible()
    c.set_offline(False)
    print("  ✓ Ziehen, Nicht da, Übergeben und Beamer, auch ohne Internet; kein Los doppelt")

    a.reload()
    expect(a.get_by_text("Alle Gewinne sind vergeben.")).to_be_visible()
    for width in (320, 390, 1280):
        a.set_viewport_size({"width": width, "height": 800})
        assert a.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    a.set_viewport_size({"width": 390, "height": 844})
    a.screenshot(path=f"{OUT}/ziehung-4-liste.png", full_page=True)
    a.get_by_role("button", name="Ziehungen löschen").click()
    a.get_by_role("button", name="Ja, löschen").click()
    expect(a.get_by_role("button", name="Los ziehen für Booster-Display")).to_be_visible()
    expect(a.get_by_text("4 Lose sind im Lostopf.")).to_be_visible()
    print("  ✓ Nach Neuladen noch da, Probe löschbar, nichts ragt heraus")

    # Datei erneut laden und Persistenz prüfen.
    stage.get_by_label("Tonspur auswählen", exact=True).set_input_files(test_audio)
    expect(stage.get_by_text("Eigene Tonspur: tonspur-probe.wav")).to_be_visible(timeout=5000)
    # Datei bleibt auch nach Neuladen und ohne Internet verfügbar.
    stage.reload()
    expect(stage.get_by_text("Eigene Tonspur: tonspur-probe.wav")).to_be_visible(timeout=5000)
    stage.get_by_role("button", name="Ton aktivieren").click()
    expect(stage.get_by_text("Ton bereit")).to_be_visible()
    c.set_offline(True)
    a.get_by_role("button", name="Los ziehen für Booster-Display").click()
    expect(stage.locator("[data-stage-number]")).to_be_hidden()
    assert stage.locator("[data-stage-reveal]").evaluate("el => el.style.getPropertyValue('--tc-draw-reveal')") == "2.4s"
    expect(stage.locator("[data-stage-number]")).to_be_visible(timeout=6000)
    assert stage.evaluate("window.drawAudioStarts.some(d => Math.abs(d - 6) < .05)"), "Import-Ton fehlt"
    sound_before_claim = stage.evaluate("window.drawAudioStarts.length")
    a.get_by_role("button", name="Gewinn übergeben").click()
    expect(stage.get_by_text("Die nächste Ziehung folgt.")).to_be_visible()
    stage.wait_for_timeout(300)
    assert stage.evaluate("window.drawAudioStarts.length") == sound_before_claim + 1, "Bestätigungston fehlt"
    assert abs(stage.evaluate("window.drawAudioStarts.at(-1)") - .66) < .03
    c.set_offline(False)
    stage.reload()
    expect(stage.get_by_text("Eigene Tonspur: tonspur-probe.wav")).to_be_visible(timeout=5000)
    assert stage.evaluate("window.drawAudioStarts.length") == 0, "Historische Aktion erzeugt Ton"
    stage.get_by_role("button", name="Tonspur entfernen").click()
    expect(stage.get_by_text("Eigene Tonspur: tonspur-probe.wav")).to_have_count(0)
    c.set_offline(False)
    print("  ✓ Eigene Tonspur lokal gespeichert; 2,4-s-Wechsel und Offline-Ziehung funktionieren")

    g = b.new_context().new_page()
    g.goto(f"{BASE}/de/team/zufallsgenerator")
    expect(g.get_by_role("heading", name="Zufallsgenerator")).to_have_count(0)
    assert not errors, errors
    print("  ✓ Für Gäste nicht erreichbar")
    b.close()
