"""Lebendige Bedienung: Herz, gleitende Reiter, Schalter, Ladebalken, Schimmer; dazu „Bewegung reduzieren“. Nur lokaler Mock.
Aufruf: python3 tests/e2e/motion_flow.py http://127.0.0.1:3005 [Bilderordner]"""
import io, os, re, secrets, sys
from PIL import Image
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else None
password = secrets.token_urlsafe(24)
PILL = "[...document.querySelectorAll(%r)].map(b=>{const p=b.querySelector('.tab-pill').getBoundingClientRect(),a=b.querySelector(':scope>a[aria-current=page]')?.getBoundingClientRect();return {on:b.dataset.pill||'',l:p.left,r:p.right,al:a?.left,ar:a?.right}})[0]"


def shot(page, name):
    if out:
        os.makedirs(out, exist_ok=True)
        page.screenshot(path=os.path.join(out, f"bewegung-{name}.png"))


def register(page, email, nickname):
    page.goto(base + "/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill(email)
    page.get_by_label("Nickname").fill(nickname)
    page.get_by_label("Passwort", exact=True).fill(password)
    page.get_by_label("Passwort wiederholen").fill(password)
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox", name=re.compile("Community-Regeln")).check()
    page.get_by_role("button", name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button", name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"))


held = []


def hold(route):
    """Anfrage festhalten, bis release() sie weiterschickt (so sieht man den Zwischenstand in Ruhe)"""
    held.append(route)


def hold_posts(route):
    held.append(route) if route.request.method == "POST" else route.continue_()


def release(page, pattern):
    while held:
        held.pop().continue_()
    page.unroute(pattern)


def pill(page, bar):
    return page.evaluate(PILL % bar)


def sits(page, bar, centered=False):
    page.wait_for_timeout(700)
    p = pill(page, bar)
    assert p["on"] == "an", p
    if centered:
        assert abs((p["l"] + p["r"]) / 2 - (p["al"] + p["ar"]) / 2) < 1.5, p
    else:
        assert abs(p["l"] - p["al"]) < 1.5 and abs(p["r"] - p["ar"]) < 1.5, p


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH", "/usr/bin/google-chrome"), args=["--no-sandbox", "--disable-dev-shm-usage"])
    phone = {"viewport": {"width": 390, "height": 844}, "has_touch": True, "locale": "de-DE"}
    page = browser.new_context(**phone, device_scale_factor=2).new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if "ydrat" in m.text else None)
    register(page, "motion@example.com", "Beweger")

    # Reiter im Profil: Markierung sitzt, gleitet schon beim Antippen, sitzt wieder
    sits(page, "#profil-inhalt")
    before = pill(page, "#profil-inhalt")
    page.locator("#profil-inhalt").get_by_role("link", name=re.compile("Beiträge")).click(no_wait_after=True)
    page.wait_for_timeout(120)
    mid = pill(page, "#profil-inhalt")
    assert mid["r"] - mid["l"] > before["r"] - before["l"] + 10, ("Markierung streckt sich nicht", mid)
    shot(page, "reiter-unterwegs")
    expect(page).to_have_url(re.compile("tab=beitraege"))
    sits(page, "#profil-inhalt")
    assert pill(page, "#profil-inhalt")["l"] > before["r"]
    shot(page, "reiter")
    page.set_viewport_size({"width": 360, "height": 800})
    sits(page, "#profil-inhalt")
    page.set_viewport_size(phone["viewport"])
    bar = "nav.fixed"
    sits(page, bar, True)
    page.locator(bar).get_by_role("link", name="Marktplatz").click()
    expect(page).to_have_url(re.compile("/marktplatz"))
    sits(page, bar, True)
    page.goto(base + "/de/impressum")
    page.wait_for_timeout(500)
    print("  ✓ Reiter im Profil und untere Leiste: Markierung gleitet und sitzt; Impressum:", pill(page, bar)["on"] or "keine")

    # Schalter: bleibt ein echtes Kästchen, speichert und bleibt nach dem Neuladen
    page.goto(base + "/de/einstellungen/privatsphaere")
    switches = page.locator("input.switch")
    assert switches.count() >= 3, switches.count()
    box = page.get_by_role("checkbox").first
    name, was = box.get_attribute("name"), box.is_checked()
    seen = page.evaluate("""n=>new Promise(r=>{const i=document.querySelector(`input[name=${n}]`),w=[];i.click();const t=performance.now();
      (function s(){w.push([i.checked,parseFloat(getComputedStyle(i,'::before').width)]);performance.now()-t<2500?requestAnimationFrame(s):r(w)})()})""", name)
    widths = [w for _, w in seen]
    assert max(widths) > widths[-1] + 5, (min(widths), max(widths))
    flips = sum(a[0] != b[0] for a, b in zip(seen, seen[1:]))
    assert flips == 0, f"Schalter springt {flips}-mal zurück"
    expect(box).to_be_checked(checked=not was)
    page.reload()
    expect(page.locator(f"input[name={name}]")).to_be_checked(checked=not was)
    shot(page, "schalter")
    print(f"  ✓ Schalter „{name}“ streckt sich ({widths[-1]:.0f} → {max(widths):.0f} px), speichert, springt nicht zurück")

    # Beitrag: Foto lädt hoch, Knopf wird zum Balken
    img = io.BytesIO()
    Image.new("RGB", (1200, 1500), (92, 229, 233)).save(img, "JPEG")
    page.goto(base + "/de/beitrag/neu")
    page.locator("#post-photo-gallery").set_input_files({"name": "a.jpg", "mimeType": "image/jpeg", "buffer": img.getvalue()})
    page.route("**/storage/v1/object/**", hold)
    page.get_by_role("button", name="Übernehmen").click()
    expect(page.locator("li .progress-track")).to_be_visible()
    expect(page.locator(".progress-button[data-busy]")).to_be_visible()
    page.wait_for_timeout(450)
    shot(page, "hochladen")
    release(page, "**/storage/v1/object/**")
    share = page.get_by_role("button", name="Teilen", exact=True)
    expect(share).to_be_enabled(timeout=15000)
    page.wait_for_timeout(500)
    full = share.bounding_box()["height"]
    page.get_by_label("Text").fill("Testbeitrag")
    page.route("**/beitrag/neu", hold_posts)
    share.click(no_wait_after=True)
    busy = page.get_by_role("button", name="Wird geteilt", exact=False)
    expect(busy).to_be_disabled()
    page.wait_for_timeout(450)
    assert busy.bounding_box()["height"] < full / 2, (busy.bounding_box(), full)
    shot(page, "teilen")
    release(page, "**/beitrag/neu")
    expect(page).to_have_url(re.compile(r"/de/p/[0-9a-f-]{36}$"), timeout=15000)
    print("  ✓ Hochladen und Teilen: Knopf wird zum Ladebalken, Beitrag ist da")

    # Herz: füllt sich, kommt zur Ruhe, leert sich wieder; Seite neu geladen: bleibt voll und still
    heart = page.get_by_role("button", name=re.compile("^Gefällt mir"))
    wave = page.locator("article svg g path").first
    empty = wave.get_attribute("d")
    heart.click()
    page.wait_for_timeout(350)
    mid = wave.get_attribute("d")
    shot(page, "herz-schwappt")
    page.wait_for_timeout(2600)
    end = wave.get_attribute("d")
    assert len({empty, mid, end}) == 3
    page.wait_for_timeout(200)
    assert wave.get_attribute("d") == end and "L-1 1.00" in end, end[:40]
    page.reload()
    assert page.locator("article svg g path").first.get_attribute("d") == end
    shot(page, "herz-voll")
    print("  ✓ Herz füllt sich, schwappt, steht still und bleibt nach dem Neuladen voll")

    # Schimmer im Feed bei langsamem Bild, danach ist das Bild ganz sichtbar
    page.route("**/storage/v1/object/public/**", hold)
    page.goto(base + "/de", wait_until="commit")
    photo = page.locator("article img[data-reveal]").first
    expect(photo).to_have_attribute("data-reveal", "laden")
    page.wait_for_timeout(500)
    shot(page, "schimmer")
    release(page, "**/storage/v1/object/public/**")
    expect(photo).to_have_attribute("data-reveal", "zeigen")
    page.wait_for_timeout(250)
    shot(page, "aufdecken")
    page.wait_for_timeout(800)
    b = photo.bounding_box()
    pic = Image.open(io.BytesIO(page.screenshot())).convert("RGB")
    for fx in (.05, .5, .95):
        px = pic.getpixel((int((b["x"] + b["width"] * fx) * 2), int((max(b["y"], 90) + 60) * 2)))
        assert abs(px[0] - 92) < 12 and abs(px[1] - 229) < 12, (fx, px)
    page.route("**/storage/v1/object/public/**", lambda r: r.abort())
    page.goto(base + "/de")
    page.wait_for_timeout(600)
    assert page.locator("article img[data-reveal]").count() == 0, "Kaputtes Bild schimmert ewig"
    page.unroute("**/storage/v1/object/public/**")
    print("  ✓ Feed: Schimmer deckt das Bild auf; kaputtes Bild schimmert nicht weiter")

    # Dunkel
    page.emulate_media(color_scheme="dark")
    page.goto(base + "/de/profil?tab=beitraege")
    sits(page, "#profil-inhalt")
    shot(page, "dunkel-profil")
    page.goto(base + "/de/einstellungen/privatsphaere")
    page.wait_for_timeout(500)
    shot(page, "dunkel-schalter")

    # „Bewegung reduzieren“: alles sofort am Ziel
    page.emulate_media(reduced_motion="reduce", color_scheme="light")
    page.goto(base + "/de/profil")
    page.wait_for_timeout(300)
    page.locator("#profil-inhalt").get_by_role("link", name=re.compile("Beiträge")).click()
    expect(page).to_have_url(re.compile("tab=beitraege"))
    p = pill(page, "#profil-inhalt")
    assert abs(p["l"] - p["al"]) < 1.5, p
    page.goto(base + "/de")
    page.get_by_role("button", name=re.compile("^Gefällt mir")).first.click()
    page.wait_for_timeout(60)
    assert "L-1 22.00" in page.locator("article svg g path").first.get_attribute("d")
    print("  ✓ „Bewegung reduzieren“: Reiter und Herz sofort am Ziel, ohne Bewegung")
    assert not errors, errors
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    browser.close()
print("Lebendige Bedienung: alles in Ordnung")
