"""Eigenes Cover vor Anlage des Binders hochladen, in zwei Bindern verwenden (lokaler Mock)."""
import os, re, sys, tempfile
from urllib.parse import urlparse
from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

base = sys.argv[1]
assert urlparse(base).hostname in ("127.0.0.1", "localhost")
photo = os.path.join(tempfile.mkdtemp(), "cover.jpg")
img = Image.new("RGB",(960,1200),(14,100,170))
ImageDraw.Draw(img).rectangle([80,80,880,1120],outline=(220,180,60),width=30)
img.save(photo, "JPEG")
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH","/usr/bin/google-chrome"),args=["--no-sandbox","--disable-dev-shm-usage"])
    page = browser.new_page(viewport={"width":390,"height":844},has_touch=True)
    page.goto(base+"/de/registrieren")
    page.get_by_label("E-Mail-Adresse").fill("cover@example.com")
    page.get_by_label("Nickname").fill("CoverTest")
    page.get_by_label("Passwort",exact=True).fill("Sammeln-2026!")
    page.get_by_label("Passwort wiederholen").fill("Sammeln-2026!")
    page.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    page.get_by_role("checkbox",name=re.compile("Community-Regeln")).check()
    page.get_by_role("button",name="Konto erstellen").click()
    page.get_by_label("Bestätigungscode").fill("123456")
    page.get_by_role("button",name="Konto aktivieren").click()
    expect(page).to_have_url(re.compile(r"/de/profil$"),timeout=30000)
    page.goto(base+"/de/binder/neu")
    page.get_by_role("button",name="Meine Cover & Fotos").click()
    expect(page.get_by_text("Noch keine eigenen Cover gespeichert.",exact=False)).to_be_visible()
    page.locator("#binder-cover-gallery").set_input_files(photo)
    page.get_by_role("button",name="Übernehmen",exact=True).click()
    expect(page.get_by_role("button",name="Meine Cover & Fotos")).to_be_enabled(timeout=30000)
    # No binder name yet: photo must already be in durable library after reload.
    page.reload()
    page.get_by_role("button",name="Meine Cover & Fotos").click()
    saved=page.get_by_role("button",name="Dieses Titelbild verwenden")
    expect(saved).to_have_count(1,timeout=30000)
    img=saved.locator("img")
    expect(img).to_be_visible()
    assert img.evaluate("el => el.complete && el.naturalWidth > 0")
    src=img.get_attribute("src")
    saved.click()
    page.get_by_label("Name",exact=True).fill("Erster Coverbinder")
    expect(page.get_by_text("Automatisch gespeichert",exact=False)).to_be_visible(timeout=30000)
    page.get_by_role("button",name="Fertig").click()
    expect(page).to_have_url(re.compile(r"/u/CoverTest/binder/[0-9a-f-]{36}$"),timeout=30000)
    first_url=base+"/de/binder/"+page.url.split("/")[-1]+"/bearbeiten"
    page.goto(base+"/de/binder/neu")
    page.get_by_role("button",name="Meine Cover & Fotos").click()
    expect(saved).to_have_count(1)
    expect(saved.locator("img")).to_have_attribute("src",src)
    saved.click()
    page.get_by_label("Name",exact=True).fill("Zweiter Coverbinder")
    expect(page.get_by_text("Automatisch gespeichert",exact=False)).to_be_visible(timeout=30000)
    page.get_by_role("button",name="Fertig").click()
    expect(page).to_have_url(re.compile(r"/u/CoverTest/binder/[0-9a-f-]{36}$"),timeout=30000)
    second=base+"/de/binder/"+page.url.split("/")[-1]+"/bearbeiten"
    assert second!=first_url
    for url in (first_url,second):
        page.goto(url)
        expect(page.get_by_role("button",name="Anderes Foto")).to_be_visible()
        expect(page.get_by_role("button",name="Binder löschen")).to_have_count(0)
        page.get_by_role("button",name="Meine Cover & Fotos").click()
        expect(saved.locator("img")).to_have_attribute("src",src)
        page.keyboard.press("Escape")
        page.set_viewport_size({"width":320,"height":750})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    print("Cover vor Namensvergabe gespeichert, nach Reload wiederverwendbar, zweiter Binder, kein Löschen im Editor: OK")
    browser.close()
