"""Binder und einzelne Karten als Beiträge, ausschließlich lokaler Test."""
import json, os, re, secrets, sys, urllib.request, uuid
from urllib.parse import urlparse
from io import BytesIO
from PIL import Image, ImageDraw
from playwright.sync_api import expect, sync_playwright

base, mock = sys.argv[1:3]
assert all(urlparse(url).hostname in ("127.0.0.1","localhost") for url in (base,mock))
password = secrets.token_urlsafe(24)
def req(path, payload, token=None):
    headers = {"Content-Type":"application/json"}
    if token: headers["Authorization"]="Bearer "+token
    request=urllib.request.Request(mock+path,json.dumps(payload).encode(),headers=headers,method="POST")
    with urllib.request.urlopen(request) as response:
        raw = response.read()
        return json.loads(raw) if raw else None

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH","/usr/bin/google-chrome"),args=["--no-sandbox","--disable-dev-shm-usage"])
    owner=browser.new_context(viewport={"width":390,"height":844},has_touch=True).new_page()
    guest=browser.new_context(viewport={"width":320,"height":750}).new_page()
    owner.goto(base+"/de/registrieren")
    owner.get_by_label("E-Mail-Adresse").fill("binder-post@example.com")
    owner.get_by_label("Nickname").fill("BinderBeitrag")
    owner.get_by_label("Passwort",exact=True).fill(password)
    owner.get_by_label("Passwort wiederholen").fill(password)
    owner.get_by_label("Ich bin mindestens 16 Jahre alt.").check()
    owner.get_by_role("checkbox",name=re.compile("Community-Regeln")).check()
    owner.get_by_role("button",name="Konto erstellen").click()
    owner.get_by_label("Bestätigungscode").fill("123456")
    owner.get_by_role("button",name="Konto aktivieren").click()
    expect(owner).to_have_url(re.compile(r"/de/profil$"),timeout=30000)
    auth=req("/auth/v1/token?grant_type=password",{"email":"binder-post@example.com","password":password})
    token=auth["access_token"]
    def binder(name,visibility,id=None):
        return req("/rest/v1/rpc/save_binder",{"p_id":id,"p_name":name,"p_color":"blue","p_effect":"none","p_visibility":visibility},token)
    b=binder("Lieblingsbinder","public")
    url=f"{base}/de/u/BinderBeitrag/binder/{b}"
    owner.goto(url)
    owner.get_by_role("link",name="Binder als Beitrag teilen").click()
    expect(owner.get_by_role("heading",name="Binder teilen")).to_be_visible(timeout=30000)
    owner.get_by_label("Text").fill("Mein neuer Binder")
    owner.get_by_role("button",name="Teilen",exact=True).click()
    expect(owner).to_have_url(re.compile(r"/de/p/[0-9a-f-]{36}$"),timeout=30000)
    post_url=owner.url
    expect(owner.get_by_role("link",name="Binder öffnen: Lieblingsbinder")).to_be_visible()
    guest.goto(post_url)
    expect(guest.get_by_role("link",name="Binder öffnen: Lieblingsbinder")).to_be_visible()
    assert guest.evaluate("document.documentElement.scrollWidth <= innerWidth")
    # The dev server hydrates relative timestamps; a link can be replaced during hydration.
    guest.wait_for_timeout(1200)
    guest.get_by_role("link",name="Binder öffnen: Lieblingsbinder").click()
    expect(guest).to_have_url(url,timeout=30000)
    expect(guest.get_by_role("heading",name="Lieblingsbinder")).to_be_visible(timeout=30000)
    owner.goto(base+"/de/profil?tab=beitraege")
    expect(owner.get_by_text("Lieblingsbinder",exact=True)).to_be_visible()
    # Restrict the existing source: an already published public link no longer works for guests.
    binder("Jetzt privat","private",b)
    guest.goto(post_url)
    expect(guest.get_by_role("link",name=re.compile("Binder öffnen"))).to_have_count(0)
    owner.goto(url)
    owner.get_by_role("link",name="Binder als Beitrag teilen").click()
    expect(owner.get_by_text("Dieser Binder ist privat.",exact=False)).to_be_visible()
    expect(owner.get_by_role("button",name="Teilen",exact=True)).to_have_count(0)
    # Own physical photo, not catalog art. Seed the card through the local mock only.
    ph=str(uuid.uuid4()); im=Image.new("RGB",(960,1300),(50,100,170))
    ImageDraw.Draw(im).rectangle([80,80,880,1220],outline=(220,180,60),width=30)
    buf=BytesIO();im.save(buf,"JPEG")
    for suffix in (".jpg","_t.jpg"):
        request=urllib.request.Request(f"{mock}/storage/v1/object/listing-photos/{auth['user']['id']}/{ph}{suffix}",buf.getvalue(),headers={"Content-Type":"image/jpeg","Authorization":"Bearer "+token},method="POST")
        urllib.request.urlopen(request).close()
    card_id=req("/rest/v1/rpc/create_listing",{"p":{"title":"Meine Karte","tcg":"pokemon","kind":"single","offer":"trade","handover_event":True,"status":"collection","binder_id":b,"pocket":0,"photos":[ph]}},token)
    owner.goto(url)
    owner.get_by_role("button",name=re.compile("Meine Karte")).click()
    owner.get_by_role("link",name="Als Beitrag zeigen").click()
    expect(owner.get_by_role("button",name="Foto übernehmen")).to_be_visible(timeout=30000)
    expect(owner.get_by_role("button",name="Teilen",exact=True)).to_be_disabled()
    owner.get_by_role("button",name="Foto übernehmen").click()
    owner.get_by_role("button",name="Übernehmen",exact=True).click()
    expect(owner.get_by_role("button",name="Teilen",exact=True)).to_be_enabled(timeout=20000)
    # Das Öffnen des Menüs und des Beitragsentwurfs verschiebt die Karte nicht.
    listing=req("/rest/v1/rpc/get_listing",{"p_id":card_id},token)
    assert listing["listing"]["pocket"] == 0
    print("Binder teilen, öffentliche Vorschau/Raster, private Einschränkung, eigene Karte aus Binder als Foto-Beitragsentwurf: OK")
    browser.close()
