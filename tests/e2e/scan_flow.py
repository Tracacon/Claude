"""Oberflächentest KI-Kartenscanner im echten Browser.

Ohne Bilderkennung von Cloudflare liest der Testserver die Karte aus CARD_SCAN_TEST_READING,
die Kartendatenbank ersetzt ein kleiner Testserver (TCGDEX_API_URL). Siehe tests/e2e/README.md.
Aufruf: python3 tests/e2e/scan_flow.py http://127.0.0.1:3005 [screenshot-ordner]
"""

import os
import re
import sys
import json
import tempfile
import urllib.request

from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3005"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
step_no = 0


def step(name):
    global step_no
    step_no += 1
    print(f"  ✓ {step_no:02d} {name}")


def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        page.screenshot(path=os.path.join(SHOTS, f"{name}.png"), full_page=False)


tmp = tempfile.mkdtemp()
photo = os.path.join(tmp, "karte.jpg")
Image.new("RGB", (900, 1260), (200, 160, 60)).save(photo, "JPEG")


def card_image(w, h, seed=0):
    """Karte mit Muster (genug Kontrast für die automatische Erkennung)"""
    img = Image.new("RGB", (w, h), (40, 40, 60))
    d = ImageDraw.Draw(img)
    for i in range(0, w + h, 24):
        d.line([(i, 0), (i - h, h)], fill=(220, 180 - seed * 10, 60), width=10)
    d.rectangle([w // 6, h // 8, w * 5 // 6, h // 2], fill=(240, 240, 240))
    return img


# Binder-Seite: 3 × 3 Karten, ein Fach leer
page_photo = os.path.join(tmp, "seite.jpg")
sheet_img = Image.new("RGB", (1260, 1760), (25, 25, 30))
for i in range(9):
    if i == 4:
        continue
    sheet_img.paste(card_image(400, 560, i), ((i % 3) * 420 + 10, (i // 3) * 586 + 10))
sheet_img.save(page_photo, "JPEG")

# Simulierte Kamera (Format y4m, wie Chrome es braucht), 2 Bilder pro Sekunde:
# 8 s eine Karte, 2 s leerer Rahmen (Karte raus), dieselbe Karte noch einmal (zweites Exemplar),
# wieder 2 s leer, dann lange ein drittes Exemplar – von Hand gehalten: schräg, näher als der Rahmen,
# Daumen auf der unteren Kante, leicht zitternd (wird per „Rückgängig“ wieder entfernt)
video = os.path.join(tmp, "kamera.y4m")


def yuv(img):
    y, cb, cr = img.convert("YCbCr").split()
    return y.tobytes() + cb.resize((320, 240)).tobytes() + cr.resize((320, 240)).tobytes()


empty = Image.new("RGB", (640, 480), (30, 30, 35))
cam = empty.copy()
cam.paste(card_image(300, 420), (170, 30))


def in_hand(k):
    """Karte in der Hand: 7° schräg, Daumen verdeckt ein Stück der unteren Kante, je Bild 1–2 Punkte verwackelt"""
    card = card_image(300, 420).convert("RGBA")
    ImageDraw.Draw(card).ellipse([50, 380, 140, 460], fill=(215, 160, 125, 255))
    card = card.rotate(7, expand=True, resample=Image.BICUBIC)
    frame = Image.new("RGB", (640, 480), (90, 75, 70))
    frame.paste(card, (320 - card.width // 2 + k % 3 - 1, 240 - card.height // 2 + (k * 2) % 3 - 1), card)
    return frame


hand = [in_hand(k) for k in range(120)]
with open(video, "wb") as f:
    f.write(b"YUV4MPEG2 W640 H480 F2:1 Ip A1:1 C420jpeg\n")
    for frame in [cam] * 16 + [empty] * 4 + [cam] * 16 + [empty] * 4 + hand:
        f.write(b"FRAME\n" + yuv(frame))

MOCK = os.environ.get("MOCK_URL", "http://127.0.0.1:54321")


def saved():
    with urllib.request.urlopen(f"{MOCK}/test/scanned-saves") as r:
        return json.load(r)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=[
        "--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
        f"--use-file-for-fake-video-capture={video}"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, locale="de-DE", permissions=["camera"], has_touch=True)
    page = ctx.new_page()
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("scan@example.com")
    page.get_by_label("Nickname").fill("scanfan")
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    step("Angemeldet")

    page.goto(f"{BASE}/de/marktplatz/neu")
    expect(page.get_by_role("heading", name="Karten hinzufügen")).to_be_visible()
    expect(page.get_by_role("link", name=re.compile("^Karten scannen"))).to_have_attribute("href", re.compile(r"/de/scannen$"))
    expect(page.get_by_role("link", name=re.compile("^Binder-Seite scannen"))).to_have_attribute("href", re.compile(r"/de/scannen\?modus=seite$"))
    shot(page, "scan-00-auswahl")
    step("Auswahl: scannen, Binder-Seite oder von Hand")
    page.get_by_role("link", name=re.compile("^Von Hand eintragen")).click()
    expect(page).to_have_url(re.compile(r"hand=1"))
    page.get_by_label(re.compile("^TCG")).select_option("pokemon")
    scan_btn = page.get_by_role("button", name=re.compile("^Karte scannen"))
    expect(scan_btn).to_be_visible()
    assert page.locator('input[type=file][aria-label="Karte scannen"]').get_attribute("capture") == "environment"
    shot(page, "scan-01-formular")
    step("Scan-Knopf im Formular (Rückkamera)")

    page.locator('input[type=file][aria-label="Karte scannen"]').set_input_files([photo])
    sheet = page.get_by_role("dialog", name="Karte scannen")
    expect(sheet.get_by_text("Zobiris", exact=True)).to_be_visible()
    expect(sheet.get_by_text("Delta-Herrschaft · 060/103")).to_be_visible()
    link = sheet.get_by_role("link", name=re.compile("Zur Karte bei Cardmarket"))
    expect(link).to_have_attribute("href", "https://www.cardmarket.com/de/Pokemon/Products?idProduct=901234&language=3")
    expect(sheet.get_by_text("0,18 €")).to_be_visible()
    expect(page.get_by_text(re.compile(r"Noch \d+ Scans? frei"))).to_be_visible()
    shot(page, "scan-02-ergebnis")
    step("Karte erkannt, Name auf Deutsch, Cardmarket-Link")

    sheet.get_by_role("button", name="Reverse Holo").click()
    expect(sheet.get_by_text("0,45 €")).to_be_visible()
    step("Preise im Scanner, bei Reverse Holo die eigenen Preise")
    sheet.get_by_role("button", name="Übernehmen").click()
    expect(page.locator("#card_code")).to_have_value("DLR")
    expect(page.locator("#card_no")).to_have_value("060/103")
    expect(page.locator("select[name=card_language]")).to_have_value("de")
    expect(page.locator("select[name=variant]")).to_have_value("reverse_holo")
    shot(page, "scan-03-uebernommen")
    step("Kürzel, Nummer, Sprache und Variante übernommen")

    # Ohne Fotos, aber der Zustand ist Pflicht
    page.get_by_text("Sammlung", exact=True).click()
    page.get_by_role("button", name="In die Sammlung").click()
    expect(page.get_by_text("Bitte gib den Zustand der Karte an.").first).to_be_visible()
    step("Ohne Zustand geht es nicht, Fotos sind freiwillig")
    page.get_by_label("Zustand").select_option("near_mint")
    page.get_by_role("button", name="In die Sammlung").click()
    expect(page).to_have_url(re.compile(r"/de/marktplatz/[0-9a-f-]{36}$"))
    box = page.get_by_role("region", name=re.compile("Preise bei Cardmarket"))
    expect(box).to_be_visible()
    expect(box.get_by_text("Reverse Holo")).to_be_visible()
    expect(box.get_by_text("0,45 €")).to_be_visible()
    expect(box.get_by_text("ab 0,10 €")).to_be_visible()
    expect(box.get_by_text("10 % unter 30 Tagen")).to_be_visible()
    expect(box.get_by_role("link", name=re.compile("Zur Karte bei Cardmarket"))).to_have_attribute(
        "href", "https://www.cardmarket.com/de/Pokemon/Products?idProduct=901234&language=3&minCondition=2&isReverseHolo=Y")
    box.scroll_into_view_if_needed()
    shot(page, "scan-04-preise-inserat")
    step("Inseratseite zeigt Cardmarket-Preise mit direktem Link")

    # --- Scan-Modus mit laufender Kamera ---
    page.goto(f"{BASE}/de/scannen")
    # Kamera startet sofort, ohne Startseite
    cam_dialog = page.get_by_role("dialog", name="Karten scannen")
    expect(cam_dialog).to_be_visible()
    expect(page.get_by_role("button", name="Scannen starten")).to_have_count(0)
    expect(cam_dialog.get_by_role("button", name="Jetzt scannen")).to_have_count(0)
    shot(page, "scan-05-modus-start")
    # Roter Scan-Balken läuft über den Rahmen, solange gescannt wird
    line = cam_dialog.get_by_test_id("scan-line")
    expect(line).to_be_visible()
    pos = lambda: line.evaluate("el => getComputedStyle(el).transform")
    first = pos()
    page.wait_for_timeout(400)
    assert pos() != first, "Scan-Balken bewegt sich nicht"
    expect(cam_dialog.get_by_text("Erkannt: Zobiris")).to_be_visible(timeout=15000)
    expect(cam_dialog.get_by_text("1 Karte", exact=True)).to_be_visible()
    # Beim Foto blitzt der Rahmen kurz auf (sofortige Rückmeldung, Erkennung läuft im Hintergrund)
    expect(cam_dialog.get_by_test_id("scan-flash")).to_have_count(1)
    # Ergebniskarte oben: Bild, Name, Set und Nummer, Preis – wie bei den großen Scan-Apps
    latest = cam_dialog.get_by_role("region", name="Zuletzt gescannt")
    expect(latest.get_by_text("Zobiris", exact=True)).to_be_visible()
    expect(latest.get_by_text("Delta-Herrschaft · 060/103")).to_be_visible()
    expect(latest.get_by_text("0,18 €")).to_be_visible()
    expect(cam_dialog.get_by_test_id("scan-total")).to_have_text("1 Karte · 0,18 €")
    # Variante für die nächsten Karten vorwählen (Foil-Schalter)
    variants = cam_dialog.get_by_role("group", name="Variante für die nächsten Karten")
    variants.get_by_role("button", name="Reverse Holo").click()
    expect(variants.get_by_role("button", name="Reverse Holo")).to_have_attribute("aria-pressed", "true")
    shot(page, "scan-06-live")
    page.wait_for_timeout(2500)
    expect(cam_dialog.get_by_text("1 Karte", exact=True)).to_be_visible()
    step("Roter Scan-Balken läuft; Kamera erkennt die Karte von selbst – und dieselbe liegende Karte nur einmal")
    # Karte raus (leerer Rahmen), dieselbe Karte wieder rein: wird als zweites Exemplar erkannt
    expect(cam_dialog.get_by_text("2 Karten", exact=True)).to_be_visible(timeout=20000)
    step("Kamera startet sofort; gleiche Karte nach dem Herausnehmen als zweites Exemplar erkannt")
    # Zweite Karte kam als Reverse Holo rein: eigener Preis, Gesamtwert läuft mit
    expect(latest.get_by_text("Reverse Holo")).to_be_visible()
    expect(latest.get_by_text("0,45 €")).to_be_visible()
    expect(cam_dialog.get_by_test_id("scan-total")).to_have_text("2 Karten · 0,63 €")
    step("Ergebniskarte mit Preis, Variante vorgewählt, Gesamtwert läuft mit")
    expect(cam_dialog.get_by_text("3 Karten", exact=True)).to_be_visible(timeout=20000)
    step("Karte in der Hand (schräg, Daumen auf der Kante, zu nah) wird von selbst fotografiert")
    page.wait_for_timeout(3000)
    expect(cam_dialog.get_by_test_id("scan-total")).to_contain_text("3 Karten")
    step("Zitternde Hand: dieselbe Karte nur einmal")
    cam_dialog.get_by_role("button", name="Pause").click()
    expect(cam_dialog.get_by_text("Pausiert – es wird nichts fotografiert")).to_be_visible()
    cam_dialog.get_by_role("button", name="Letzte Karte entfernen").click()
    expect(cam_dialog.get_by_test_id("scan-total")).to_have_text("2 Karten · 0,63 €")
    cam_dialog.get_by_role("button", name="Weiter").click()
    expect(cam_dialog.get_by_text("Pausiert – es wird nichts fotografiert")).to_have_count(0)
    shot(page, "scan-06b-rueckgaengig")
    page.wait_for_timeout(2000)
    expect(cam_dialog.get_by_test_id("scan-total")).to_have_text("2 Karten · 0,63 €")
    step("Pause und Rückgängig: dritte Karte entfernt, liegende Karte wird nicht erneut gescannt")
    # Runder Auslöser: fotografiert sofort, ohne auf den Umriss zu warten
    cam_dialog.get_by_role("button", name="Jetzt fotografieren").click()
    expect(cam_dialog.get_by_test_id("scan-total")).to_contain_text("3 Karten", timeout=15000)
    cam_dialog.get_by_role("button", name="Letzte Karte entfernen").click()
    expect(cam_dialog.get_by_test_id("scan-total")).to_have_text("2 Karten · 0,63 €")
    step("Runder Auslöser fotografiert sofort")
    cam_dialog.get_by_role("button", name=re.compile("^Fertig")).click()
    expect(page.get_by_role("heading", name="Karten prüfen")).to_be_visible()
    save_btn = page.get_by_role("button", name="2 Karten speichern")
    # Tempo-Messung fürs Team: Zeit vom Foto bis zum Ergebnis, aufgeteilt nach Schritten
    speed = page.get_by_test_id("scan-speed")
    expect(speed).to_contain_text(re.compile(r"Tempo: Ø \d+,\d s vom Foto bis zum Ergebnis"))
    speed.locator("summary").click()
    expect(speed.get_by_text("Server: Scan zählen")).to_be_visible()
    expect(save_btn).to_be_disabled()
    expect(page.get_by_text("Bei 2 Karten fehlt der Zustand")).to_be_visible()
    page.get_by_label("Zustand für alle").select_option("excellent")
    rows = page.get_by_role("group", name=re.compile("^Variante: "))
    expect(rows).to_have_count(2)
    rows.nth(0).get_by_role("button", name="Reverse Holo").click()
    expect(rows.nth(0).get_by_role("button", name="Reverse Holo")).to_have_attribute("aria-pressed", "true")
    page.get_by_label("Variante für alle").select_option("reverse_holo")
    expect(rows.nth(1).get_by_role("button", name="Reverse Holo")).to_have_attribute("aria-pressed", "true")
    expect(save_btn).to_be_enabled()
    shot(page, "scan-07-pruefen")
    step("Übersicht: speichern erst mit Zustand")
    save_btn.click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    last = saved()[-1]
    assert last["binder"] is None
    assert len(last["cards"]) == 1 and last["cards"][0]["quantity"] == 2, last
    assert last["cards"][0]["condition"] == "excellent" and last["cards"][0]["card_name"] == "Zobiris", last
    assert last["cards"][0]["variant"] == "reverse_holo", last
    step("Gespeichert: gleiche Karten zusammengefasst (Anzahl 2), Zustand Exzellent")

    # --- Binder-Seite scannen ---
    page.goto(f"{BASE}/de/scannen?modus=seite")
    expect(page.get_by_role("heading", name="Binder-Seite scannen")).to_be_visible()
    page.get_by_role("button", name="Seite fotografieren").click()
    page.get_by_role("dialog", name="Binder-Seite scannen").locator("input[type=file]").set_input_files([page_photo])
    # Die App findet die 3 × 3 Karten selbst; die Ecken lassen sich trotzdem verschieben
    expect(page.get_by_role("heading", name="Karten gefunden")).to_be_visible()
    expect(page.get_by_role("button", name=re.compile("^Ecke "))).to_have_count(4)
    shot(page, "scan-08-ecken")
    pocket_url = re.compile(r"/de/scannen/fach$")
    running, most = 0, 0
    # Bilddaten sieht Playwright nicht: mitgeschickte Umrisse im Browser zählen
    page.evaluate("""() => { const f = window.fetch; window.__umrisse = 0;
      window.fetch = (u, o) => { if (o?.body instanceof FormData && o.body.has("alt")) window.__umrisse++; return f(u, o); }; }""")

    def on_request(r):
        global running, most
        if pocket_url.search(r.url):
            running += 1
            most = max(most, running)

    def on_done(r):
        global running
        if pocket_url.search(r.url):
            running -= 1

    page.on("request", on_request)
    page.on("requestfinished", on_done)
    page.get_by_role("button", name="9 Fächer erkennen").click()
    expect(page.get_by_role("heading", name="Karten prüfen")).to_be_visible(timeout=30000)
    expect(page.get_by_role("button", name="8 Karten speichern")).to_be_visible()
    # Der Zustand vom letzten Mal ist schon eingetragen
    expect(page.get_by_label("Zustand für alle")).to_have_value("excellent")
    expect(page.get_by_text("Zustand wie beim letzten Mal übernommen", exact=False)).to_be_visible()
    expect(page.get_by_role("button", name="8 Karten speichern")).to_be_enabled()
    shot(page, "scan-09-seite-pruefen")
    assert most == 3, most
    outlines = page.evaluate("window.__umrisse")
    assert outlines >= 1, outlines
    page.remove_listener("request", on_request)
    page.remove_listener("requestfinished", on_done)
    step("Binder-Seite: 8 Karten erkannt, leeres Fach übersprungen, 3 Fächer gleichzeitig, Kartenumriss mitgeschickt")

    # --- Karte aus der Liste entfernen: X oben rechts oder seitlich wischen, jeweils mit Nachfrage ---
    remove_x = page.get_by_role("button", name=re.compile(" entfernen$"))
    expect(remove_x).to_have_count(8)
    remove_x.first.click()
    ask = page.get_by_role("alertdialog")
    expect(ask).to_be_visible()
    ask.get_by_role("button", name="Abbrechen").click()
    expect(ask).to_have_count(0)
    expect(page.get_by_role("button", name="8 Karten speichern")).to_be_visible()
    remove_x.first.click()
    page.get_by_role("alertdialog").get_by_role("button", name="Entfernen", exact=True).click()
    expect(page.get_by_role("button", name="7 Karten speichern")).to_be_visible()
    step("Karte über das X entfernt (erst nach Bestätigung, Abbrechen behält sie)")

    row = page.locator("li[data-no-swipe]").first
    row.scroll_into_view_if_needed()
    box = row.bounding_box()
    y = box["y"] + 30
    cdp = ctx.new_cdp_session(page)
    def touch(kind, x):
        cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [] if kind == "touchEnd" else [{"x": x, "y": y}]})
    touch("touchStart", box["x"] + 60)
    for i in range(1, 9):
        touch("touchMove", box["x"] + 60 + i * 15)
        page.wait_for_timeout(16)
    touch("touchEnd", 0)
    ask = page.get_by_role("alertdialog")
    expect(ask).to_be_visible()
    page.wait_for_timeout(400)
    shot(page, "scan-10-entfernen-fragen")
    ask.get_by_role("button", name="Entfernen", exact=True).click()
    expect(page.get_by_role("button", name="6 Karten speichern")).to_be_visible()
    step("Karte durch Wischen nach rechts entfernt (mit Nachfrage)")

    # --- Quer gespeichertes Foto wird aufgerichtet und lässt sich von Hand weiterdrehen ---
    sideways = os.path.join(tmp, "quer.jpg")
    sheet_img.transpose(Image.Transpose.ROTATE_90).save(sideways, "JPEG")
    page.evaluate("sessionStorage.clear()")
    page.goto(f"{BASE}/de/scannen?modus=seite")
    page.get_by_role("button", name="Seite fotografieren").click()
    page.get_by_role("dialog", name="Binder-Seite scannen").locator("input[type=file]").set_input_files([sideways])
    upright = "() => { const i = document.querySelector('.touch-none img'); return i && i.naturalWidth > 0 && i.naturalHeight > i.naturalWidth; }"
    page.wait_for_function(upright)
    shot(page, "scan-10a-seite-gedreht")
    page.get_by_role("button", name="Drehen").click()
    page.wait_for_function("() => { const i = document.querySelector('.touch-none img'); return i && i.naturalWidth > i.naturalHeight; }")
    for _ in range(3):
        src = page.locator(".touch-none img").get_attribute("src")
        page.get_by_role("button", name="Drehen").click()
        expect(page.locator(".touch-none img")).not_to_have_attribute("src", src)
    page.wait_for_function(upright)
    page.get_by_role("button", name="9 Fächer erkennen").click()
    expect(page.get_by_role("heading", name="Karten prüfen")).to_be_visible(timeout=30000)
    page.get_by_role("button", name="Nächste Seite").click()
    expect(page.get_by_role("button", name="Foto machen")).to_be_visible()
    page.get_by_role("button", name="Beenden").click()
    step("„Nächste Seite“ öffnet gleich wieder die Kamera")
    step("Binder-Seite: quer gespeichertes Foto steht aufrecht, Drehen von Hand geht")

    # --- Binder-Seite: nicht lesbare Karte bleibt in der Liste, leeres Guthaben wird erklärt ---
    answers = []

    def answer(route):
        answers.append(1)
        n = len(answers)
        if n <= 2:
            route.fulfill(json={"error": "scan_unreadable", "left": 5 - n})
        elif n <= 5:
            route.continue_()
        else:
            route.fulfill(json={"error": "scan_credit_empty", "left": 0})

    page.evaluate("sessionStorage.clear()")
    page.route(pocket_url, answer)
    page.goto(f"{BASE}/de/scannen?modus=seite")
    page.get_by_role("button", name="Seite fotografieren").click()
    page.get_by_role("dialog", name="Binder-Seite scannen").locator("input[type=file]").set_input_files([page_photo])
    page.get_by_role("button", name="9 Fächer erkennen").click()
    expect(page.get_by_role("heading", name="Karten prüfen")).to_be_visible(timeout=30000)
    expect(page.get_by_role("button", name=re.compile("^Nicht erkannt entfernen$"))).to_have_count(2)
    expect(page.get_by_role("alert").filter(has_text="nicht gescannt")).to_contain_text("3 Fächer wurden nicht gescannt.")
    assert len(answers) <= 8, answers
    shot(page, "scan-10b-seite-abgebrochen")
    page.unroute(pocket_url)
    # Nicht erkannte Karte selbst suchen; eine übrige hält das Speichern der anderen nicht auf
    before = len(saved())
    finder = page.get_by_role("search")
    expect(finder).to_have_count(2)
    finder.first.get_by_label("Karte selbst suchen").fill("Zobiris")
    finder.first.get_by_role("button", name="Suchen").click()
    page.get_by_role("group", name="Welche Karte ist es?").get_by_role("button", name=re.compile("Zobiris")).first.click()
    expect(finder).to_have_count(1)
    expect(page.get_by_text("1 Karte ist nicht erkannt", exact=False)).to_be_visible()
    shot(page, "scan-10c-eine-bleibt")
    page.get_by_role("button", name=re.compile(r"^\d+ Karten speichern$")).click()
    expect(page.get_by_role("status").filter(has_text="gespeichert. Diese Karte fehlt noch")).to_be_visible()
    expect(page.get_by_role("button", name=re.compile("^Nicht erkannt entfernen$"))).to_have_count(1)
    assert len(saved()) == before + 1, saved()[-1]
    shot(page, "scan-10d-rest")
    page.get_by_role("button", name="Rest weglassen").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    step("Nicht erkannte Karte selbst gesucht; die übrige bleibt nach dem Speichern in der Liste")
    step("Binder-Seite: nicht lesbare Karten bleiben sichtbar, Abbruch bei leerem Guthaben wird erklärt")

    # --- Kamera-App aus dem Binder: Foto mit Nachbarkarten, ohne klaren Umriss (Bildmitte wird genommen) ---
    binder_photo = os.path.join(tmp, "binder.jpg")
    scene = Image.new("RGB", (1200, 1600), (25, 25, 30))
    for r in range(3):
        for c in range(3):
            scene.paste(card_image(330, 460, seed=r * 3 + c), (30 + c * 390, 270 + r * 360))
    scene.save(binder_photo, "JPEG")
    page.evaluate("sessionStorage.clear()")
    page.goto(f"{BASE}/de/scannen")
    cam_dialog = page.get_by_role("dialog", name="Karten scannen")
    cam_dialog.get_by_role("button", name="Pause").click()
    cam_dialog.locator('input[type=file][capture]').set_input_files([binder_photo])
    expect(cam_dialog.get_by_text("1 Karte", exact=True)).to_be_visible(timeout=15000)
    step("Kamera-App: Foto aus dem Binder mit Nachbarkarten wird verarbeitet")

    # --- Preis-Check: Karte scannen, Preis sehen, nichts speichern ---
    page.goto(f"{BASE}/de/marktplatz/neu")
    expect(page.get_by_role("main").get_by_role("link", name=re.compile("^Preis-Check"))).to_have_attribute("href", re.compile(r"/de/scannen\?modus=preis$"))
    page.goto(f"{BASE}/de/suche")
    expect(page.get_by_role("main").get_by_role("link", name="Preis-Check")).to_have_attribute("href", re.compile(r"/de/scannen\?modus=preis$"))
    step("Preis-Check erreichbar über „Karten hinzufügen“ und die Suche")
    page.goto(f"{BASE}/de/scannen?modus=preis")
    price_dialog = page.get_by_role("dialog", name="Preis-Check")
    expect(price_dialog).to_be_visible()
    expect(price_dialog.get_by_text("Eine Karte in den Rahmen halten", exact=False)).to_be_visible()
    price_dialog.get_by_role("button", name="Pause").click()
    price_dialog.locator('input[type=file][capture]').set_input_files([photo])
    # Immer nur eine Karte: nach dem Erkennen wird die Kamera angehalten, der Preis steht sofort da
    expect(page.get_by_role("heading", name="Preis-Check")).to_be_visible(timeout=15000)
    expect(price_dialog).to_have_count(0)
    main = page.get_by_role("main")
    expect(main.get_by_role("region", name="Zobiris").get_by_text("Zobiris", exact=True)).to_be_visible()
    result = page.get_by_test_id("price-result")
    expect(result.get_by_text("0,18 €").first).to_be_visible()
    expect(page.get_by_test_id("price-scope")).to_contain_text("normale Ausgabe")
    expect(page.get_by_test_id("price-scope")).to_contain_text("Als Reverse Holo: etwa 0,45 €")
    expect(main.get_by_label("Sprache")).to_have_value("de")
    shot(page, "scan-11-preis-angaben")
    step("Preis-Check: eine Karte, Preis sofort mit Hinweis zur Ausgabe (Sprache vorausgewählt)")
    main.get_by_role("group", name="Variante").get_by_role("button", name="Reverse Holo").click()
    conditions = main.get_by_role("group", name="Zustand")
    conditions.get_by_role("button", name="Near Mint (NM)").click()
    expect(page.get_by_test_id("price-scope")).to_have_text("Preis für Reverse Holo.")
    expect(result.get_by_text("0,45 €").first).to_be_visible()
    link = result.get_by_role("link", name=re.compile("Zur Karte bei Cardmarket"))
    expect(link).to_have_attribute(
        "href", "https://www.cardmarket.com/de/Pokemon/Products?idProduct=901234&language=3&minCondition=2&isReverseHolo=Y")
    main.get_by_label("Sprache").select_option("en")
    conditions.get_by_role("button", name="Excellent (EX)").click()
    expect(link).to_have_attribute(
        "href", "https://www.cardmarket.com/de/Pokemon/Products?idProduct=901234&language=1&minCondition=3&isReverseHolo=Y")
    main.get_by_role("group", name="Variante").get_by_role("button", name="Normal").click()
    expect(result.get_by_text("0,18 €").first).to_be_visible()
    shot(page, "scan-12-preis")
    step("Preis passend zur Variante, Cardmarket-Link mit Sprache, Zustand und Variante")
    before = len(saved())
    quantity = main.get_by_role("group", name="Anzahl", exact=True)
    expect(quantity.get_by_role("status")).to_have_text("1")
    less = quantity.get_by_role("button", name="Ein Stück weniger")
    more = quantity.get_by_role("button", name="Ein Stück mehr")
    expect(less).to_be_disabled()
    for _ in range(3):
        more.click()
    less.click()
    expect(quantity.get_by_role("status")).to_have_text("3")
    expect(result.get_by_text("0,18 €").first).to_be_visible()  # Stückpreis bleibt gleich
    page.get_by_role("button", name="In die Sammlung").click()
    expect(page.get_by_role("heading", name="Karten prüfen")).to_be_visible()
    save = page.get_by_role("button", name="3 Karten speichern")
    expect(save).to_be_enabled()
    assert len(saved()) == before
    save.click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))
    assert len(saved()) == before + 1
    [card] = saved()[-1]["cards"]
    assert card["quantity"] == 3 and card["condition"] == "excellent" and card["card_language"] == "en", card
    step("Preis-Check: 3 Exemplare in einer Buchung, ohne Änderung am Stückpreis")

    for spread in [False, True]:
        page.goto(f"{BASE}/de/scannen?modus=preis")
        camera = page.get_by_role("dialog", name="Preis-Check")
        camera.get_by_role("button", name="Pause").click()
        camera.locator('input[type=file][capture]').set_input_files([photo])
        expect(page.get_by_role("heading", name="Preis-Check")).to_be_visible(timeout=15000)
        page.get_by_role("group", name="Variante").get_by_role("button", name="Normal").click()
        page.get_by_role("group", name="Zustand").get_by_role("button", name="Near Mint (NM)").click()
        more = page.get_by_role("button", name="Ein Stück mehr", exact=True)
        for _ in range(4):
            more.click()
        page.get_by_role("button", name="In die Sammlung").click()
        page.locator("#scan-binder").select_option(label="Scan-Testbinder")
        placement = page.get_by_label("Gleiche Karten im Binder")
        expect(placement).to_have_value("stack")
        if spread:
            placement.select_option("separate")
        page.get_by_role("button", name="5 Karten speichern").click()
        expect(page.get_by_role("heading", name="Scan-Testbinder")).to_be_visible()
        assert [x["quantity"] for x in saved()[-1]["cards"]] == ([1] * 5 if spread else [5])
        expect(page.get_by_text("×5", exact=True)).to_have_count(1)  # Der bestehende Stapel bleibt unverändert.
        expect(page.get_by_role("button", name="Karte Zobiris 060/103", exact=True)).to_have_count(6 if spread else 1)
    step("Binder: ein Stapel mit ×5 oder fünf einzelne neue Fächer")

    browser.close()
print("Kartenscanner: alles in Ordnung")
