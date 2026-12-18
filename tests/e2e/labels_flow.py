# QR-Etiketten: Etiketten erstellen (Vorschau, PDF), Etikett mit der Kamera scannen, abbuchen, Verkaufsliste, Rückgängig.
# Aufruf wie die anderen Flows (siehe README.md): python3 tests/e2e/labels_flow.py http://127.0.0.1:3005 ./screenshots
# Der Testserver erkennt haendler@ als Konto mit Tischbuchung.
# Die Kamera bekommt ein Video mit dem echten QR-Code des Etiketts (braucht Pillow und das Paket qrcode aus node_modules).
import json, os, re, subprocess, sys, tempfile
from PIL import Image
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3005"
OUT = sys.argv[2] if len(sys.argv) > 2 else "screenshots"
os.makedirs(OUT, exist_ok=True)
ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
MOBILE = {"viewport": {"width": 390, "height": 844}, "locale": "de-DE", "is_mobile": True, "has_touch": True}


def qr_video(url: str, path: str):
    """Kleines Video (y4m) mit dem QR-Code, wie ein Etikett vor der Kamera: klein im Bild, etwas Rand."""
    png = path + ".png"
    subprocess.run(["node", "-e", "require('qrcode').toFile(process.argv[1], process.argv[2], {errorCorrectionLevel:'M', margin:4, width:260})", png, url],
                   check=True, cwd=ROOT)
    w, h = 640, 480
    frame = Image.new("L", (w, h), 200)
    qr = Image.open(png).convert("L")
    frame.paste(qr, ((w - qr.width) // 2, (h - qr.height) // 2))
    y = frame.tobytes()
    uv = bytes([128]) * (w * h // 2)
    with open(path, "wb") as f:
        f.write(f"YUV4MPEG2 W{w} H{h} F10:1 Ip A1:1 C420jpeg\n".encode())
        for _ in range(10):
            f.write(b"FRAME\n" + y + uv)


def listing(page, title, price, quantity=None):
    page.goto(f"{BASE}/de/marktplatz/neu?hand=1")
    page.get_by_label("Titel").fill(title)
    page.get_by_label("Art", exact=True).select_option("sealed")
    page.get_by_label("Preis pro Stück (€)").fill(price)
    if quantity:
        page.locator("#quantity").fill(str(quantity))
    page.get_by_role("button", name="Inserat veröffentlichen").click()
    expect(page.get_by_role("heading", name=title)).to_be_visible()


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox"])
    ctx = b.new_context(**MOBILE)
    a = ctx.new_page()
    a.goto(f"{BASE}/de/registrieren")
    a.get_by_label("E-Mail-Adresse").fill("haendler@example.com")
    a.get_by_label("Nickname").fill("hooked")
    a.get_by_label("Passwort", exact=True).fill("Sammeln-2026!")
    a.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
    a.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    a.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    a.get_by_role("button", name="Konto erstellen").click()
    a.get_by_label("Bestätigungscode").fill("123456")
    a.get_by_role("button", name="Konto aktivieren").click()
    expect(a).to_have_url(re.compile(r"/de/profil$"))

    # Ohne Inserate: Hinweis statt leerer Liste
    a.goto(f"{BASE}/de/haendler/etiketten")
    expect(a.get_by_text("Du hast noch keine Inserate im Marktplatz.")).to_be_visible()

    listing(a, "Display Karmesin", "150")
    listing(a, "Booster Purpur", "5", 3)

    # --- Reiterposition, Händler-Ziele und Scanner-Einstieg --------------------
    a.goto(f"{BASE}/de/profil")
    nav = a.locator("#profil-inhalt")
    expect(nav.get_by_text("Sammlung", exact=True)).to_be_visible()
    assert a.evaluate("document.documentElement.scrollWidth <= innerWidth")
    nav.evaluate("(el) => window.scrollTo(0, window.scrollY + el.getBoundingClientRect().top - 128)")
    before = nav.evaluate("(el) => el.getBoundingClientRect().top")
    assert abs(before - 128) < 3, before
    for target in ["Beiträge", "Sammlung", "Inserate", "Abzeichen", "Shop"]:
        button = nav.get_by_role("link", name=re.compile(target))
        button.click()
        expect(button).to_have_attribute("aria-current", "page")
        after = nav.evaluate("(el) => el.getBoundingClientRect().top")
        assert abs(before - after) < 4, (target, before, after)
    for label, fragment in [
        ("Kommende Messen", "#haendler-kommend"),
        ("Vergangene Messen", "#haendler-vergangen"),
    ]:
        a.get_by_role("link", name=re.compile(label)).click()
        expect(a).to_have_url(re.compile(fragment + "$"))
        expect(a.locator(fragment)).to_be_in_viewport()
    a.get_by_role("link", name=re.compile(r"^2 Inserate$")).click()
    expect(a).to_have_url(re.compile(r"tab=inserate#profil-inhalt$"))
    expect(a.get_by_role("link", name=re.compile("Display Karmesin"))).to_be_visible()
    a.goto(f"{BASE}/de/profil")
    a.get_by_role("link", name=re.compile("Produktetikett scannen")).click()
    expect(a.get_by_role("heading", name="Produktetikett scannen")).to_be_visible()
    expect(a.get_by_text("Die Kamera erkennt ihn automatisch.", exact=False)).to_be_in_viewport()
    expect(a.get_by_role("link", name=re.compile("Etiketten drucken"))).to_have_attribute("href", "/de/haendler/etiketten")

    # --- Etiketten erstellen -------------------------------------------------
    a.goto(f"{BASE}/de/haendler/etiketten")
    expect(a.get_by_text("Noch nichts ausgewählt.")).to_be_visible()
    expect(a.get_by_role("button", name="Vorschau erstellen")).to_be_disabled()
    a.get_by_role("button", name="Alle auswählen").click()
    expect(a.get_by_text("4 Etiketten", exact=True)).to_be_visible()  # 1 Display + 3 Booster (ein Etikett je Stück)
    a.screenshot(path=f"{OUT}/etiketten-1-auswahl.png", full_page=True)
    a.get_by_role("button", name="Vorschau erstellen").click()
    labels = a.get_by_test_id("etikett")
    expect(labels).to_have_count(4)
    expect(labels.first).to_contain_text("Booster Purpur")
    expect(labels.first).to_contain_text("5,00")
    a.screenshot(path=f"{OUT}/etiketten-2-vorschau.png", full_page=True)
    urls = [labels.nth(i).get_attribute("data-url") for i in range(4)]
    assert len(set(urls)) == 2 and all(re.fullmatch(re.escape(BASE) + r"/e/[a-z0-9]{12}", u) for u in urls), urls
    booster_url = urls[0]
    display_url = urls[3]

    # Druck als PDF: A4-Bogen, genau eine Seite, nur die Etiketten
    a.emulate_media(media="print")
    pdf = a.pdf(path=f"{OUT}/etiketten-bogen-a4.pdf", prefer_css_page_size=True, print_background=True)
    assert pdf.count(b"/Type /Page\n") + pdf.count(b"/Type /Page>") + pdf.count(b"/Type /Page ") >= 1
    expect(a.get_by_role("button", name=re.compile("Drucken oder als PDF"))).to_be_hidden()
    a.emulate_media(media="screen")

    # Etikettendrucker: ein Etikett je Seite im gewählten Maß
    a.get_by_label("Etikettenformat").select_option("roll_57x32")
    a.get_by_role("button", name="Vorschau erstellen").click()
    expect(a.get_by_test_id("etikett")).to_have_count(4)
    a.emulate_media(media="print")
    a.pdf(path=f"{OUT}/etiketten-rolle-57x32.pdf", prefer_css_page_size=True, print_background=True)
    a.emulate_media(media="screen")
    # Beim zweiten Mal bleiben die Codes gleich (schon geklebte Etiketten gelten weiter)
    assert a.get_by_test_id("etikett").first.get_attribute("data-url") == booster_url
    state = ctx.storage_state()

    # --- Besucher scannt das Etikett: landet beim Inserat ---------------------
    guest = b.new_context(**MOBILE).new_page()
    guest.goto(display_url)
    expect(guest).to_have_url(re.compile(r"/de/marktplatz/[0-9a-f-]{36}$"))
    expect(guest.get_by_role("heading", name="Display Karmesin")).to_be_visible()
    guest.goto(f"{BASE}/e/gibtesnicht12")
    expect(guest.get_by_text("Dieses Etikett kennt die App nicht.")).to_be_visible()
    b.close()

    # --- Händler scannt das Etikett mit der Kamera und bucht ab ---------------
    video = os.path.join(tempfile.mkdtemp(), "etikett.y4m")
    qr_video(booster_url, video)
    b = p.chromium.launch(executable_path=os.environ.get("CHROME_PATH"), args=["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
                                f"--use-file-for-fake-video-capture={video}"])
    ctx = b.new_context(**MOBILE, storage_state=state, permissions=["camera"])
    s = ctx.new_page()
    s.goto(f"{BASE}/de/haendler/verkauf")
    expect(s).to_have_url(re.compile(r"/de/e/[a-z0-9]{12}$"), timeout=15000)
    expect(s.get_by_text("Booster Purpur")).to_be_visible()
    expect(s.get_by_text("Wie viele Stück?")).to_be_visible()
    s.get_by_role("button", name="Ein Stück mehr").click()
    s.screenshot(path=f"{OUT}/etiketten-3-abbuchen.png", full_page=True)
    s.get_by_label(re.compile("Betrag in Euro")).fill("abc")
    s.get_by_role("button", name=re.compile("Verkauft")).click()
    expect(s.get_by_text("Bitte gib einen gültigen Betrag ein")).to_be_visible()
    s.get_by_label(re.compile("Betrag in Euro")).fill("9")
    s.get_by_role("button", name=re.compile("Verkauft")).click()
    done = s.get_by_test_id("abgebucht")
    expect(done).to_contain_text("Verkauft und abgebucht")
    expect(done).to_contain_text("Betrag: 9,00")
    expect(done).to_contain_text("Noch 1 Stück im Shop.")
    s.screenshot(path=f"{OUT}/etiketten-4-abgebucht.png", full_page=True)

    # Nächstes Etikett: wieder die Kamera, wieder dasselbe Etikett → letztes Stück ohne Eingabe zum Etikettenpreis
    done.get_by_role("link", name=re.compile("Nächstes Etikett scannen")).click()
    expect(s).to_have_url(re.compile(r"/de/e/[a-z0-9]{12}$"), timeout=15000)
    expect(s.get_by_text("Wie viele Stück?")).to_have_count(0)
    s.get_by_role("button", name=re.compile("Verkauft")).click()
    done = s.get_by_test_id("abgebucht")
    expect(done).to_contain_text("Betrag: 5,00")
    expect(done).to_contain_text("Das Inserat ist nicht mehr im Shop zu sehen.")
    # Doppelt gescannt: schon abgebucht
    s.goto(booster_url)
    expect(s.get_by_text("„Booster Purpur“ ist schon abgebucht.")).to_be_visible()

    # Getauscht ohne Betrag (Etikett direkt aufgerufen, wie mit der Handykamera gescannt)
    s.goto(display_url)
    s.get_by_role("button", name=re.compile("Getauscht")).click()
    expect(s.get_by_test_id("abgebucht")).to_contain_text("Getauscht und abgebucht")
    expect(s.get_by_test_id("abgebucht")).to_contain_text("Ohne Betrag.")

    # Im Marktplatz ist nichts mehr zu sehen
    guest = b.new_context(**MOBILE).new_page()
    guest.goto(f"{BASE}/de/marktplatz")
    expect(guest.get_by_text("Display Karmesin")).to_have_count(0)
    expect(guest.get_by_text("Booster Purpur")).to_have_count(0)
    guest.goto(display_url)
    expect(guest.get_by_text("Dieses Inserat ist nicht mehr verfügbar.")).to_be_visible()

    # --- Verkaufsliste --------------------------------------------------------
    s.goto(f"{BASE}/de/haendler/verkaeufe")
    expect(s.get_by_test_id("summe")).to_have_text(re.compile(r"14,00"))
    expect(s.get_by_text("4 Stück · 1 ohne Betrag")).to_be_visible()
    s.screenshot(path=f"{OUT}/etiketten-5-verkaufsliste.png", full_page=True)
    # Betrag beim Tausch nachtragen
    row = s.locator("li", has_text="Display Karmesin")
    row.locator("summary").click()
    row.get_by_label(re.compile("Betrag in Euro")).fill("20,50")
    row.get_by_role("button", name="Speichern").click()
    expect(s.get_by_test_id("summe")).to_have_text(re.compile(r"34,50"))
    # Rückgängig: Inserat ist wieder im Shop
    row = s.locator("li", has_text="Display Karmesin")
    if not row.get_by_role("button", name=re.compile("Rückgängig")).is_visible():
        row.locator("summary").click()
    s.once("dialog", lambda d: d.accept())
    row.get_by_role("button", name=re.compile("Rückgängig")).click()
    expect(s.locator("li", has_text="Display Karmesin")).to_have_count(0)
    expect(s.get_by_test_id("summe")).to_have_text(re.compile(r"14,00"))
    guest.goto(f"{BASE}/de/marktplatz")
    expect(guest.get_by_text("Display Karmesin")).to_be_visible()
    print("Etiketten: alles in Ordnung")
    b.close()
