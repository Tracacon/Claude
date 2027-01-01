"""Preis-Check mit Slab (bewertete Karte): Etikett erkannt, Note ändern, eBay-Link, Verhandlungshilfe, Eingabe von Hand.

Server wie bei scan_flow.py starten, zusätzlich CARD_SCAN_TEST_SLAB (siehe README.md) und für die PSA-Abfrage
psa_mock.py mit PSA_API_URL=http://127.0.0.1:54500 und PSA_API_TOKEN=psa-test,
dazu COMPSNIPER_API_URL=http://127.0.0.1:54500, COMPSNIPER_API_KEY=cs-test und ECB_RATES_URL=http://127.0.0.1:54500/kurs.
Aufruf: python3 tests/e2e/slab_flow.py http://localhost:3005 [screenshot-ordner]
"""
import os
import re
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3005"
SHOTS = sys.argv[2] if len(sys.argv) > 2 else None
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
folder = tempfile.mkdtemp()


def picture(name, slab):
    """Karte auf einem Tisch, beim Slab mit Halter und Etikett darüber"""
    im = Image.new("RGB", (1200, 1600), (120, 90, 60))
    d = ImageDraw.Draw(im)
    if slab:
        d.rectangle((210, 180, 990, 1480), fill=(225, 232, 235))
        d.rectangle((260, 215, 940, 430), fill="white", outline=(200, 32, 47), width=8)
        for i, line in enumerate(("2026 POKEMON DELTA-HERRSCHAFT   #060", "SABLEYE                   GEM MT", "81234567                      10")):
            d.text((290, 240 + i * 58), line, fill=(15, 15, 15), font_size=34)
    d.rectangle((300, 500, 900, 1338), fill=(240, 205, 70))
    d.rectangle((335, 560, 865, 900), fill=(40, 110, 130))
    path = os.path.join(folder, name)
    im.save(path, "JPEG", quality=90)
    return path


def back(name, link):
    """Rückseite eines Slabs mit QR-Code (Nummer erfunden)"""
    code = os.path.join(folder, "qr.png")
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
    subprocess.run(["node", "-e", "require('qrcode').toFile(process.argv[1], process.argv[2], { width: 260 })", code, link], cwd=root, check=True)
    im = Image.open(picture(name, False))
    im.paste(Image.open(code).convert("RGB"), (620, 190))
    path = os.path.join(folder, name)
    im.save(path, "JPEG", quality=90)
    return path


slab, plain = picture("slab.jpg", True), picture("karte.jpg", False)
reverse = back("cgc.jpg", "https://www.cgccards.com/certlookup/4089466001/9_5/")
reverse_psa = back("psa.jpg", "https://www.psacard.com/cert/81234568/")
reverse_known = back("psa2.jpg", "https://www.psacard.com/cert/81234569/")


def shot(page, name):
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        page.wait_for_timeout(1500)
        page.screenshot(path=os.path.join(SHOTS, name), full_page=name.startswith("ganz"))


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, locale="de-DE", permissions=["camera"], has_touch=True)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(f"{BASE}/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("slab@example.com")
    page.get_by_label("Nickname").fill("slabtest")
    page.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    page.locator('input[name="confirmAge"]').check()
    page.locator('input[name="acceptTerms"]').check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"), timeout=25000)

    page.goto(f"{BASE}/de/scannen?modus=preis")
    dialog = page.get_by_role("dialog", name="Preis-Check")
    expect(dialog).to_be_visible(timeout=15000)
    dialog.get_by_role("button", name="Pause").click()
    shot(page, "kamera.png")

    # Normale Karte: kein Etikett, der Preis-Check bleibt wie bisher
    photo = dialog.locator("input[type=file][capture]")
    photo.set_input_files([plain])
    expect(page.get_by_test_id("price-result")).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("slab-result")).to_have_count(0)
    page.get_by_role("button", name="Nächste Karte").click()
    print("  ✓ Karte ohne Halter: normaler Preis wie bisher")

    photo.set_input_files([slab])
    result = page.get_by_test_id("slab-result")
    expect(result).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("slab-label")).to_have_text("PSA 10")
    expect(result.get_by_text("81234567")).to_be_visible()
    ebay = result.get_by_role("link", name="eBay Verkaufte Angebote")
    expect(ebay).to_have_attribute("href", "https://www.ebay.de/sch/i.html?_nkw=PSA+10+Sableye+060%2F103&LH_Sold=1&LH_Complete=1")
    expect(result.get_by_role("link", name="PSA Nummer prüfen")).to_have_attribute("href", "https://www.psacard.com/cert/81234567")
    sales = page.get_by_test_id("slab-sales")
    expect(sales).to_contain_text("Zuletzt 28.12.2026", timeout=15000)
    expect(sales).to_contain_text(re.compile(r"ca\. 125\s€"))  # 150 $ bei 1,20 $ je Euro
    expect(sales).to_contain_text("Mittel aus 5")
    chart, picked = page.get_by_test_id("slab-sales-chart"), page.get_by_test_id("slab-sales-picked")
    expect(chart).to_contain_text("Preiskurve in Euro")
    expect(picked).to_contain_text("28.12.2026")
    chart.locator("svg").click(position={"x": 50, "y": 100})  # links liegt der älteste Verkauf
    expect(picked).to_have_text(re.compile(r"12\.11\.2026: ca\. 100\s€"))
    chart.locator("svg").press("ArrowRight")
    expect(picked).to_contain_text("30.11.2026")
    expect(sales.get_by_role("listitem")).to_have_count(0)  # zugeklappt
    sales.get_by_text("Alle 5 Verkäufe").click()
    expect(sales.get_by_role("listitem")).to_have_count(5)
    expect(sales).not_to_contain_text("9.999")  # mögliche Verwechslung zählt nicht
    expect(sales.get_by_role("link", name="eBay").first).to_have_attribute("href", "https://www.ebay.com/itm/0")
    expect(page.get_by_test_id("slab-pop")).to_have_text("POP 1.234, besser: 0")
    shot(page, "ganz-verkaeufe.png")
    sales.scroll_into_view_if_needed()
    page.mouse.wheel(0, 450)
    shot(page, "verkaeufe.png")
    sources = page.get_by_test_id("slab-links")
    raw = page.get_by_test_id("slab-raw-prices")
    expect(raw.locator("summary")).to_contain_text("0,18")
    expect(raw.get_by_role("link")).to_have_count(0)  # zugeklappt
    raw.locator("summary").click()
    expect(raw.get_by_role("link")).to_have_attribute("href", re.compile(r"cardmarket\.com/de/Pokemon/Products\?idProduct=901234"))
    expect(sources.get_by_role("link")).to_have_count(4)
    expect(sources.get_by_role("link", name="Cardmarket Ohne Bewertung")).to_have_attribute("href", re.compile(r"idProduct=901234"))
    expect(sources.get_by_role("link", name="PriceCharting Preisentwicklung")).to_have_attribute("href", "https://www.pricecharting.com/search-products?type=prices&q=Sableye+60")
    expect(sources).not_to_contain_text("130point")
    sources.scroll_into_view_if_needed()
    shot(page, "quellen.png")
    tips = page.get_by_test_id("slab-tips")
    expect(tips.get_by_role("listitem")).to_have_count(0)
    tips.locator("summary").click()
    expect(tips).to_contain_text("Die Nummer allein beweist nicht")
    # Seitlich wischen darf das Ergebnis nicht verlassen
    here, touch = page.url, ctx.new_cdp_session(page)
    touch.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": 320, "y": 400}]})
    for x in range(300, 60, -20):
        touch.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": 400}]})
    touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    page.wait_for_timeout(1200)
    assert page.url == here, f"Wischen hat die Seite gewechselt: {page.url}"
    edit = page.get_by_test_id("slab-edit").locator("summary")
    edit.click()
    result.get_by_role("group", name="Stimmt die Note?").get_by_role("button", name="9", exact=True).click()
    expect(page.get_by_test_id("slab-sales-other")).to_be_visible()  # andere Note: keine Preise der 10
    expect(sales).to_have_count(0)
    result.get_by_label("Sprache").select_option("de")
    expect(ebay).to_have_attribute("href", re.compile(r"_nkw=PSA\+9\+Zobiris\+060"))
    page.get_by_test_id("slab-haggle").locator("summary").click()
    result.get_by_label("Welchen Preis hast du bei eBay gesehen?").fill("120")
    values = page.get_by_test_id("slab-haggle-values")
    for v in ("96", "108", "120"):
        expect(values).to_contain_text(v)
    shot(page, "ergebnis.png")
    shot(page, "ganz-ergebnis.png")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "ragt seitlich heraus"
    print("  ✓ Slab: Etikett, Note und Sprache ändern den eBay-Link, Prüfseite, Verhandlungshilfe")

    # Falsch erkannt: zurück zum normalen Preis
    result.get_by_role("button", name="Kein Slab? Zum normalen Preis").click()
    expect(page.get_by_test_id("price-result")).to_be_visible(timeout=15000)
    page.get_by_role("button", name="Nächste Karte").click()

    dialog.get_by_role("button", name="Nummer eintippen").click()
    form = page.get_by_test_id("slab-form")
    form.get_by_role("button", name="Preis suchen").click()
    expect(form.get_by_role("alert")).to_be_visible()
    form.get_by_role("button", name="CGC").click()
    form.get_by_label("Karte und Note").fill("Glurak ex 199/165, Note 9,5")
    form.get_by_label("Nummer auf dem Etikett").fill("4089 466001")
    shot(page, "von-hand.png")
    form.get_by_role("button", name="Preis suchen").click()
    expect(page.get_by_test_id("slab-label")).to_have_text("CGC 9.5")
    expect(ebay).to_have_attribute("href", re.compile(r"_nkw=CGC\+9\.5\+Glurak\+ex\+199%2F165&LH_Sold=1"))
    expect(result.get_by_role("link", name="CGC Nummer prüfen")).to_have_attribute("href", "https://www.cgccards.com/certlookup/4089466001/")
    expect(sources.get_by_role("link", name="Cardmarket Ohne Bewertung")).to_have_attribute("href", re.compile(r"cardmarket\.com/de/Pokemon/Products/Search\?searchString=Glurak"))
    shot(page, "von-hand-ergebnis.png")
    print("  ✓ Von Hand eingegeben: ohne Scan zum Ergebnis")

    # Rückseite: QR-Code öffnet die Eingabe mit Firma, Note und Nummer, ohne Scan
    page.get_by_role("button", name="Nächste Karte").click()
    scans = []
    page.on("request", lambda r: scans.append(r.url) if r.method == "POST" and "/scannen" in r.url else None)
    photo.set_input_files([reverse])
    expect(page.get_by_test_id("slab-qr")).to_contain_text("CGC 9.5, Nummer 4089466001", timeout=15000)
    expect(page.get_by_test_id("slab-qr").get_by_role("link")).to_have_attribute("href", "https://www.cgccards.com/certlookup/4089466001/")
    expect(form.get_by_label("Nummer auf dem Etikett")).to_have_value("4089466001")
    shot(page, "rueckseite.png")
    form.get_by_text("Lieber selbst eintippen").click()
    form.get_by_label("Karte und Note").fill("Glurak ex 199/165")
    form.get_by_role("button", name="Preis suchen").click()
    expect(page.get_by_test_id("slab-label")).to_have_text("CGC 9.5")
    assert not scans, f"QR-Code hat einen Scan ausgelöst: {scans}"
    expect(sales).to_contain_text("keine Verkäufe bekannt", timeout=15000)
    expect(page.get_by_test_id("slab-pop")).to_have_text("POP 321")
    print("  ✓ QR-Code auf der Rückseite: Firma, Note und Nummer eingetragen, kein Scan")

    # Rückseite, dann umdrehen: Karte kommt vom Scan der Vorderseite, nichts wird eingetippt
    page.get_by_role("button", name="Nächste Karte").click()
    photo.set_input_files([reverse_psa])
    expect(page.get_by_test_id("slab-qr")).to_contain_text("PSA, Nummer 81234568", timeout=15000)
    form.get_by_role("button", name="Vorderseite scannen").click()
    expect(page.get_by_test_id("slab-front")).to_contain_text("PSA, Nummer 81234568")
    shot(page, "umdrehen.png")
    photo.set_input_files([slab])
    expect(result).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("slab-label")).to_have_text("PSA 10")
    expect(result.get_by_text("81234568")).to_be_visible()  # die Nummer aus dem Code gilt, nicht die gelesene 81234567
    expect(ebay).to_have_attribute("href", re.compile(r"_nkw=PSA\+10\+Sableye\+060"))
    expect(page.get_by_test_id("slab-sales-other")).to_contain_text("SABLEYE #199", timeout=15000)  # Nummer gehört zu einer anderen Karte
    print("  ✓ Rückseite, dann Vorderseite: Karte und Note erkannt, Nummer aus dem QR-Code")

    # PSA kennt die Nummer (psa_mock.py): Der QR-Code allein reicht, ohne Scan
    page.get_by_role("button", name="Nächste Karte").click()
    photo.set_input_files([reverse_known])
    expect(page.get_by_test_id("psa-looking")).to_be_visible(timeout=15000)
    shot(page, "psa-sucht.png")
    expect(result).to_be_visible(timeout=15000)
    expect(page.get_by_test_id("slab-label")).to_have_text("PSA 10")
    expect(page.get_by_test_id("slab-pop")).to_have_text("POP 1.234, besser: 0")
    expect(result.get_by_text("81234569")).to_be_visible()
    expect(ebay).to_have_attribute("href", re.compile(r"_nkw=PSA\+10\+Sableye\+060"))
    edit.click()
    expect(result.get_by_label("Sprache")).to_have_value("en")
    expect(sales).to_contain_text("28.12.2026", timeout=15000)
    shot(page, "ganz-psa.png")
    page.get_by_test_id("slab-raw-prices").scroll_into_view_if_needed()
    page.mouse.wheel(0, 350)
    shot(page, "psa-preise.png")
    print("  ✓ PSA-Abfrage: Karte, Note und POP-Zahl nur mit dem QR-Code")

    # Keine Verkäufe: Die Verwaltung (erstes Konto im Test) sieht den Grund, ohne Nummer steht, was fehlt
    for cert, box, text in (("81230000", "slab-sales-problem", "CompSniper kennt diese Nummer nicht"), ("", "slab-sales-nocert", "fehlt die Nummer")):
        page.get_by_role("button", name="Nächste Karte").click()
        dialog.get_by_role("button", name="Nummer eintippen").click()
        form.get_by_label("Karte und Note").fill("Glurak ex 199/165, Note 10")
        form.get_by_label("Nummer auf dem Etikett").fill(cert)
        form.get_by_role("button", name="Preis suchen").click()
        expect(page.get_by_test_id(box)).to_contain_text(text, timeout=15000)
        shot(page, f"{box}.png")
    print("  ✓ Ohne Verkäufe: Grund für die Verwaltung, Hinweis bei fehlender Nummer")

    page.get_by_role("button", name="Nächste Karte").click()
    expect(page.get_by_test_id("slab-front")).to_have_count(0)
    # Danach wieder normal von Hand: nichts vom vorigen Slab übrig
    dialog.get_by_role("button", name="Nummer eintippen").click()
    expect(page.get_by_test_id("slab-qr")).to_have_count(0)
    expect(form.get_by_label("Nummer auf dem Etikett")).to_have_value("")
    form.get_by_role("button", name="Zurück").click()

    photo.set_input_files([slab])
    expect(result).to_be_visible(timeout=15000)
    result.get_by_role("link", name="In die Sammlung").click()
    expect(page).to_have_url(re.compile(r"art=slab"), timeout=15000)
    assert page.locator('[name="grading"]').input_value() == "PSA 10"
    shot(page, "ganz-sammlung.png")
    print("  ✓ In die Sammlung: Formular mit Slab, Note und Karte vorausgefüllt")

    # Japanische Karte: gibt es nur auf der offiziellen Seite, nicht in der deutschen und englischen Liste
    page.goto(f"{BASE}/de/marktplatz/neu?hand=1&scan=1&sammlung=1&art=slab&bewertung=PSA+10&spiel=pokemon&sprache=ja&karte=jp-36718&name=Bulbasaur&code=SMP2&nummer=001%2F024")
    expect(page.get_by_text("フシギダネ").first).to_be_visible(timeout=15000)
    page.locator('main form button[type="submit"]').last.click()
    page.wait_for_url(lambda u: "/marktplatz/neu" not in u, timeout=15000)
    print("  ✓ Japanischer Slab: gefunden und in der Sammlung gespeichert")
    assert not errors, errors
    browser.close()
print("Slab im Preis-Check: alles in Ordnung")
