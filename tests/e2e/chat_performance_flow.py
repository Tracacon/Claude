"""Isolierter Mobiltest: Hintergrund-Polling, Rückkehr und bedarfsgerechte Chat-Foto-Signaturen.

Nur mit dem lokalen Supabase-Mock verwenden. Aufruf:
  python3 tests/e2e/chat_performance_flow.py http://127.0.0.1:3005 http://127.0.0.1:54321

Die synthetischen Konten und 40 Fotos werden im lokalen Mock vorbereitet; der tatsächliche
Nachrichtenverlauf und alle gemessenen Browser-Anfragen laufen anschließend über die App.
"""
import base64
import io
import json
import os
import secrets
import sys
import urllib.parse
import uuid
from urllib.request import Request, urlopen

from PIL import Image
from playwright.sync_api import expect, sync_playwright

BASE, MOCK = sys.argv[1:3]
for endpoint in (BASE, MOCK):
    assert urllib.parse.urlsplit(endpoint).hostname in ("127.0.0.1", "localhost"), "Nur Loopback-Testserver erlaubt"
CHROME = os.environ.get("CHROME_PATH", "/usr/bin/google-chrome")
PASSWORD = "Aa1!" + secrets.token_urlsafe(24)


def mock_request(path, data, token=None, content_type="application/json"):
    headers = {"Content-Type": content_type, "apikey": "test"}
    if token:
        headers["Authorization"] = "Bearer " + token
    body = json.dumps(data).encode() if content_type == "application/json" else data
    with urlopen(Request(MOCK + path, data=body, headers=headers), timeout=10) as response:
        payload = response.read()
        return json.loads(payload) if payload else None


def account(email, nickname):
    mock_request("/auth/v1/signup", {"email": email, "password": PASSWORD, "data": {"locale": "de"}})
    session = mock_request("/auth/v1/verify", {"email": email, "token": "123456", "type": "email"})
    mock_request("/rest/v1/rpc/complete_onboarding", {
        "p_nickname": nickname, "p_confirm_age": True, "p_accept_terms": True,
    }, session["access_token"])
    return session


seller_session = account("seller@example.invalid", "Verkaeufer")
buyer_session = account("buyer@example.invalid", "Kaeufer")
sender_token = buyer_session["access_token"]
listing = mock_request("/rest/v1/rpc/create_listing", {"p": {
    "title": "Mock-Karte", "tcg": "pokemon", "kind": "single", "offer": "sell",
    "price_cents": 500, "handover_shipping": True, "photos": [],
}}, seller_session["access_token"])
conversation = mock_request("/rest/v1/rpc/start_conversation", {"p_listing_id": listing}, sender_token)
buf = io.BytesIO()
Image.new("RGB", (240, 320), (80, 120, 160)).save(buf, "JPEG")
photo = buf.getvalue()
for i in range(40):
    photo_id = str(uuid.uuid4())
    mock_request(f"/storage/v1/object/chat-photos/{conversation}/{photo_id}.jpg", photo, sender_token, "image/jpeg")
    mock_request("/rest/v1/rpc/send_message", {
        "p_conversation_id": conversation, "p_photo_id": photo_id, "p_body": f"Mock-Foto {i}",
    }, sender_token)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=[
        "--no-sandbox", "--disable-dev-shm-usage", "--disable-background-networking",
        "--disable-webgl", "--in-process-gpu", "--no-zygote", "--single-process",
        "--proxy-server=http://127.0.0.1:9", "--proxy-bypass-list=127.0.0.1;localhost",
    ])
    seller_context = browser.new_context(viewport={"width": 390, "height": 844}, locale="de-DE",
                                         is_mobile=True, has_touch=True)
    # Nur eine künstliche lokale Session; keine echten Schlüssel oder Konten verwenden.
    key = "sb-" + urllib.parse.urlsplit(MOCK).hostname.split(".")[0] + "-auth-token"
    value = "base64-" + base64.urlsafe_b64encode(json.dumps(seller_session, separators=(",", ":")).encode()).decode().rstrip("=")
    seller_context.add_cookies([{"name": key, "value": value, "url": BASE}])
    # Browser-API bewusst nachstellen, damit Headless-Tab-Auswahl die Messung nicht beeinflusst.
    seller_context.add_init_script("""let hiddenForTest=false;
      Object.defineProperty(document,'visibilityState',{get:()=>hiddenForTest?'hidden':'visible'});
      Object.defineProperty(document,'hidden',{get:()=>hiddenForTest});
      window.testVisibility=(hidden)=>{hiddenForTest=hidden;document.dispatchEvent(new Event('visibilitychange'));};""")
    seller = seller_context.new_page()
    counts = {"polls": 0, "signs": 0}

    def observed(req):
        if req.url.startswith(MOCK + "/rest/v1/rpc/get_messages"):
            counts["polls"] += 1
        if req.method == "POST" and req.url.startswith(MOCK + "/storage/v1/object/sign/chat-photos/"):
            counts["signs"] += 1

    seller.on("request", observed)
    seller.goto(f"{BASE}/de/nachrichten/{conversation}", wait_until="domcontentloaded", timeout=60000)
    expect(seller.get_by_text("Mock-Foto 39", exact=True)).to_be_visible(timeout=30000)
    seller.wait_for_timeout(1500)
    initial_signs = counts["signs"]
    assert 0 < initial_signs < 20, f"Initiale Foto-Signaturen: {initial_signs} von 40"
    # Das älteste Foto wird beim Zurückscrollen nachgeladen.
    older = seller.get_by_text("Mock-Foto 0", exact=True)
    older.scroll_into_view_if_needed()
    expect(older.locator("..").get_by_role("link")).to_be_visible(timeout=10000)
    assert counts["signs"] > initial_signs
    print(f"Foto-Signaturen initial: {initial_signs}/40; weiteres Foto beim Scrollen sichtbar")

    seller.evaluate("testVisibility(true)")
    before = counts["polls"]
    mock_request("/rest/v1/rpc/send_message", {
        "p_conversation_id": conversation, "p_body": "Nachricht im Hintergrund",
    }, sender_token)
    seller.wait_for_timeout(9000)
    assert counts["polls"] == before, f"Hintergrund-Polls: {counts['polls']-before}"
    expect(seller.get_by_text("Nachricht im Hintergrund", exact=True)).to_have_count(0)
    seller.evaluate("testVisibility(false)")
    expect(seller.get_by_text("Nachricht im Hintergrund", exact=True)).to_be_visible(timeout=4000)
    assert counts["polls"] > before
    print("0 Hintergrund-Polls in 9 Sekunden; Nachricht sofort nach Rückkehr angezeigt")
    browser.close()
