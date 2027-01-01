"""Nachgebauter Supabase-Server für den Oberflächentest (nur lokal, nur Test).

Bildet die wenigen Endpunkte nach, die Phase 1 nutzt: Einmalcode, Prüfung,
Nutzer, Profile und die RPC-Funktionen. Die Zugriffsregeln selbst werden in
tests/db gegen echtes Postgres geprüft, nicht hier.

Start: python3 tests/e2e/mock_supabase.py 54321
Gültiger Code ist immer 123456.
"""

import base64
import hashlib
import hmac
import json
import os
import sys
import time
import uuid
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlencode, urlparse

SECRET = b"test-secret"
CODE = "123456"
users: dict[str, dict] = {}  # email -> user
profiles: dict[str, dict] = {}  # id -> profile
sent_codes: list[str] = []
google_codes: dict[str, tuple[str, str]] = {}
listings: dict[str, dict] = {}  # id -> listing
photos: dict[str, dict] = {}  # id -> {listing_id, owner_id, position}
listing_labels: dict[str, str] = {}  # listing_id -> code (QR-Etikett)
dealer_sales: dict[str, dict] = {}  # id -> Abbuchung
reports: dict[str, dict] = {}
feedback: dict[str, dict] = {}  # Kummerkasten
files: dict[str, bytes] = {}  # storage path -> bytes
conversations: dict[str, dict] = {}
messages: list[dict] = []
blocks: set[tuple[str, str]] = set()


PUBLIC_BUCKETS = ("listing-photos", "avatars", "post-photos", "haendler-logos")
posts: dict[str, dict] = {}
profile_pins: dict[str, dict] = {}
post_photos: dict[str, dict] = {}  # foto_id -> {post_id, position}
post_likes: set[tuple[str, str]] = set()  # (post_id, user_id)
listing_likes: set[tuple[str, str]] = set()  # (listing_id, user_id) – Herzen für Karten
comments: dict[str, dict] = {}
SERVICE_KEY = "sb_secret_test"
ODOO_KEY = "odoo-test-key"
events: dict[str, dict] = {}  # id -> event (wie public.events)
listing_events: set[tuple[str, str]] = set()  # (listing_id, event_id)
checkin_codes: dict[str, str] = {}  # event_id -> code
checkins: dict[tuple[str, str], str] = {}  # (event_id, user_id) -> Zeit
sync_state = {"synced_at": None, "error": None}
odoo_calls: list[str] = []


IG_TOKEN = "ig-test-token"
ig_state = {"token": None, "token_refreshed_at": None, "synced_at": None, "error": None, "imported_count": 0}
ig_refreshes: list[str] = []
ig_enabled = {"on": False}  # nur im Instagram-Test eingeschaltet

saved_searches: dict[str, dict] = {}  # Suchaufträge
messe_guest_scans: dict[str, int] = {}
guest_scans: dict[str, int] = {}  # Preis-Check ohne Konto: Scans pro Browser
card_scans: dict[str, int] = {}  # Kartenscanner: Scans pro Mitglied
scanned_saves: list[dict] = []  # Scan-Modus: gemeinsam gespeicherte Karten
SCAN_BINDER = {"id": "00000000-0000-4000-8000-00000000b001", "name": "Scan-Testbinder",
               "color": "red", "visibility": "private", "effect": "none", "cover_image": None}
scan_binder_deleted = False  # Binder löschen (DELETE /rest/v1/binders)
custom_binders: dict[str, dict] = {}
cover_library: dict[tuple[str,str],str] = {}
notes: list[dict] = []  # Benachrichtigungen "search_match" und "follow_request"
kasse_access: dict[str, dict] = {}  # Zugang zur Tageskasse (wie public.kasse_access, 20261226090000_kasse_zugang.sql)


def search_matches(l, s):
    """Wie public._search_matches: dieselben Regeln wie die Marktplatz-Suche (vereinfacht)."""
    if s["tcg"] and l["tcg"] != s["tcg"]:
        return False
    if s["kind"] and l["kind"] != s["kind"]:
        return False
    if s["offer"] and not (l["offer"] == s["offer"] or (s["offer"] in ("sell", "trade") and l["offer"] == "sell_or_trade")):
        return False
    if s["max_cents"] is not None and (l["price_cents"] is None or l["price_cents"] > s["max_cents"]):
        return False
    return s["query"].lower() in (l["title"] + " " + (l.get("description") or "")).lower()


def notify_search_matches(l):
    if l["status"] != "active":
        return
    told = set()
    for s in saved_searches.values():
        if s["user_id"] == l["owner_id"] or s["user_id"] in told or l["id"] in s["hits"] or not search_matches(l, s):
            continue
        s["hits"].add(l["id"])
        told.add(s["user_id"])
        notes.append({"id": str(uuid.uuid4()), "user_id": s["user_id"], "actor_id": l["owner_id"], "listing_id": l["id"],
                      "search_id": s["id"], "created_at": now_iso(), "read": False})


def jpeg(color):
    import io
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (1080, 1350), color).save(buf, "JPEG")
    return buf.getvalue()


IG_IMAGES = {"/ig/a.jpg": (230, 90, 40), "/ig/b.jpg": (40, 160, 90), "/ig/c.jpg": (120, 60, 200), "/ig/reel.jpg": (20, 20, 20)}


def ig_media():
    base = "http://127.0.0.1:54321"
    return [
        {"id": "ig3", "caption": "Trade Night heute ab 18 Uhr! #pokemon", "media_type": "CAROUSEL_ALBUM", "permalink": "https://www.instagram.com/p/IG3/",
         "timestamp": "2026-11-24T17:00:00+0000",
         "children": {"data": [{"media_type": "IMAGE", "media_url": base + "/ig/a.jpg"},
                               {"media_type": "VIDEO", "media_url": base + "/ig/clip.mp4", "thumbnail_url": base + "/ig/reel.jpg"},
                               {"media_type": "IMAGE", "media_url": base + "/ig/b.jpg"}]}},
        {"id": "ig2", "caption": "Neuer Reel aus der Halle", "media_type": "VIDEO", "thumbnail_url": base + "/ig/reel.jpg",
         "media_url": base + "/ig/reel.mp4", "permalink": "https://www.instagram.com/reel/IG2/", "timestamp": "2026-11-22T12:00:00+0000"},
        {"id": "ig1", "caption": "Danke für die tolle Messe!", "media_type": "IMAGE", "media_url": base + "/ig/c.jpg",
         "permalink": "https://www.instagram.com/p/IG1/", "timestamp": "2026-11-20T10:00:00+0000"},
        {"id": "ig1b", "caption": "Noch ein Foto", "media_type": "IMAGE", "media_url": base + "/ig/a.jpg",
         "permalink": "https://www.instagram.com/p/IG1B/", "timestamp": "2026-11-19T10:00:00+0000"},
        {"id": "ig0", "caption": "Ganz alter Beitrag", "media_type": "IMAGE", "media_url": base + "/ig/c.jpg",
         "permalink": "https://www.instagram.com/p/IG0/", "timestamp": "2026-11-01T10:00:00+0000"},
    ]


def odoo_time(hours):
    return time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(time.time() + hours * 3600))


# Nachgebaute Odoo-Termine (Modell event.event). Über /test/odoo änderbar.
odoo_events = [
    {"id": 7, "name": "TNS Stuttgart Testabend", "subtitle": "Trade Night Show", "date_begin": odoo_time(-1), "date_end": odoo_time(5),
     "date_tz": "Europe/Berlin", "address_id": [50, "Halle West"], "is_published": True, "website_url": "/event/tns-stuttgart-7",
     "description": '<p>Tickets: <a href="https://www.eventim.de/event/tns-stuttgart-123/?affiliate=TRA&amp;x=1">EVENTIM</a></p>',
     "x_studio_eventim_link": False},
    {"id": 8, "name": "Messe Kornwestheim", "subtitle": False, "date_begin": odoo_time(24 * 10), "date_end": odoo_time(24 * 10 + 8),
     "date_tz": "Europe/Berlin", "address_id": [51, "Das K."], "is_published": True, "website_url": "/event/messe-8",
     "description": False, "x_studio_eventim_link": "https://www.eventim.de/event/messe-kornwestheim-456/"},
    {"id": 9, "name": "Interner Planungstermin", "subtitle": False, "date_begin": odoo_time(24 * 3), "date_end": odoo_time(24 * 3 + 2),
     "date_tz": "Europe/Berlin", "address_id": False, "is_published": False, "website_url": "/event/intern-9",
     "description": False, "x_studio_eventim_link": False},
]
odoo_partners = {50: {"id": 50, "name": "Halle West", "street": "Hauptstraße 1", "zip": "70173", "city": "Stuttgart"},
                 51: {"id": 51, "name": "Das K.", "street": "Stuttgarter Str. 65", "zip": "70806", "city": "Kornwestheim"}}


def parse_iso(v):
    from datetime import datetime
    return datetime.fromisoformat(v.replace("Z", "+00:00")).timestamp()


def ev_count_listings(eid):
    return sum(1 for (lid, e) in listing_events if e == eid and lid in listings and listings[lid]["status"] in ("active", "reserved"))


def ev_public(e, uid):
    return {k: e[k] for k in ("id", "name", "subtitle", "starts_at", "ends_at", "timezone", "venue", "city", "ticket_url")} | {
        "listing_count": ev_count_listings(e["id"]),
        "checkin_count": sum(1 for (ev, _) in checkins if ev == e["id"]),
        "checked_in": (e["id"], uid) in checkins}


def can_view_binder(uid, binder):
    return bool(binder) and (uid == binder["owner_id"] or is_team(uid)
        or binder["visibility"] == "public" and can_view(uid, binder["owner_id"])
        or binder["visibility"] == "followers" and follows.get((uid,binder["owner_id"])) == "accepted")


def can_view_post(uid, po):
    return bool(po) and (not po["hidden"] or po["author_id"] == uid or is_team(uid)) and can_view(uid, po["author_id"]) \
        and (not po.get("binder_id") or can_view_binder(uid,custom_binders.get(po["binder_id"]))) \
        and (uid is None or is_team(uid) or not blocked_between(uid, po["author_id"])) \
        and (po.get("audience", "public") == "public" or po["author_id"] == uid or is_team(uid)
             or follows.get((uid, po["author_id"])) == "accepted")


def photos_of(pid):
    return [f for f, ph in sorted(post_photos.items(), key=lambda kv: kv[1]["position"]) if ph["post_id"] == pid]


def post_item(po, uid):
    a = profiles[po["author_id"]]
    return {"type": "post", "id": po["id"], "created_at": po["created_at"], "sort_at": max(po["created_at"], po.get("highlighted_at") or ""),
            "caption": po["caption"], "highlighted": bool(po.get("highlighted_at")) and po.get("source", "app") == "app", "hidden": po["hidden"],
            "source": po.get("source", "app"), "external_url": po.get("external_url"), "is_video": po.get("is_video", False),
            "audience": po.get("audience", "public"),
            "binder": custom_binders.get(po.get("binder_id")),
            "author": {"id": a["id"], "nickname": a["nickname"], "avatar_id": a["avatar_id"], "role": a["role"]},
            "photos": photos_of(po["id"]), "like_count": sum(1 for (p_, _) in post_likes if p_ == po["id"]),
            "comment_count": sum(1 for c in comments.values() if c["post_id"] == po["id"]),
            "liked": (po["id"], uid) in post_likes, "is_mine": po["author_id"] == uid}


def grid_row(po):
    ph = photos_of(po["id"])
    return {"id": po["id"], "author_id": po["author_id"], "cover_photo_id": ph[0] if ph else None, "photo_count": len(ph),
            "like_count": sum(1 for (p_, _) in post_likes if p_ == po["id"]),
            "comment_count": sum(1 for c in comments.values() if c["post_id"] == po["id"]), "created_at": po["created_at"]}



def is_dealer(p):
    """Händler (Tischbuchung): alle Konten mit E-Mail-Adresse, die mit „haendler@“ beginnt."""
    return any(u["id"] == p["id"] and u["email"].startswith("haendler@") for u in users.values())


dealer_shops: dict[str, dict] = {}  # user_id -> wie public.dealer_profiles
dealer_offers: dict[tuple[str, str], dict] = {}  # (event_id, user_id) -> „Das bringe ich mit“
used_captchas: set[str] = set()
dealer_requests: dict[tuple[str, str], dict] = {}  # (event_id, user_id) -> Antrag „Händler werden“
DEALER_TCG_KEYS = ["pokemon", "onepiece", "lorcana", "magic", "yugioh", "dragonball", "digimon", "riftbound", "cyberpunk"]
DEALER_PRODUCT_KEYS = ["singles", "sealed", "graded"]


def dealer_overview(p, own):
    """Beispieldaten für den Reiter „Händler“ (wie public.profile_dealer_overview)."""
    now = time.time()
    iso = lambda days, hours=0: time.strftime("%Y-%m-%dT%H:%M:%S+00:00", time.gmtime(now + days * 86400 + hours * 3600))
    shop = {"name": "Hooked Cards", "logo_url": None, "tcgs": ["pokemon", "onepiece", "lorcana"], "other": None,
            "products": ["singles", "sealed", "graded"], "link_url": "https://www.instagram.com/hookedcards/", "link_label": "@hookedcards"}
    rows = [
        {"event_id": "00000000-0000-4000-8000-00000000d001", "event": "New Year Cardshow", "starts_at": iso(20), "ends_at": iso(20, 8),
         "venue": "DAS K", "city": "Kornwestheim", "website_url": "https://www.tracacon.de/event/new-year-cardshow-9", "published": True,
         "name": "Hooked Cards", "odoo_partner_id": 260, "shop": shop,
         "challenge": {"status": "pending", "stand_nr": 3, "display_name": "Hooked Cards", "avatar": p["id"] + "/x.jpg", "claims": 0} if own else None},
        {"event_id": "00000000-0000-4000-8000-00000000d002", "event": "Tracacon Herbst", "starts_at": iso(-60), "ends_at": iso(-60, 8),
         "venue": "Messe", "city": "Stuttgart", "website_url": None, "published": True, "name": "Hooked Cards", "odoo_partner_id": 260,
         "shop": None, "challenge": None},
        {"event_id": "00000000-0000-4000-8000-00000000d003", "event": "Summer Cardshow", "starts_at": iso(-160), "ends_at": iso(-160, 8),
         "venue": None, "city": "Ludwigsburg", "website_url": None, "published": True, "name": "Hooked Cards", "odoo_partner_id": None,
         "shop": None, "challenge": None},
    ]
    for r in rows:
        r["cover_url"] = None
        r["offer"] = dealer_offers.get((r["event_id"], p["id"]))
    return rows


def visits(uid):
    return sum(1 for (_, u) in checkins if u == uid)
follows: dict[tuple[str, str], str] = {}  # (follower, following) -> pending/accepted


def can_view(viewer, owner):
    p = profiles.get(owner)
    return bool(p) and (viewer == owner or p["profile_visibility"] == "public"
                        or follows.get((viewer, owner)) == "accepted" or is_team(viewer))


def profile_by_nick(nick):
    return next((p for p in profiles.values() if (p["nickname"] or "").lower() == (nick or "").lower()), None)
file_owner: dict[str, str] = {}


def sign_token(bucket, path):
    return hmac.new(SECRET, f"{bucket}/{path}".encode(), hashlib.sha256).hexdigest()[:32]


def can_write(u, bucket, path):
    if not u:
        return False
    if bucket in ("listing-photos", "avatars", "post-photos", "haendler-logos"):
        return path.startswith(u["id"] + "/")
    if bucket == "chat-photos":
        c = conversations.get(path.split("/", 1)[0])
        return bool(c and u["id"] in (c["seller_id"], c["buyer_id"]))
    return False


def can_read(u, bucket, path):
    if bucket in PUBLIC_BUCKETS:
        return True
    if not u or bucket != "chat-photos":
        return False
    c = conversations.get(path.split("/", 1)[0])
    if not c:
        return False
    if u["id"] in (c["seller_id"], c["buyer_id"]):
        return True
    return is_team(u["id"]) and any(r.get("conversation_id") == c["id"] for r in reports.values())


def blocked_between(a, b):
    return (a, b) in blocks or (b, a) in blocks


def conv_for(cid, uid):
    c = conversations.get(cid)
    return c if c and uid in (c["seller_id"], c["buyer_id"]) else None


def unread_for(c, uid):
    last = c["seller_last_read_at"] if c["seller_id"] == uid else c["buyer_last_read_at"]
    return sum(1 for m in messages if m["conversation_id"] == c["id"] and m["sender_id"] != uid and (last is None or m["created_at"] > last))


def hidden_for(c, uid):
    return c["seller_hidden_at"] if c["seller_id"] == uid else c["buyer_hidden_at"]


def kasse_view(k, uid):
    if not k:
        return None
    return {"id": k["id"], "event_id": k["event_id"], "event_name": k["event_name"], "status": k["status"],
            "code": k["code"] if k["user_id"] == uid and k["status"] == "approved" else None, "code_until": k.get("code_until")}


def now_iso():
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime()) + f".{int(time.time() * 1e6) % 1000000:06d}Z"


def is_team(uid):
    p = profiles.get(uid or "")
    return bool(p and p["role"] in ("team", "admin"))


def visible(l, uid):
    return l["status"] in ("active", "reserved") or l["owner_id"] == uid or is_team(uid)


def listing_photos(lid):
    return [pid for pid, ph in sorted(photos.items(), key=lambda kv: kv[1]["position"]) if ph["listing_id"] == lid]


class RpcError(Exception):
    def __init__(self, status, code, message):
        self.status, self.code, self.message = status, code, message


def apply_payload(l, p):
    title = (p.get("title") or "").strip()
    if len(title) < 3:
        raise RpcError(400, "23514", 'violates check constraint "listings_title_length"')
    offer = p.get("offer") or "sell"
    price = None if offer == "trade" else p.get("price_cents")
    if offer != "trade" and price is None:
        raise RpcError(400, "23514", 'violates check constraint "listings_price_for_sale"')
    if not (p.get("handover_event") or p.get("handover_pickup") or p.get("handover_shipping")):
        raise RpcError(400, "23514", 'violates check constraint "listings_handover"')
    l.update(title=title, description=p.get("description"), tcg=p["tcg"], kind=p.get("kind") or "single",
             offer=offer, price_cents=price, negotiable=bool(p.get("negotiable")), condition=p.get("condition"),
             card_language=p.get("card_language"), grading=p.get("grading"), city=p.get("city"),
             handover_event=bool(p.get("handover_event")), handover_pickup=bool(p.get("handover_pickup")),
             handover_shipping=bool(p.get("handover_shipping")), updated_at=now_iso())
    if p.get("quantity"):
        l["quantity"] = min(max(int(p["quantity"]), 1), 999)


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def make_jwt(user: dict) -> str:
    header = b64(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    now = int(time.time())
    payload = b64(
        json.dumps(
            {"sub": user["id"], "email": user["email"], "role": "authenticated", "aud": "authenticated",
             "iat": now, "exp": now + 3600, "session_id": str(uuid.uuid4())}
        ).encode()
    )
    sig = b64(hmac.new(SECRET, f"{header}.{payload}".encode(), hashlib.sha256).digest())
    return f"{header}.{payload}.{sig}"


def user_from_token(token: str):
    try:
        header, payload, sig = token.split(".")
        expected = b64(hmac.new(SECRET, f"{header}.{payload}".encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        data = json.loads(base64.urlsafe_b64decode(payload + "=="))
        return next((u for u in users.values() if u["id"] == data["sub"]), None)
    except Exception:
        return None


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def body(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n) if n else b""
        return json.loads(raw) if raw else {}

    def cors(self):
        self.send_header("Access-Control-Allow-Origin", self.headers.get("Origin") or "*")
        self.send_header("Access-Control-Allow-Credentials", "true")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def raw_body(self):
        n = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(n) if n else b""

    def send(self, status, data=None):
        payload = b"" if data is None else json.dumps(data).encode()
        self.send_response(status)
        self.cors()
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def create_user(self, email, meta, confirmed):
        uid = str(uuid.uuid4())
        users[email] = {"id": uid, "email": email, "aud": "authenticated", "role": "authenticated",
                        "app_metadata": {}, "user_metadata": meta, "confirmed": confirmed,
                        "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ")}
        profiles[uid] = {"id": uid, "nickname": None, "city": None, "bio": None, "website": None, "instagram": None,
                         "locale": meta.get("locale", "de"), "role": "member",
                         "age_confirmed_at": None, "terms_accepted_at": None,
                         "avatar_id": None, "profile_visibility": "public", "follow_approval": False,
                         "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ")}
        if len(users) == 1:
            profiles[uid]["role"] = "admin"  # erster Nutzer = Admin, wie per SQL im Handbuch

    @staticmethod
    def public_user(user):
        return {k: v for k, v in user.items() if k not in ("password", "confirmed")}

    def me(self):
        auth = self.headers.get("Authorization", "")
        return user_from_token(auth.removeprefix("Bearer ").strip())

    def session(self, user):
        return {"access_token": make_jwt(user), "token_type": "bearer", "expires_in": 3600,
                "expires_at": int(time.time()) + 3600, "refresh_token": uuid.uuid4().hex, "user": user}

    # --- Auth -------------------------------------------------------------
    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/auth/v1/authorize":
            q = parse_qs(url.query)
            redirect, challenge = q["redirect_to"][0], q["code_challenge"][0]
            assert urlparse(redirect).hostname == "127.0.0.1"
            assert q["provider"] == ["google"] and q["code_challenge_method"] == ["s256"]
            code = uuid.uuid4().hex
            fixture = SimpleCookie(self.headers.get("Cookie", "")).get("tc_oauth_test_account")
            email = fixture.value if fixture else "google-new@example.test"
            google_codes[code] = (email, challenge)
            self.send_response(303)
            self.send_header("Location", redirect + "?" + urlencode({"code": code}))
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if url.path == "/auth/v1/user":
            u = self.me()
            return self.send(200, {k: v for k, v in u.items() if k != "password"}) if u else self.send(401, {"error_code": "bad_jwt", "code": "bad_jwt", "msg": "invalid"})
        if url.path.endswith("jwks.json"):
            return self.send(200, {"keys": []})
        if url.path in ("/rest/v1/listings", "/rest/v1/listing_photos"):
            u = self.me()
            q = parse_qs(url.query)
            own = [l for l in listings.values() if u and l["owner_id"] == u["id"]]
            if url.path.endswith("listing_photos"):
                return self.send(200, [{"id": p} for l in own if l["id"] in q["listing_id"][0] for p in listing_photos(l["id"])])
            if "binder_id" not in q:
                return self.send(200, [{"id": l["id"], "card_image": l.get("card_image"), "negotiable": l.get("negotiable", False)} for l in own])
            return self.send(200, [{"id": l["id"]} for l in own if l.get("binder_id") == q["binder_id"][0][3:] and l["status"] in q["status"][0]])
        if url.path == "/rest/v1/profile_highlights":
            u=self.me()
            return self.send(200,[p for p in profile_pins.values() if u and p["owner_id"]==u["id"]])
        if url.path == "/rest/v1/profiles":
            u = self.me()
            if not u:
                return self.send(401, {"message": "permission denied"})
            q = parse_qs(url.query)
            rows = [p for p in profiles.values() if p["id"] == u["id"] or is_team(u["id"])]  # wie die Zugriffsregel
            if "id" in q:
                rows = [p for p in rows if p["id"] == q["id"][0].removeprefix("eq.")]
            if "nickname" in q:
                needle = q["nickname"][0].removeprefix("ilike.").replace("\\", "").lower()
                rows = [p for p in rows if (p["nickname"] or "").lower() == needle]
            if "vnd.pgrst.object" in self.headers.get("Accept", ""):
                if not rows:
                    return self.send(406, {"code": "PGRST116", "message": "no rows"})
                return self.send(200, rows[0])
            return self.send(200, rows)
        if url.path.startswith("/storage/v1/object/public/") or url.path.startswith("/storage/v1/object/sign/"):
            public = url.path.startswith("/storage/v1/object/public/")
            bucket, path = url.path.split("/object/", 1)[1].split("/", 1)[1].split("/", 1)
            if public and bucket not in PUBLIC_BUCKETS:
                return self.send(400, {"message": "bucket not public"})
            if not public and parse_qs(url.query).get("token", [""])[0] != sign_token(bucket, path):
                return self.send(400, {"message": "invalid signature"})
            data = files.get(f"{bucket}/{path}")
            if data is None:
                return self.send(404, {"message": "not found"})
            self.send_response(200)
            self.cors()
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if url.path == "/test/scanned-saves":
            return self.send(200, scanned_saves)
        if url.path == "/test/codes":
            return self.send(200, sent_codes)
        if url.path == "/test/odoo-calls":
            return self.send(200, odoo_calls)
        if url.path in IG_IMAGES:
            data = jpeg(IG_IMAGES[url.path])
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        q = parse_qs(url.query)
        if url.path == "/refresh_access_token":
            ig_refreshes.append(q.get("access_token", [""])[0])
            return self.send(200, {"access_token": IG_TOKEN + "-verlaengert", "token_type": "bearer", "expires_in": 5184000})
        if url.path.endswith("/me/media") or url.path == "/v23.0/17841477767684437/media":
            ok = ("EAA-test",) if not url.path.endswith("/me/media") else (IG_TOKEN, IG_TOKEN + "-verlaengert")
            if q.get("access_token", [""])[0] not in ok:
                return self.send(400, {"error": {"message": "Invalid OAuth access token", "code": 190}})
            return self.send(200, {"data": ig_media() if ig_enabled["on"] else []})
        if url.path == "/test/ig-refreshes":
            return self.send(200, ig_refreshes)
        return self.send(404, {"message": "not found"})

    def do_POST(self):
        url = urlparse(self.path)
        if url.path.startswith("/storage/v1/object/list/"):
            u = self.me()
            bucket = url.path.split("/object/list/", 1)[1].strip("/")
            data = self.body()
            prefix = (data.get("prefix") or "").strip("/")
            names = [k.split("/", 2)[2] for k in files if k.startswith(f"{bucket}/{prefix}/")] if u else []
            return self.send(200, [{"name": n, "id": n} for n in names])
        if url.path.startswith("/storage/v1/object/sign/"):
            u = self.me()
            rest = url.path.split("/object/sign/", 1)[1]
            data = self.body()
            if "/" not in rest:  # mehrere Pfade auf einmal
                out = [{"path": pth, "error": None if can_read(u, rest, pth) else "not found",
                        "signedURL": f"/object/sign/{rest}/{pth}?token={sign_token(rest, pth)}" if can_read(u, rest, pth) else None}
                       for pth in data.get("paths", [])]
                return self.send(200, out)
            bucket, path = rest.split("/", 1)
            if not can_read(u, bucket, path) or f"{bucket}/{path}" not in files:
                return self.send(400, {"statusCode": "404", "error": "not_found", "message": "Object not found"})
            return self.send(200, {"signedURL": f"/object/sign/{bucket}/{path}?token={sign_token(bucket, path)}"})
        if url.path.startswith("/storage/v1/object/"):
            u = self.me()
            if not u and self.headers.get("Authorization", "") == f"Bearer {SERVICE_KEY}":
                u = {"id": "service"}
            bucket, path = url.path.split("/storage/v1/object/", 1)[1].split("/", 1)
            body = self.raw_body()
            if u and u["id"] != "service" and not can_write(u, bucket, path) or not u:
                return self.send(403, {"statusCode": "403", "error": "Unauthorized", "message": "new row violates row-level security policy"})
            if len(body) > 2097152:
                return self.send(413, {"statusCode": "413", "error": "Payload too large", "message": "too large"})
            ctype = self.headers.get("Content-Type", "")
            if ctype.startswith("multipart/form-data"):
                # supabase-js schickt Blobs im Browser als FormData; die Datei steckt im Teil mit Bild-Typ
                boundary = ctype.split("boundary=", 1)[1].strip('"').encode()
                for part in body.split(b"--" + boundary):
                    head, _, content = part.partition(b"\r\n\r\n")
                    if b"image/" in head.lower():
                        body = content.rsplit(b"\r\n", 1)[0]
                        break
            files[f"{bucket}/{path}"] = body
            file_owner[f"{bucket}/{path}"] = u["id"]
            return self.send(200, {"Key": f"{bucket}/{path}", "Id": path})
        data = self.body()
        # Wie Supabase mit eingeschaltetem Botschutz (MOCK_CAPTCHA=1): jedes Ergebnis gilt nur einmal
        if os.environ.get("MOCK_CAPTCHA") == "1" and (url.path in ("/auth/v1/otp", "/auth/v1/signup", "/auth/v1/resend")
                                                      or (url.path == "/auth/v1/token" and "grant_type=password" in (url.query or ""))):
            token = (data.get("gotrue_meta_security") or {}).get("captcha_token") or ""
            if not token.startswith("ok-") or token in used_captchas:
                return self.send(400, {"error_code": "captcha_failed", "code": "captcha_failed", "msg": "captcha protection: request disallowed"})
            used_captchas.add(token)
        if url.path == "/auth/v1/otp":
            email = data["email"].lower()
            if email not in users:
                if data.get("create_user") is False:
                    return self.send(422, {"error_code": "otp_disabled", "code": "otp_disabled", "msg": "Signups not allowed for otp"})
                self.create_user(email, data.get("data") or {}, confirmed=True)
            sent_codes.append(email)
            return self.send(200, {})
        if url.path == "/auth/v1/signup":
            email = data["email"].lower()
            if email in users and users[email].get("confirmed", True):
                # wie Supabase bei aktiver E-Mail-Bestätigung: Platzhalter ohne Identitäten
                return self.send(200, {"id": str(uuid.uuid4()), "email": email, "aud": "authenticated", "identities": []})
            if email not in users:
                self.create_user(email, data.get("data") or {}, confirmed=False)
            users[email]["password"] = data.get("password")
            sent_codes.append(email)
            u = self.public_user(users[email])
            u["identities"] = [{"id": u["id"], "provider": "email"}]
            return self.send(200, u)
        if url.path == "/auth/v1/resend":
            sent_codes.append(data.get("email", ""))
            return self.send(200, {})
        if url.path == "/auth/v1/verify" and data.get("token_hash"):
            # Link aus der Registrierungsmail: Hash „link-<E-Mail>“, nur einmal gültig
            email = data["token_hash"].removeprefix("link-").replace("_at_", "@").replace("_dot_", ".")
            user = users.get(email)
            if not user or user.get("confirmed", True) or data.get("type") != "email":
                return self.send(403, {"error_code": "otp_expired", "code": "otp_expired", "msg": "Token has expired or is invalid"})
            user["confirmed"] = True
            return self.send(200, self.session(self.public_user(user)))
        if url.path == "/auth/v1/verify":
            user = users.get(data.get("email", "").lower())
            if not user or data.get("token") != CODE:
                return self.send(403, {"error_code": "otp_expired", "code": "otp_expired", "msg": "Token has expired or is invalid"})
            user["confirmed"] = True
            return self.send(200, self.session(self.public_user(user)))
        if url.path == "/auth/v1/token" and "grant_type=pkce" in (url.query or ""):
            entry = google_codes.pop(data.get("auth_code", ""), None)
            verifier = data.get("code_verifier", "")
            digest = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
            if not entry or not verifier or entry[1] != digest:
                return self.send(400, {"code": "bad_code_verifier", "message": "invalid"})
            email = entry[0]
            if email not in users:
                self.create_user(email, {}, confirmed=True)
                users[email]["app_metadata"]["provider"] = "google"
                profiles[users[email]["id"]]["role"] = "member"
            return self.send(200, self.session(self.public_user(users[email])))
        if url.path == "/auth/v1/token" and "grant_type=password" in (url.query or ""):
            user = users.get(data.get("email", "").lower())
            if not user or not user.get("password") or user["password"] != data.get("password"):
                return self.send(400, {"error_code": "invalid_credentials", "code": "invalid_credentials", "msg": "Invalid login credentials"})
            if not user.get("confirmed", True):
                return self.send(400, {"error_code": "email_not_confirmed", "code": "email_not_confirmed", "msg": "Email not confirmed"})
            return self.send(200, self.session(self.public_user(user)))
        if url.path == "/auth/v1/logout":
            return self.send(204)
        if url.path == "/rest/v1/image_library":
            u = self.me()
            if not u or "owner_id" in data:
                return self.send(403, {"code":"42501","message":"permission denied"})
            cover_library.setdefault((u["id"], data["image_id"]), now_iso())
            return self.send(201)
        if url.path == "/rest/v1/collection_removals":
            return self.send(201)
        if url.path.startswith("/rest/v1/rpc/"):
            return self.rpc(url.path.rsplit("/", 1)[1], data)
        if url.path.startswith("/json/2/"):
            return self.odoo(url.path.split("/json/2/", 1)[1], data)
        if url.path == "/test/ig":
            ig_enabled["on"] = bool(data.get("on"))
            return self.send(200, {})
        if url.path == "/test/odoo":
            # Termin verschieben: {"id": 8, "hours": -1} lässt ihn jetzt beginnen
            for e in odoo_events:
                if e["id"] == data["id"]:
                    e["date_begin"] = odoo_time(data["hours"])
                    e["date_end"] = odoo_time(data["hours"] + 6)
            return self.send(200, {})
        return self.send(404, {"message": "not found"})

    def odoo(self, path, data):
        odoo_calls.append(path)
        if self.headers.get("Authorization", "") != f"bearer {ODOO_KEY}":
            return self.send(401, {"name": "odoo.exceptions.AccessDenied", "message": "Access Denied"})
        model, method = path.split("/", 1)
        if model == "event.event" and method == "fields_get":
            names = ["name", "subtitle", "date_begin", "date_end", "date_tz", "address_id", "is_published", "website_url", "description"]
            out = {n: {"type": "char", "string": n} for n in names}
            out["x_studio_eventim_link"] = {"type": "char", "string": "EVENTIM-Link"}
            return self.send(200, out)
        if model == "event.event" and method == "search_read":
            since = data["domain"][0][2]
            rows = [{k: e[k] for k in ["id", *data["fields"]] if k in e} for e in odoo_events if e["date_end"] >= since]
            return self.send(200, rows)
        if model == "res.partner" and method == "read":
            return self.send(200, [odoo_partners[i] for i in data["ids"] if i in odoo_partners])
        return self.send(404, {"message": "not found"})

    def do_PUT(self):
        url = urlparse(self.path)
        data = self.body()
        u = self.me()
        if url.path == "/auth/v1/user" and u:
            if "password" in data:
                if len(data["password"]) < 6:
                    return self.send(422, {"error_code": "weak_password", "code": "weak_password", "msg": "weak"})
                if users[u["email"]].get("password") == data["password"]:
                    return self.send(422, {"error_code": "same_password", "code": "same_password", "msg": "same"})
                users[u["email"]]["password"] = data["password"]
            return self.send(200, {k: v for k, v in users[u["email"]].items() if k != "password"})
        return self.send(401, {"message": "unauthorized"})

    def do_PATCH(self):
        url = urlparse(self.path)
        data = self.body()
        u = self.me()
        if url.path == "/rest/v1/profiles" and u:
            target = parse_qs(url.query)["id"][0].removeprefix("eq.")
            if target == u["id"]:
                profiles[target].update({k: v for k, v in data.items() if k in ("city", "bio", "website", "instagram", "locale")})
            return self.send(204)
        return self.send(401, {"message": "permission denied"})

    def do_DELETE(self):
        global scan_binder_deleted
        url = urlparse(self.path)
        if url.path=="/rest/v1/profile_highlights":
            u=self.me()
            q=parse_qs(url.query)
            for k, pin in list(profile_pins.items()):
                if u and pin["owner_id"]==u["id"] and (q.get("id",[""])[0]=="eq."+k or (pin["binder_id"] and q.get("binder_id",[""])[0]=="eq."+pin["binder_id"])):
                    del profile_pins[k]
            return self.send(204)
        if url.path == "/rest/v1/binders":
            u = self.me()
            if not u:
                return self.send(401, {"message": "permission denied"})
            if SCAN_BINDER["id"] in parse_qs(url.query).get("id", [""])[0]:
                if SCAN_BINDER["visibility"] != "public" and any(l.get("binder_id") == SCAN_BINDER["id"] for l in listings.values()):
                    return self.send(403, {"code": "42501", "message": "private_card_exposed"})  # wie binders_guard_delete
                scan_binder_deleted = True
                for l in listings.values():
                    if l.get("binder_id") == SCAN_BINDER["id"]:
                        l["binder_id"] = None
                        l["pocket"] = None
            return self.send(204)
        if url.path == "/rest/v1/listings":
            u = self.me()
            q = parse_qs(url.query)
            gone = [l for l in listings.values() if u and l["owner_id"] == u["id"] and l.get("binder_id") == q["binder_id"][0][3:] and l["status"] in q["status"][0]]
            for l in gone:
                for pid in listing_photos(l["id"]):
                    photos.pop(pid)
                listings.pop(l["id"])
            return self.send(200, [{"tcg": l["tcg"], "kind": l["kind"]} for l in gone])
        if url.path.startswith("/storage/v1/object/"):
            u = self.me()
            bucket = url.path.split("/storage/v1/object/", 1)[1].strip("/")
            data = self.body()
            removed = []
            for path in data.get("prefixes", []):
                key = f"{bucket}/{path}"
                if u and bucket in ("listing-photos", "avatars") and path.startswith(u["id"] + "/") and key in files:
                    files.pop(key)
                    removed.append({"name": path})
            return self.send(200, removed)
        return self.send(404, {"message": "not found"})

    def rpc(self, name, data):
        try:
            return self.rpc_inner(name, data)
        except RpcError as e:
            return self.send(e.status, {"code": e.code, "message": e.message})

    def public_rpc(self, name, data):
        me = self.me()
        uid = me["id"] if me else None
        if name == "label_lookup":
            lid = next((i for i, c in listing_labels.items() if c == (data.get("p_code") or "").strip().lower()), None)
            l = listings.get(lid)
            if not l:
                return self.send(200, None)
            if l["owner_id"] == uid:
                return self.send(200, {"mine": True, "listing_id": l["id"], "title": l["title"], "tcg": l["tcg"], "kind": l["kind"],
                                       "offer": l["offer"], "price_cents": l["price_cents"], "quantity": l.get("quantity") or 1,
                                       "status": l["status"], "cover_photo_id": (listing_photos(l["id"]) or [None])[0]})
            return self.send(200, {"mine": False, "listing_id": l["id"] if l["status"] in ("active", "reserved") else None})
        if name == "get_listing":
            l = listings.get(data["p_id"])
            if not l or not visible(l, uid):
                return self.send(200, None)
            o = profiles[l["owner_id"]]
            return self.send(200, {"listing": l, "owner": {"nickname": o["nickname"], "role": o["role"], "member_since": o["created_at"],
                                                           "avatar_id": o["avatar_id"] if can_view(uid, o["id"]) else None},
                                   "photos": listing_photos(l["id"]), "is_owner": l["owner_id"] == uid,
                                   "can_moderate": is_team(uid)})
        if name == "get_profile":
            p = profile_by_nick(data["p_nickname"])
            if not p or not p["nickname"]:
                return self.send(200, None)
            cv = can_view(uid, p["id"])
            return self.send(200, {
                "id": p["id"], "nickname": p["nickname"], "role": p["role"], "member_since": p["created_at"],
                "is_me": p["id"] == uid, "can_view": cv, "visibility": p["profile_visibility"],
                "avatar_id": p["avatar_id"] if cv else None, "bio": p["bio"] if cv else None,
                "city": p["city"] if cv else None, "website": p["website"] if cv else None,
                "instagram": p.get("instagram") if cv else None,
                "listing_count": sum(1 for l in listings.values() if l["owner_id"] == p["id"] and l["status"] in ("active", "reserved")),
                "post_count": sum(1 for po in posts.values() if po["author_id"] == p["id"] and not po["hidden"] and (not po.get("binder_id") or can_view_post(uid,po))),
                "follower_count": sum(1 for (a, b), st in follows.items() if b == p["id"] and st == "accepted"),
                "following_count": sum(1 for (a, b), st in follows.items() if a == p["id"] and st == "accepted"),
                "my_follow": follows.get((uid, p["id"]), "none"), "follows_me": follows.get((p["id"], uid)) == "accepted",
                "blocked": bool(uid) and blocked_between(uid, p["id"]),
                "badges": [b for b, ok in (("team", p["role"] in ("team", "admin")), ("dealer", is_dealer(p)), ("founder", True),
                                           ("first_listing", any(l["owner_id"] == p["id"] for l in listings.values())),
                                           ("regular_3", 3 <= visits(p["id"]) < 10)) if ok]})
        if name == "profile_dealer_shop":
            p = profiles.get(data["p_id"])
            ok = p and can_view(uid, p["id"]) and (is_dealer(p) or (p["id"] == uid and is_team(uid)))
            return self.send(200, dealer_shops.get(p["id"]) if ok else None)
        if name == "my_dealer_offers":
            return self.send(200, {ev: o for (ev, u), o in dealer_offers.items() if u == uid})
        if name in ("dealer_profile_save", "dealer_event_offer_save"):
            p = profiles.get(uid)
            if not p:
                return self.send(401, {"code": "28000", "message": "not_authenticated"})
            if not is_dealer(p) and not is_team(uid):
                return self.send(200, "not_dealer")
            tcgs = [k for k in DEALER_TCG_KEYS if k in (data.get("p_tcgs") or [])]
            products = [k for k in DEALER_PRODUCT_KEYS if k in (data.get("p_products") or [])]
            if name == "dealer_event_offer_save":
                note = (data.get("p_note") or "").strip() or None
                if not (tcgs or products or note):
                    dealer_offers.pop((data["p_event"], uid), None)
                else:
                    dealer_offers[(data["p_event"], uid)] = {"tcgs": tcgs, "products": products, "note": note}
                return self.send(200, "ok")
            shop_name = (data.get("p_shop_name") or "").strip()
            if not 1 <= len(shop_name) <= 60:
                return self.send(200, "name")
            link = (data.get("p_link") or "").strip() or None
            if link and not link.startswith("https://"):
                return self.send(200, "link")
            old = dealer_shops.get(uid) or {}
            logo = f"{uid}/{data['p_logo']}.jpg" if data.get("p_logo") else (None if data.get("p_remove_logo") else old.get("logo"))
            if data.get("p_logo") and f"haendler-logos/{logo}" not in files:
                return self.send(200, "logo")
            dealer_shops[uid] = {"shop_name": shop_name, "about": (data.get("p_about") or "").strip() or None, "link_url": link,
                                 "logo": logo, "tcgs": tcgs, "products": products}
            return self.send(200, "ok")
        if name == "profile_dealer_overview":
            p = profiles.get(data["p_id"])
            if not p or not is_dealer(p) or not can_view(uid, p["id"]):
                return self.send(200, [])
            return self.send(200, dealer_overview(p, own=p["id"] == uid or is_team(uid)))
        if name == "profile_listings":
            p = profile_by_nick(data["p_nickname"])
            if not p or not can_view(uid, p["id"]):
                return self.send(200, [])
            rows = [l for l in listings.values() if l["owner_id"] == p["id"] and l["status"] in ("active", "reserved")]
            rows.sort(key=lambda l: l["created_at"], reverse=True)
            return self.send(200, [{**{k: l[k] for k in ("id", "title", "tcg", "kind", "offer", "price_cents", "negotiable", "condition",
                                                         "city", "status", "created_at", "owner_id")},
                                    "owner_nickname": p["nickname"], "cover_photo_id": (listing_photos(l["id"]) or [None])[0],
                                    "total_count": len(rows)} for l in rows])
        if name == "list_follows":
            p = profile_by_nick(data["p_nickname"])
            if not p or not can_view(uid, p["id"]):
                return self.send(200, [])
            kind = data["p_kind"]
            ids = [a for (a, b), st in follows.items() if b == p["id"] and st == "accepted"] if kind == "followers" else \
                  [b for (a, b), st in follows.items() if a == p["id"] and st == "accepted"]
            return self.send(200, [{"id": i, "nickname": profiles[i]["nickname"],
                                    "avatar_id": profiles[i]["avatar_id"] if can_view(uid, i) else None,
                                    "my_follow": follows.get((uid, i), "none"), "is_me": i == uid} for i in ids])
        q = (data.get("p_query") or "").lower()
        rows = [l for l in listings.values() if l["status"] in ("active", "reserved")]
        if q:
            rows = [l for l in rows if q in (l["title"] + " " + (l["description"] or "")).lower()]
        for key, col in (("p_tcg", "tcg"), ("p_kind", "kind")):
            if data.get(key):
                rows = [l for l in rows if l[col] == data[key]]
        if data.get("p_offer"):
            rows = [l for l in rows if l["offer"] == data["p_offer"] or (data["p_offer"] != "sell_or_trade" and l["offer"] == "sell_or_trade")]
        if data.get("p_min_cents") is not None:
            rows = [l for l in rows if l["price_cents"] is not None and l["price_cents"] >= data["p_min_cents"]]
        if data.get("p_max_cents") is not None:
            rows = [l for l in rows if l["price_cents"] is not None and l["price_cents"] <= data["p_max_cents"]]
        rows.sort(key=lambda l: l["created_at"], reverse=True)
        if data.get("p_sort") == "price_asc":
            rows.sort(key=lambda l: (l["price_cents"] is None, l["price_cents"] or 0))
        elif data.get("p_sort") == "price_desc":
            rows.sort(key=lambda l: (l["price_cents"] is None, -(l["price_cents"] or 0)))
        total = len(rows)
        off, lim = data.get("p_offset") or 0, data.get("p_limit") or 24
        out = [{**{k: l[k] for k in ("id", "title", "tcg", "kind", "offer", "price_cents", "negotiable", "condition", "city",
                                     "status", "created_at", "owner_id")},
                "owner_nickname": profiles[l["owner_id"]]["nickname"],
                "cover_photo_id": (listing_photos(l["id"]) or [None])[0], "total_count": total} for l in rows[off:off + lim]]
        return self.send(200, out)

    def rpc_inner(self, name, data):
        if name in ("messe_scan_access", "messe_scan_active", "claim_messe_scan", "claim_messe_scan_ai", "messe_scan_left", "claim_messe_scan_with_left"):
            if self.headers.get("Authorization", "") != f"Bearer {SERVICE_KEY}":
                return self.send(401, {"code": "42501", "message": "permission denied"})
            event = "00000000-0000-4000-8000-00000000e001"
            allowed = os.environ.get("MOCK_MESSE_SCAN") == "1"
            if name == "messe_scan_access":
                if allowed and data.get("p_code_hash") == hashlib.sha256(b"m"*32).hexdigest():
                    from datetime import datetime, timedelta, timezone
                    return self.send(200, {"event_id": event, "closes_at": (datetime.now(timezone.utc)+timedelta(hours=1)).isoformat()})
                return self.send(200, None)
            active = allowed and data.get("p_event") == event
            if name == "messe_scan_active" or name == "claim_messe_scan_ai":
                return self.send(200, active)
            guest=data.get("p_guest")
            used=messe_guest_scans.get(guest,0)
            if name == "messe_scan_left":
                return self.send(200, 50-used if active else None)
            status="closed" if not active else "guest_empty" if used>=50 else "ok"
            if status=="ok":
                used+=1
                messe_guest_scans[guest]=used
            if name == "claim_messe_scan_with_left":
                return self.send(200, {"status":status,"left":50-used if active else None})
            return self.send(200, status)
        if name in ("guest_scans_left", "claim_guest_scan", "refund_guest_scan"):
            if self.headers.get("Authorization", "") != f"Bearer {SERVICE_KEY}":
                return self.send(401, {"code": "42501", "message": "permission denied for function " + name})
            guest = data.get("p_guest")
            used = guest_scans.get(guest, 0)
            if name == "claim_guest_scan":
                if used >= 10:
                    raise RpcError(400, "P0001", "guest_scan_empty")
                used += 1
                guest_scans[guest] = used
            elif name == "refund_guest_scan":
                used = max(0, used - 1)
                guest_scans[guest] = used
            return self.send(200, 10 - used)
        if name in ("sync_events", "sync_events_failed", "instagram_state", "import_instagram_post", "instagram_sync_done"):
            if self.headers.get("Authorization", "") != f"Bearer {SERVICE_KEY}":
                return self.send(401, {"code": "42501", "message": "permission denied for function " + name})
            return self.service_rpc(name, data)
        if name in ("search_listings", "get_listing", "get_profile", "profile_listings", "list_follows", "profile_dealer_overview",
                    "profile_dealer_shop", "dealer_profile_save", "dealer_event_offer_save", "my_dealer_offers", "label_lookup"):
            return self.public_rpc(name, data)
        if name in ("profile_highlights","profile_highlights_v2","my_highlight_candidates","save_content_highlight"):
            u=self.me()
            uid=u["id"] if u else None
            if name in ("profile_highlights","profile_highlights_v2"):
                profile=profile_by_nick(data["p_nickname"])
                if not profile or not can_view(uid,profile["id"]): return self.send(200,[])
                out=[]
                for pin in profile_pins.values():
                    if pin["owner_id"]!=profile["id"]: continue
                    post=posts.get(pin["post_id"])
                    listing=listings.get(pin["listing_id"])
                    if post and not post["hidden"] and can_view_post(uid,post):
                        kind="post"; photo=(photos_of(post["id"]) or [None])[0]; card_photo=None; card_image=None
                    elif listing and listing["status"] in ("collection","active","reserved") and visible(listing,uid):
                        kind="card" if listing["status"]=="collection" else "listing"; photo=None; card_photo=(listing_photos(listing["id"]) or [None])[0]; card_image=listing.get("card_image")
                    else: continue
                    if name=="profile_highlights": continue
                    out.append({**pin,"kind":kind,"target_id":pin["post_id"] or pin["listing_id"],"color":"night","cover_image":None,"card_photo":card_photo,"post_photo":photo,"card_image":card_image})
                return self.send(200,out)
            if not uid: raise RpcError(403,"42501","permission denied")
            kind=data["p_kind"]
            if name=="my_highlight_candidates":
                query=(data.get("p_query") or "").lower()
                if kind=="post":
                    return self.send(200,[{"target_id":p["id"],"title":p["caption"] or "Beitrag","kind":"post","photo_id":(photos_of(p["id"]) or [None])[0],"card_image":None} for p in posts.values() if p["author_id"]==uid and not p["hidden"] and query in p["caption"].lower()][:60])
                return self.send(200,[{"target_id":l["id"],"title":l["title"],"kind":kind,"photo_id":(listing_photos(l["id"]) or [None])[0],"card_image":l.get("card_image")} for l in listings.values() if l["owner_id"]==uid and query in l["title"].lower() and ((kind=="card" and l["status"]=="collection") or (kind=="listing" and l["status"] in ("active","reserved")))][:60])
            target=data["p_target"]
            post=posts.get(target) if kind=="post" else None
            listing=listings.get(target) if kind=="listing" else None
            if not ((post and post["author_id"]==uid and not post["hidden"]) or (listing and listing["owner_id"]==uid and listing["status"] in ("collection","active","reserved"))):
                raise RpcError(404,"P0002","not_found")
            pin=next((x for x in profile_pins.values() if x["post_id"]==target or x["listing_id"]==target),None)
            title=(data.get("p_title") or "").strip()[:20]
            if pin:
                if title: pin["title"]=title
                return self.send(200,pin["id"])
            key=str(uuid.uuid4())
            profile_pins[key]={"id":key,"owner_id":uid,"title":title or (post["caption"] if post else listing["title"])[:20] or "Beitrag","binder_id":None,"post_id":target if post else None,"listing_id":target if listing else None}
            return self.send(200,key)
        if name == "set_listing_binder":  # wie die Datenbank: nie sichtbarer als vorher, sonst erstes freies Fach
            me = self.me()
            card = listings.get(data["p_listing"])
            target = data.get("p_binder")
            own_binders = {**custom_binders, SCAN_BINDER["id"]: {**SCAN_BINDER, "owner_id": me["id"] if me else None}}
            if not me or not card or card["owner_id"] != me["id"] or target and own_binders.get(target, {}).get("owner_id") != me["id"]:
                raise RpcError(404, "P0002", "not_found")
            rank = {"private": 0, "followers": 1, "public": 2}
            old = own_binders.get(card.get("binder_id"))
            new_rank = rank[own_binders[target]["visibility"]] if target else 2
            if card["status"] == "collection" and old and new_rank > rank[old["visibility"]]:
                raise RpcError(403, "42501", "private_card_exposed")
            used = {l["pocket"] for l in listings.values() if l["id"] != card["id"] and target and l.get("binder_id") == target}
            pocket = data.get("p_pocket")
            if pocket in used:
                raise RpcError(409, "23505", "pocket_taken")
            card["binder_id"] = target
            card["pocket"] = None if not target else pocket if pocket is not None else next(n for n in range(9000) if n not in used)
            return self.send(200, card["pocket"])
        if name == "move_listing_pocket":
            me = self.me()
            card = listings.get(data["p_listing"])
            if not me or not card or card["owner_id"] != me["id"] or not card.get("binder_id"):
                raise RpcError(404, "P0002", "not_found")
            pocket = data["p_pocket"]
            occupied = next((l for l in listings.values() if l["owner_id"] == me["id"] and l.get("binder_id") == card["binder_id"] and l.get("pocket") == pocket and l["id"] != card["id"]), None)
            if occupied:
                occupied["pocket"] = card["pocket"]
            card["pocket"] = pocket
            return self.send(200)
        if name in ("save_binder", "set_binder_cover", "my_image_library", "remove_library_image"):
            me = self.me()
            if not me:
                raise RpcError(401, "42501", "not_authenticated")
            uid = me["id"]
            if name == "my_image_library":
                return self.send(200, [{"image_id": image, "kind": "cover", "created_at": created} for (owner,image),created in cover_library.items() if owner == uid])
            if name == "remove_library_image":
                image = data["p_image"]
                cover_library.pop((uid,image),None)
                return self.send(200, not any(b["owner_id"] == uid and b["cover_image"] == image for b in custom_binders.values()))
            if name == "save_binder":
                binder_id = data["p_id"] or str(uuid.uuid4())
                if data["p_id"] and custom_binders.get(binder_id,{}).get("owner_id") != uid:
                    raise RpcError(404, "P0002", "not_found")
                existing = custom_binders.get(binder_id, {})
                custom_binders[binder_id] = {"id":binder_id,"owner_id":uid,"name":data["p_name"],"color":data["p_color"],"visibility":data["p_visibility"],"effect":data["p_effect"],"cover_image":existing.get("cover_image"),"card_count":0}
                return self.send(200, binder_id)
            binder = custom_binders.get(data["p_binder"])
            if not binder or binder["owner_id"] != uid:
                raise RpcError(404, "P0002", "not_found")
            image = data.get("p_image")
            binder["cover_image"] = image
            if image:
                cover_library[(uid,image)] = now_iso()
            return self.send(200, None)
        if name in ("my_binders", "profile_binders", "profile_collection"):
            me = self.me()
            viewer = me["id"] if me else None
            target = profiles.get(viewer) if name == "my_binders" else profile_by_nick(data.get("p_nickname"))
            if not target or not can_view(viewer,target["id"]):
                return self.send(200, [])
            own = [b for b in custom_binders.values() if b["owner_id"] == target["id"] and can_view_binder(viewer,b)]
            scan_rows = [l for l in listings.values() if l["owner_id"] == target["id"] and l.get("binder_id") == SCAN_BINDER["id"]]
            if me and viewer == target["id"] and me["email"] == "scan@example.com" and not scan_binder_deleted:
                own.append({**SCAN_BINDER, "card_count": len(scan_rows)})
            allowed = {b["id"] for b in own}
            rows = [l for l in listings.values() if l["owner_id"] == target["id"] and (not l.get("binder_id") and l["status"] in ("collection", "active", "reserved") or l.get("binder_id") in allowed)]
            if name == "profile_collection":
                return self.send(200, [{**l,"cover_photo_id":(listing_photos(l["id"]) or [None])[0]} for l in rows])
            return self.send(200, [{**b,"card_count":sum(1 for l in rows if l.get("binder_id")==b["id"])} for b in own])
        if name == "listing_like_state":
            me = self.me()
            uid = me["id"] if me else None
            rows = [l for i in (data.get("p_listings") or []) if (l := listings.get(i)) and visible(l, uid)]
            return self.send(200, [{"listing_id": l["id"], "like_count": sum(1 for (x, _) in listing_likes if x == l["id"]),
                                    "liked": (l["id"], uid) in listing_likes} for l in rows])
        if name == "toggle_listing_like":
            me = self.me()
            if not me:
                return self.send(401, {"code": "42501", "message": "not_authenticated"})
            l = listings.get(data["p_listing"])
            if not l or not visible(l, me["id"]):
                raise RpcError(404, "P0002", "not_found")
            if l["owner_id"] == me["id"]:
                raise RpcError(400, "22023", "invalid_action")
            key = (l["id"], me["id"])
            if key in listing_likes:
                listing_likes.discard(key)
            else:
                listing_likes.add(key)
            return self.send(200, {"liked": key in listing_likes, "count": sum(1 for (x, _) in listing_likes if x == l["id"])})
        if name in ("list_events", "get_event", "event_listings", "listing_event_list", "event_sync_state", "profile_events"):
            return self.event_rpc(name, data)
        if name in ("feed", "get_post", "post_comments", "profile_posts", "explore_posts", "search_profiles", "post_binder_previews"):
            return self.feed_rpc(name, data)
        return self.private_rpc(name, data)

    def feed_rpc(self, name, data):
        me = self.me()
        uid = me["id"] if me else None
        if name == "feed":
            follows_any = any(a == uid and st == "accepted" for (a, b), st in follows.items())
            items = []
            for po in posts.values():
                if po["hidden"] or not can_view_post(uid, po):
                    continue
                a = profiles[po["author_id"]]
                if (po["author_id"] == uid or po.get("highlighted_at") or follows.get((uid, po["author_id"])) == "accepted"
                        or (po.get("audience", "public") == "public" and a["profile_visibility"] == "public")):
                    items.append(post_item(po, uid))
            for l in listings.values():
                if l["status"] != "active" or l["owner_id"] == uid or (uid and blocked_between(uid, l["owner_id"])):
                    continue
                if follows_any and follows.get((uid, l["owner_id"])) != "accepted":
                    continue
                o = profiles[l["owner_id"]]
                items.append({"type": "listing", "id": l["id"], "created_at": l["created_at"], "sort_at": l["created_at"],
                              "title": l["title"], "tcg": l["tcg"], "kind": l["kind"], "offer": l["offer"],
                              "price_cents": l["price_cents"], "negotiable": l["negotiable"], "city": l.get("city"),
                              "card_image": l.get("card_image"),
                              "author": {"id": o["id"], "nickname": o["nickname"], "avatar_id": o["avatar_id"] if can_view(uid, o["id"]) else None,
                                         "role": o["role"]},
                              "photos": listing_photos(l["id"]), "is_mine": False})
            before = data.get("p_before") or "9999"
            items = sorted((i for i in items if i["sort_at"] < before), key=lambda i: i["sort_at"], reverse=True)
            return self.send(200, items[: data.get("p_limit") or 10])
        if name == "post_binder_previews":
            return self.send(200, [{"post_id":id,"binder":custom_binders[posts[id]["binder_id"]]} for id in data["p_ids"] if id in posts and posts[id].get("binder_id") and can_view_post(uid,posts[id])])
        if name == "get_post":
            po = posts.get(data["p_id"])
            return self.send(200, post_item(po, uid) if can_view_post(uid, po) else None)
        if name == "post_comments":
            po = posts.get(data["p_post"])
            if not can_view_post(uid, po):
                return self.send(200, [])
            rows = sorted((c for c in comments.values() if c["post_id"] == po["id"]), key=lambda c: c["created_at"])
            return self.send(200, [{"id": c["id"], "body": c["body"], "created_at": c["created_at"], "author_id": c["author_id"],
                                    "author_nickname": profiles[c["author_id"]]["nickname"],
                                    "author_avatar_id": profiles[c["author_id"]]["avatar_id"],
                                    "can_delete": uid in (c["author_id"], po["author_id"]) or is_team(uid)} for c in rows])
        if name == "profile_posts":
            p = profile_by_nick(data["p_nickname"])
            if not p or not can_view(uid, p["id"]):
                return self.send(200, [])
            rows = [po for po in posts.values() if po["author_id"] == p["id"] and can_view_post(uid, po)]
            rows.sort(key=lambda x: x["created_at"], reverse=True)
            return self.send(200, [grid_row(po) for po in rows])
        if name == "explore_posts":
            rows = [po for po in posts.values() if not po["hidden"] and can_view_post(uid, po)
                    and ((profiles[po["author_id"]]["profile_visibility"] == "public" and po.get("audience", "public") == "public")
                         or po.get("highlighted_at"))]
            rows.sort(key=lambda x: (bool(x.get("highlighted_at")), x["created_at"]), reverse=True)
            return self.send(200, [grid_row(po) for po in rows[:30]])
        if name == "search_profiles":
            q = (data.get("p_query") or "").strip().lower()
            rows = [p for p in profiles.values() if q and p["nickname"] and q in p["nickname"].lower()]
            rows.sort(key=lambda p: (p["nickname"].lower() != q, not p["nickname"].lower().startswith(q), p["nickname"]))
            return self.send(200, [{"id": p["id"], "nickname": p["nickname"], "avatar_id": p["avatar_id"] if can_view(uid, p["id"]) else None,
                                    "role": p["role"], "follower_count": sum(1 for (a, b), st in follows.items() if b == p["id"] and st == "accepted")}
                                   for p in rows[:20]])
        return self.send(404, {"message": "unknown rpc"})

    def service_rpc(self, name, data):
        if name == "instagram_state":
            nick = profile_by_nick(data.get("p_author_nickname") or "")
            admin = sorted((p for p in profiles.values() if p["role"] == "admin" and p["nickname"]), key=lambda p: p["created_at"])
            author = nick or (admin[0] if admin else None)
            return self.send(200, {"token": ig_state["token"], "token_refreshed_at": ig_state["token_refreshed_at"],
                                   "synced_at": ig_state["synced_at"], "author_id": author["id"] if author else None,
                                   "known": [po["external_id"] for po in posts.values() if po.get("source") == "instagram"]})
        if name == "import_instagram_post":
            p = data["p"]
            ex = next((po for po in posts.values() if po.get("external_id") == p["external_id"]), None)
            if ex:
                return self.send(200, ex["id"])
            pid = str(uuid.uuid4())
            ts = p["created_at"].replace("+0000", "Z")
            posts[pid] = {"id": pid, "author_id": p["author_id"], "caption": p["caption"], "created_at": ts, "highlighted_at": ts,
                          "hidden": False, "source": "instagram", "external_id": p["external_id"], "external_url": p["external_url"],
                          "is_video": p["is_video"]}
            for i, f in enumerate(p["photos"]):
                post_photos[f] = {"post_id": pid, "position": i}
            ig_state["imported_count"] += 1
            return self.send(200, pid)
        if name == "instagram_sync_done":
            ig_state.update(synced_at=now_iso(), error=data.get("p_error"))
            if data.get("p_token"):
                ig_state.update(token=data["p_token"], token_refreshed_at=now_iso())
            return self.send(204)
        if name == "sync_events_failed":
            sync_state.update(synced_at=now_iso(), error=data["p_error"])
            return self.send(204)
        p = data["p"]
        seen = set()
        for e in p["events"]:
            ex = next((x for x in events.values() if x["odoo_id"] == e["odoo_id"]), None)
            row = {**(ex or {"id": str(uuid.uuid4())}), **{k: e.get(k) for k in (
                "odoo_id", "name", "subtitle", "starts_at", "ends_at", "timezone", "venue", "address", "city", "ticket_url",
                "website_url", "published")}}
            events[row["id"]] = row
            seen.add(e["odoo_id"])
        for ev in events.values():
            if ev["odoo_id"] not in seen and parse_iso(ev["ends_at"]) >= parse_iso(p["since"]):
                ev["published"] = False
        sync_state.update(synced_at=now_iso(), error=None)
        return self.send(200, len(p["events"]))

    def event_rpc(self, name, data):
        me = self.me()
        uid = me["id"] if me else None
        now = time.time()
        if name == "event_sync_state":
            return self.send(200, {"synced_at": sync_state["synced_at"], "error": sync_state["error"] if is_team(uid) else None})
        if name == "list_events":
            past = data.get("p_past")
            rows = [e for e in events.values() if e["published"] and ((parse_iso(e["ends_at"]) < now) == bool(past))]
            rows.sort(key=lambda e: e["starts_at"], reverse=bool(past))
            return self.send(200, [ev_public(e, uid) for e in rows[: data.get("p_limit") or 30]])
        if name == "get_event":
            e = events.get(data["p_id"])
            if not e or not (e["published"] or is_team(uid)):
                return self.send(200, None)
            st, en = parse_iso(e["starts_at"]), parse_iso(e["ends_at"])
            return self.send(200, {**{k: v for k, v in e.items() if k != "odoo_id"}, **ev_public(e, uid),
                                   "is_past": en < now, "checkin_open": st - 7200 <= now <= en + 7200})
        if name == "event_listings":
            rows = [listings[lid] for (lid, eid) in listing_events if eid == data["p_event"] and lid in listings
                    and listings[lid]["status"] in ("active", "reserved")]
            rows.sort(key=lambda l: l["created_at"], reverse=True)
            return self.send(200, [{**{k: l[k] for k in ("id", "title", "tcg", "kind", "offer", "price_cents", "negotiable", "condition",
                                                         "city", "status", "created_at", "owner_id")},
                                    "owner_nickname": profiles[l["owner_id"]]["nickname"],
                                    "cover_photo_id": (listing_photos(l["id"]) or [None])[0], "total_count": len(rows)} for l in rows])
        if name == "listing_event_list":
            rows = [events[eid] for (lid, eid) in listing_events if lid == data["p_listing"] and eid in events
                    and events[eid]["published"] and parse_iso(events[eid]["ends_at"]) >= now]
            rows.sort(key=lambda e: e["starts_at"])
            return self.send(200, [{k: e[k] for k in ("id", "name", "starts_at", "ends_at", "city")} for e in rows])
        if name == "profile_events":
            p = profile_by_nick(data["p_nickname"])
            if not p or not can_view(uid, p["id"]):
                return self.send(200, [])
            rows = [events[eid] for (eid, u) in checkins if u == p["id"]]
            return self.send(200, [{k: e[k] for k in ("id", "name", "starts_at", "city")} for e in rows])
        return self.send(404, {"message": "unknown rpc"})

    def private_rpc(self, name, data):
        u = self.me()
        if not u:
            return self.send(401, {"code": "42501", "message": "permission denied"})
        me = profiles[u["id"]]
        if name == "create_saved_search":
            q = (data.get("p_query") or "").strip()
            if not 2 <= len(q) <= 100:
                raise RpcError(400, "22023", "search_query_invalid")
            key = (q.lower(), data.get("p_tcg"), data.get("p_kind"), data.get("p_offer"), data.get("p_max_cents"))
            for s_ in saved_searches.values():
                if s_["user_id"] == u["id"] and (s_["query"].lower(), s_["tcg"], s_["kind"], s_["offer"], s_["max_cents"]) == key:
                    return self.send(200, s_["id"])
            if sum(1 for s_ in saved_searches.values() if s_["user_id"] == u["id"]) >= 10:
                raise RpcError(400, "54000", "too_many_searches")
            sid = str(uuid.uuid4())
            s_ = {"id": sid, "user_id": u["id"], "query": q, "tcg": data.get("p_tcg"), "kind": data.get("p_kind"),
                  "offer": data.get("p_offer"), "max_cents": data.get("p_max_cents"), "created_at": now_iso(), "hits": set()}
            s_["hits"] = {l["id"] for l in listings.values() if l["status"] in ("active", "reserved") and search_matches(l, s_)}
            saved_searches[sid] = s_
            return self.send(200, sid)
        if name == "claim_card_scan":
            used = card_scans.get(u["id"], 0)
            if used >= 200:
                raise RpcError(400, "P0001", "scan_limit_reached")
            card_scans[u["id"]] = used + 1
            return self.send(200, 200 - used - 1)
        if name == "my_card_scans_left":
            return self.send(200, 200 - card_scans.get(u["id"], 0))
        if name == "add_scanned_cards":
            # wie die Datenbank: Zustand Pflicht, Titel aus Name und Nummer, Status Sammlung
            ids = []
            for c in data["p_cards"]:
                if not c.get("condition"):
                    raise RpcError(400, "23514", "condition_required")
                lid = str(uuid.uuid4())
                l = {"id": lid, "owner_id": u["id"], "status": "collection", "removed_reason": None, "created_at": now_iso()}
                apply_payload(l, {"title": " ".join(x for x in (c.get("card_name"), c.get("card_number")) if x), "tcg": "pokemon",
                                  "kind": "single", "offer": "trade", "condition": c["condition"],
                                  "card_language": c.get("card_language") or None, "handover_event": True})
                for k in ("card_ref", "card_name", "card_name_en", "card_set", "card_number", "card_rarity", "card_image", "variant"):
                    l[k] = c.get(k) or None
                l["quantity"] = c.get("quantity") or 1
                if data.get("p_binder") == SCAN_BINDER["id"] and u["email"] == "scan@example.com":
                    used = {l["pocket"] for l in listings.values() if l.get("binder_id") == SCAN_BINDER["id"] and l["owner_id"] == u["id"]}
                    pocket = c.get("pocket")
                    l["binder_id"] = SCAN_BINDER["id"]
                    l["pocket"] = pocket if pocket is not None and pocket not in used else next(n for n in range(9000) if n not in used)
                listings[lid] = l
                ids.append(lid)
            scanned_saves.append({"binder": data.get("p_binder"), "cards": data["p_cards"]})
            return self.send(200, ids)
        if name == "delete_saved_search":
            s_ = saved_searches.get(data["p_id"])
            if s_ and s_["user_id"] == u["id"]:
                saved_searches.pop(s_["id"])
                notes[:] = [n for n in notes if n["search_id"] != s_["id"]]
            return self.send(204)
        if name == "my_saved_searches":
            rows = sorted((s_ for s_ in saved_searches.values() if s_["user_id"] == u["id"]), key=lambda x: x["created_at"], reverse=True)
            return self.send(200, [{k: s_[k] for k in ("id", "query", "tcg", "kind", "offer", "max_cents", "created_at")} | {
                "match_count": sum(1 for l in listings.values() if l["status"] in ("active", "reserved")
                                   and l["owner_id"] != u["id"] and search_matches(l, s_))} for s_ in rows])
        if name == "my_notifications":
            out = []
            for n in sorted((n for n in notes if n["user_id"] == u["id"]), key=lambda n: n["created_at"], reverse=True):
                a, l = profiles[n["actor_id"]], listings.get(n.get("listing_id"))
                kind = n.get("kind", "search_match")
                out.append({"id": n["id"], "kind": kind, "created_at": n["created_at"], "read": n["read"],
                            "actor": {"id": a["id"], "nickname": a["nickname"], "avatar_id": None},
                            "post_id": None, "post_author_id": None, "post_cover_id": None, "comment": None,
                            "listing_id": n["listing_id"], "listing_title": l["title"] if l else None,
                            "listing_owner_id": l["owner_id"] if l else None,
                            "listing_cover_id": (listing_photos(l["id"]) or [None])[0] if l else None,
                            "search_query": saved_searches[n["search_id"]]["query"] if n.get("search_id") else None,
                            "my_follow": follows.get((u["id"], a["id"])),
                            "request_open": kind == "follow_request" and follows.get((a["id"], u["id"])) == "pending",
                            "kasse": kasse_view(kasse_access.get(n.get("kasse_id")), u["id"])})
            return self.send(200, out)
        if name == "unread_notification_count":
            return self.send(200, sum(1 for n in notes if n["user_id"] == u["id"] and not n["read"]))
        if name == "mark_notifications_read":
            for n in notes:
                if n["user_id"] == u["id"]:
                    n["read"] = True
            return self.send(204)
        if name == "complete_onboarding":
            nick = data["p_nickname"]
            if any((p["nickname"] or "").lower() == nick.lower() for p in profiles.values() if p["id"] != u["id"]) \
                    or nick.lower() == "vergeben":
                return self.send(409, {"code": "23505",
                                       "message": 'duplicate key value violates unique constraint "profiles_nickname_unique"'})
            me.update(nickname=nick, age_confirmed_at="now", terms_accepted_at="now")
            return self.send(200, me)
        if name == "admin_list_users":
            if me["role"] != "admin":
                return self.send(403, {"code": "42501", "message": "forbidden"})
            rows = [{"id": p["id"], "email": e["email"], "nickname": p["nickname"], "role": p["role"],
                     "created_at": p["created_at"], "last_sign_in_at": None}
                    for e in users.values() for p in [profiles[e["id"]]]]
            return self.send(200, rows)
        if name == "set_user_role":
            if me["role"] != "admin":
                return self.send(403, {"code": "42501", "message": "forbidden"})
            target = profiles[data["p_user_id"]]
            admins = [p for p in profiles.values() if p["role"] == "admin"]
            if data["p_role"] != "admin" and target["role"] == "admin" and len(admins) <= 1:
                return self.send(400, {"code": "22023", "message": "last_admin"})
            target["role"] = data["p_role"]
            return self.send(200, target)
        if name == "create_listing":
            if not me.get("nickname"):
                raise RpcError(403, "42501", "profile_incomplete")
            p = data["p"]
            # Wie die Datenbank: höchstens 30 neue Inserate in 24 Stunden (hier ohne Zeitfenster)
            if p.get("status") != "collection" and sum(1 for x in listings.values() if x["owner_id"] == u["id"] and x["status"] != "collection") >= 30:
                raise RpcError(400, "54000", "rate_limited")
            lid = str(uuid.uuid4())
            l = {"id": lid, "owner_id": u["id"], "status": "active", "removed_reason": None, "created_at": now_iso()}
            apply_payload(l, p)
            if p.get("status") == "collection" and p.get("binder_id") in custom_binders and custom_binders[p["binder_id"]]["owner_id"] == u["id"]:
                l["status"] = "collection"
                l["binder_id"], l["pocket"] = p["binder_id"], p.get("pocket",0)
            if len(p.get("photos") or []) > 6:
                raise RpcError(400, "54000", "too_many_photos")
            listings[lid] = l
            for i, pid in enumerate(p.get("photos") or []):
                photos[pid] = {"listing_id": lid, "owner_id": u["id"], "position": i}
            notify_search_matches(l)
            return self.send(200, lid)
        if name == "set_listing_details":
            l = listings.get(data["p_id"])
            if not l or l["owner_id"] != u["id"]:
                raise RpcError(404, "P0002", "not_found")
            for k in ("card_ref", "card_name", "card_name_en", "card_set", "card_number", "card_rarity", "card_image", "variant"):
                if k in data["p"]:
                    l[k] = data["p"][k] or None
            # Bulk: ungefähre Anzahl und mit/ohne Holos (wie die Datenbank: 1 bis 100.000)
            if "bulk_count" in data["p"]:
                n = data["p"]["bulk_count"]
                if n is not None and not (1 <= int(n) <= 100000):
                    raise RpcError(400, "23514", "check_violation")
                l["bulk_count"] = n
            if "bulk_holo" in data["p"]:
                l["bulk_holo"] = data["p"]["bulk_holo"]
            return self.send(204)
        if name == "quick_mark":
            l = listings.get(data["p_id"])
            if not l or l["owner_id"] != u["id"]:
                raise RpcError(404, "P0002", "not_found")
            # "collection" = nur Sammlung, sonst ins Angebot
            l["status"] = "collection" if data["p_offer"] == "collection" else "active"
            if data["p_offer"] != "collection":
                l["offer"] = data["p_offer"]
            l["price_cents"] = data["p_price_cents"]
            l["negotiable"] = data["p_negotiable"]
            return self.send(204)
        if name == "update_listing":
            l = listings.get(data["p_id"])
            if not l or l["owner_id"] != u["id"]:
                raise RpcError(404, "P0002", "not_found")
            if l["status"] == "removed":
                raise RpcError(403, "42501", "listing_removed")
            p = data["p"]
            apply_payload(l, p)
            keep = p.get("photos") or []
            removed = [pid for pid in listing_photos(l["id"]) if pid not in keep]
            for pid in removed:
                photos.pop(pid)
            for i, pid in enumerate(keep):
                photos[pid] = {"listing_id": l["id"], "owner_id": u["id"], "position": i}
            return self.send(200, removed)
        if name == "set_listing_status":
            l = listings.get(data["p_id"])
            if data["p_status"] == "removed":
                raise RpcError(403, "42501", "forbidden")
            if not l or l["owner_id"] != u["id"]:
                raise RpcError(404, "P0002", "not_found")
            if l["status"] == "removed":
                raise RpcError(403, "42501", "listing_removed")
            l["status"] = data["p_status"]
            return self.send(204)
        if name == "delete_listing":
            l = listings.get(data["p_id"])
            if not l or l["owner_id"] != u["id"]:
                raise RpcError(404, "P0002", "not_found")
            gone = listing_photos(l["id"])
            for pid in gone:
                photos.pop(pid)
            listings.pop(l["id"])
            return self.send(200, gone)
        if name == "remove_listing":
            # Wie delete_listing, aber mit Pflicht-Grund (Statistik collection_removals)
            if data.get("p_reason") not in ("traded", "sold", "gifted", "other"):
                raise RpcError(400, "22023", "invalid_action")
            l = listings.get(data["p_id"])
            if not l or l["owner_id"] != u["id"]:
                raise RpcError(404, "P0002", "not_found")
            gone = listing_photos(l["id"])
            for pid in gone:
                photos.pop(pid)
            listings.pop(l["id"])
            return self.send(200, gone)
        # QR-Etiketten und Verkaufsliste (Migration 20261215120000_haendler_etiketten.sql); Händler = hier Team/Admin
        if name == "my_label_items":
            if me["role"] not in ("team", "admin"):
                return self.send(200, None)
            rows = [{"id": l["id"], "title": l["title"], "tcg": l["tcg"], "kind": l["kind"], "offer": l["offer"],
                     "price_cents": l["price_cents"], "quantity": l.get("quantity") or 1, "created_at": l["created_at"],
                     "code": listing_labels.get(l["id"]), "cover_photo_id": (listing_photos(l["id"]) or [None])[0]}
                    for l in sorted(listings.values(), key=lambda x: x["created_at"], reverse=True)
                    if l["owner_id"] == u["id"] and l["status"] in ("active", "reserved")]
            return self.send(200, rows)
        if name == "make_labels":
            if me["role"] not in ("team", "admin"):
                raise RpcError(403, "42501", "not_dealer")
            out = []
            for lid in data.get("p_ids") or []:
                l = listings.get(lid)
                if l and l["owner_id"] == u["id"]:
                    if lid not in listing_labels and l["status"] in ("active", "reserved"):
                        listing_labels[lid] = uuid.uuid4().hex[:12]
                    if lid in listing_labels:
                        out.append({"id": lid, "code": listing_labels[lid]})
            return self.send(200, out)
        if name == "label_sell":
            lid = next((i for i, c in listing_labels.items() if c == (data.get("p_code") or "").strip().lower()), None)
            l = listings.get(lid)
            if not l or l["owner_id"] != u["id"]:
                raise RpcError(404, "P0002", "not_found")
            if data.get("p_outcome") not in ("sold", "traded"):
                raise RpcError(400, "22023", "invalid_action")
            if l["status"] not in ("active", "reserved"):
                raise RpcError(400, "22023", "already_sold")
            have, n = l.get("quantity") or 1, data.get("p_quantity") or 0
            if not 1 <= n <= have:
                raise RpcError(400, "22023", "invalid_quantity")
            left = have - n
            sale = {"id": str(uuid.uuid4()), "owner_id": u["id"], "listing_id": lid, "title": l["title"], "tcg": l["tcg"], "kind": l["kind"],
                    "outcome": data["p_outcome"], "quantity": n, "list_price_cents": l["price_cents"], "price_cents": data.get("p_price_cents"),
                    "prev_status": l["status"] if left == 0 else None, "sold_at": now_iso(), "event_id": None, "event": None}
            dealer_sales[sale["id"]] = sale
            if left == 0:
                l["status"] = "done"
            else:
                l["quantity"] = left
            return self.send(200, {"sale_id": sale["id"], "left": left})
        if name == "my_sales":
            rows = [{**{k: v for k, v in x.items() if k not in ("owner_id", "listing_id", "prev_status")}, "listing_exists": x["listing_id"] in listings}
                    for x in sorted(dealer_sales.values(), key=lambda x: x["sold_at"], reverse=True) if x["owner_id"] == u["id"]]
            return self.send(200, rows)
        if name == "sale_set_price":
            x = dealer_sales.get(data["p_id"])
            if not x or x["owner_id"] != u["id"]:
                raise RpcError(404, "P0002", "not_found")
            x["price_cents"] = data.get("p_price_cents")
            return self.send(204)
        if name == "sale_undo":
            x = dealer_sales.get(data["p_id"])
            if not x or x["owner_id"] != u["id"]:
                raise RpcError(404, "P0002", "not_found")
            dealer_sales.pop(x["id"])
            l = listings.get(x["listing_id"])
            if l and x["prev_status"] and l["status"] == "done":
                l["status"] = x["prev_status"]
                return self.send(200, "restored")
            if l and not x["prev_status"] and l["status"] in ("active", "reserved"):
                l["quantity"] = min((l.get("quantity") or 1) + x["quantity"], 999)
                return self.send(200, "restored")
            return self.send(200, "removed")
        if name == "my_dealer_requests":
            return self.send(200, [{"event_id": e, "event": events[e]["name"], "name": r["name"], "status": r["status"]}
                                   for (e, who), r in dealer_requests.items() if who == u["id"] and e in events])
        if name == "dealer_request":
            dealer_requests[(data["p_event"], u["id"])] = {"name": data["p_name"], "status": "pending"}
            return self.send(200, "ok")
        if name == "my_listings":
            rows = [{"id": l["id"], "title": l["title"], "tcg": l["tcg"], "offer": l["offer"], "price_cents": l["price_cents"],
                     "status": l["status"], "removed_reason": l["removed_reason"], "created_at": l["created_at"],
                     "cover_photo_id": (listing_photos(l["id"]) or [None])[0]}
                    for l in sorted(listings.values(), key=lambda x: x["created_at"], reverse=True) if l["owner_id"] == u["id"]]
            return self.send(200, rows)
        if name == "report_content":
            lid, pid = data.get("p_listing_id"), data.get("p_profile_id")
            if (lid and listings.get(lid, {}).get("owner_id") == u["id"]) or pid == u["id"]:
                raise RpcError(400, "22023", "cannot_report_own")
            if any(r["reporter_id"] == u["id"] and r["status"] == "open" and r["listing_id"] == lid and r["profile_id"] == pid
                   for r in reports.values()):
                raise RpcError(409, "23505", "already_reported")
            rid = str(uuid.uuid4())
            reports[rid] = {"id": rid, "reporter_id": u["id"], "listing_id": lid, "profile_id": pid, "conversation_id": None, "reason": data["p_reason"],
                            "details": data.get("p_details"), "status": "open", "created_at": now_iso()}
            return self.send(204)
        if name == "open_report_count":
            return self.send(200, sum(1 for r in reports.values() if r["status"] == "open") if is_team(u["id"]) else 0)
        if name == "submit_feedback":
            fid = str(uuid.uuid4())
            feedback[fid] = {"id": fid, "author_id": u["id"], "kind": data["p_kind"], "body": data["p_body"].strip(), "page": data.get("p_page"),
                             "device": data.get("p_device"), "status": "new", "note": None, "handled_by": None, "created_at": now_iso()}
            return self.send(200, fid)
        if name == "my_feedback":
            mine = sorted((f for f in feedback.values() if f["author_id"] == u["id"]), key=lambda f: f["created_at"], reverse=True)
            return self.send(200, [{k: f[k] for k in ("id", "kind", "body", "status", "created_at")} for f in mine])
        if name == "new_feedback_count":
            return self.send(200, sum(1 for f in feedback.values() if f["status"] == "new") if is_team(u["id"]) else 0)
        if name == "list_feedback":
            if not is_team(u["id"]):
                raise RpcError(403, "42501", "forbidden")
            rows = sorted((f for f in feedback.values() if (f["status"] == "done") == bool(data.get("p_done"))), key=lambda f: f["created_at"], reverse=True)
            out = []
            for f in rows:
                a, h = profiles.get(f["author_id"] or "", {}), profiles.get(f["handled_by"] or "", {})
                out.append({**{k: f[k] for k in ("id", "kind", "body", "page", "device", "status", "note", "created_at")}, "updated_at": f["created_at"],
                            "author_id": f["author_id"], "author_nickname": a.get("nickname"), "author_avatar_id": a.get("avatar_id"),
                            "handled_by_nickname": h.get("nickname"), "total_count": len(rows)})
            return self.send(200, out)
        if name == "set_feedback_status":
            if not is_team(u["id"]):
                raise RpcError(403, "42501", "forbidden")
            f = feedback.get(data["p_id"])
            if not f:
                raise RpcError(404, "P0002", "not_found")
            f.update(status=data["p_status"], handled_by=u["id"], note=(data.get("p_note") or f["note"]))
            return self.send(204)
        if name == "list_open_reports":
            if not is_team(u["id"]):
                raise RpcError(403, "42501", "forbidden")
            open_r = sorted((r for r in reports.values() if r["status"] == "open"), key=lambda r: r["created_at"])
            rows = []
            for r in open_r:
                l = listings.get(r["listing_id"] or "")
                pr = profiles.get(r["profile_id"] or "")
                rows.append({"id": r["id"], "reason": r["reason"], "details": r["details"], "created_at": r["created_at"],
                             "reporter_nickname": profiles.get(r["reporter_id"], {}).get("nickname"),
                             "listing_id": l["id"] if l else None, "listing_title": l["title"] if l else None,
                             "listing_status": l["status"] if l else None,
                             "listing_owner_nickname": profiles[l["owner_id"]]["nickname"] if l else None,
                             "profile_id": pr["id"] if pr else None, "profile_nickname": pr["nickname"] if pr else None,
                             "conversation_id": r.get("conversation_id"),
                             "conversation_title": conversations[r["conversation_id"]]["listing_title"] if r.get("conversation_id") in conversations else None,
                             "post_id": r.get("post_id"), "post_caption": posts[r["post_id"]]["caption"] if r.get("post_id") in posts else None,
                             "post_author_nickname": profiles[posts[r["post_id"]]["author_id"]]["nickname"] if r.get("post_id") in posts else None,
                             "post_hidden": posts[r["post_id"]]["hidden"] if r.get("post_id") in posts else None,
                             "comment_id": r.get("comment_id"), "comment_body": comments[r["comment_id"]]["body"] if r.get("comment_id") in comments else None,
                             "comment_author_nickname": profiles[comments[r["comment_id"]]["author_id"]]["nickname"] if r.get("comment_id") in comments else None,
                             "total_count": len(open_r)})
            return self.send(200, rows)
        if name == "moderate_listing":
            if not is_team(u["id"]):
                raise RpcError(403, "42501", "forbidden")
            l = listings.get(data["p_id"])
            if not l:
                raise RpcError(404, "P0002", "not_found")
            if data["p_action"] == "remove":
                reason = (data.get("p_reason") or "").strip()
                if not reason:
                    raise RpcError(400, "22023", "reason_required")
                l.update(status="removed", removed_reason=reason)
                for r in reports.values():
                    if r["listing_id"] == l["id"] and r["status"] == "open":
                        r["status"] = "resolved"
            else:
                l.update(status="active", removed_reason=None)
            return self.send(204)
        if name == "close_report":
            if not is_team(u["id"]):
                raise RpcError(403, "42501", "forbidden")
            r = reports.get(data["p_id"])
            if not r or r["status"] != "open":
                raise RpcError(404, "P0002", "not_found")
            r["status"] = data["p_status"]
            return self.send(204)
        if name == "start_conversation":
            l = listings.get(data["p_listing_id"])
            if not me.get("nickname"):
                raise RpcError(403, "42501", "profile_incomplete")
            if not l or l["status"] not in ("active", "reserved"):
                raise RpcError(404, "P0002", "not_found")
            if l["owner_id"] == u["id"]:
                raise RpcError(400, "22023", "cannot_message_self")
            if blocked_between(u["id"], l["owner_id"]):
                raise RpcError(403, "42501", "blocked")
            for c in conversations.values():
                if c["listing_id"] == l["id"] and c["buyer_id"] == u["id"]:
                    c["buyer_hidden_at"] = None
                    return self.send(200, c["id"])
            cid = str(uuid.uuid4())
            conversations[cid] = {"id": cid, "listing_id": l["id"], "listing_title": l["title"], "seller_id": l["owner_id"],
                                  "buyer_id": u["id"], "created_at": now_iso(), "last_message_at": None,
                                  "seller_last_read_at": None, "buyer_last_read_at": None,
                                  "seller_hidden_at": None, "buyer_hidden_at": None}
            return self.send(200, cid)
        if name == "my_conversation_for_listing":
            for c in conversations.values():
                if c["listing_id"] == data["p_listing_id"] and c["buyer_id"] == u["id"]:
                    return self.send(200, c["id"])
            return self.send(200, None)
        if name == "send_message":
            c = conv_for(data["p_conversation_id"], u["id"])
            if not c:
                raise RpcError(404, "P0002", "not_found")
            other = c["buyer_id"] if c["seller_id"] == u["id"] else c["seller_id"]
            if blocked_between(u["id"], other):
                raise RpcError(403, "42501", "blocked")
            body = (data.get("p_body") or "").strip()
            photo = data.get("p_photo_id")
            if photo and file_owner.get(f"chat-photos/{c['id']}/{photo}.jpg") != u["id"]:
                raise RpcError(400, "22023", "photo_missing")
            if not (photo and len(body) <= 1000) and not 1 <= len(body) <= 1000:
                raise RpcError(400, "23514", 'violates check constraint "messages_content"')
            m = {"id": str(uuid.uuid4()), "conversation_id": c["id"], "sender_id": u["id"], "body": body,
                 "photo_id": photo, "created_at": now_iso()}
            messages.append(m)
            c.update(last_message_at=m["created_at"], seller_hidden_at=None, buyer_hidden_at=None)
            c["seller_last_read_at" if c["seller_id"] == u["id"] else "buyer_last_read_at"] = m["created_at"]
            return self.send(200, m)
        if name == "get_messages":
            c = conv_for(data["p_conversation_id"], u["id"])
            if not c:
                return self.send(200, [])
            after = data.get("p_after")
            rows = [m for m in messages if m["conversation_id"] == c["id"] and (not after or m["created_at"] > after)]
            return self.send(200, rows[-(data.get("p_limit") or 200):])
        if name == "mark_conversation_read":
            c = conv_for(data["p_conversation_id"], u["id"])
            if c:
                c["seller_last_read_at" if c["seller_id"] == u["id"] else "buyer_last_read_at"] = now_iso()
            return self.send(204)
        if name == "hide_conversation":
            c = conv_for(data["p_conversation_id"], u["id"])
            if c:
                c["seller_hidden_at" if c["seller_id"] == u["id"] else "buyer_hidden_at"] = now_iso()
            return self.send(204)
        if name == "unread_message_count":
            return self.send(200, sum(unread_for(c, u["id"]) for c in conversations.values()
                                      if u["id"] in (c["seller_id"], c["buyer_id"]) and not hidden_for(c, u["id"])))
        if name == "list_conversations":
            rows = []
            for c in conversations.values():
                if u["id"] not in (c["seller_id"], c["buyer_id"]) or not c["last_message_at"] or hidden_for(c, u["id"]):
                    continue
                other = profiles[c["buyer_id"] if c["seller_id"] == u["id"] else c["seller_id"]]
                l = listings.get(c["listing_id"] or "")
                last = [m for m in messages if m["conversation_id"] == c["id"]][-1]
                rows.append({"id": c["id"], "listing_id": c["listing_id"], "listing_title": c["listing_title"],
                             "listing_status": l["status"] if l else None, "listing_owner_id": l["owner_id"] if l else None,
                             "cover_photo_id": (listing_photos(l["id"]) or [None])[0] if l else None,
                             "other_id": other["id"], "other_nickname": other["nickname"],
                             "other_avatar_id": other["avatar_id"] if can_view(u["id"], other["id"]) else None,
                             "i_am_seller": c["seller_id"] == u["id"],
                             "last_message_at": c["last_message_at"], "last_body": last["body"], "last_has_photo": bool(last.get("photo_id")),
                             "last_from_me": last["sender_id"] == u["id"],
                             "unread": unread_for(c, u["id"]), "blocked": blocked_between(c["seller_id"], c["buyer_id"])})
            rows.sort(key=lambda r: r["last_message_at"], reverse=True)
            return self.send(200, rows)
        if name == "get_conversation":
            c = conv_for(data["p_conversation_id"], u["id"])
            if not c:
                return self.send(200, None)
            other = profiles[c["buyer_id"] if c["seller_id"] == u["id"] else c["seller_id"]]
            l = listings.get(c["listing_id"] or "")
            return self.send(200, {"id": c["id"], "listing_id": c["listing_id"] if l else None, "listing_title": c["listing_title"],
                                   "listing_status": l["status"] if l else None, "listing_owner_id": l["owner_id"] if l else None,
                                   "cover_photo_id": (listing_photos(l["id"]) or [None])[0] if l else None,
                                   "listing_price_cents": l["price_cents"] if l else None, "listing_offer": l["offer"] if l else None,
                                   "other_id": other["id"], "other_nickname": other["nickname"],
                                   "other_avatar_id": other["avatar_id"] if can_view(u["id"], other["id"]) else None,
                                   "i_am_seller": c["seller_id"] == u["id"],
                                   "i_blocked": (u["id"], other["id"]) in blocks, "blocked_me": (other["id"], u["id"]) in blocks})
        if name == "block_user":
            blocks.add((u["id"], data["p_user_id"]))
            follows.pop((u["id"], data["p_user_id"]), None)
            follows.pop((data["p_user_id"], u["id"]), None)
            return self.send(204)
        if name == "unblock_user":
            blocks.discard((u["id"], data["p_user_id"]))
            return self.send(204)
        if name == "report_conversation":
            c = conv_for(data["p_conversation_id"], u["id"])
            if not c:
                raise RpcError(404, "P0002", "not_found")
            if any(r["reporter_id"] == u["id"] and r["status"] == "open" and r.get("conversation_id") == c["id"] for r in reports.values()):
                raise RpcError(409, "23505", "already_reported")
            rid = str(uuid.uuid4())
            reports[rid] = {"id": rid, "reporter_id": u["id"], "listing_id": None, "profile_id": None, "conversation_id": c["id"],
                            "reason": data["p_reason"], "details": data.get("p_details"), "status": "open", "created_at": now_iso()}
            return self.send(204)
        if name == "moderation_conversation":
            if not is_team(u["id"]):
                raise RpcError(403, "42501", "forbidden")
            c = conversations.get(data["p_conversation_id"])
            if not c or not any(r.get("conversation_id") == c["id"] for r in reports.values()):
                raise RpcError(404, "P0002", "not_found")
            return self.send(200, {"id": c["id"], "listing_title": c["listing_title"], "seller": profiles[c["seller_id"]]["nickname"],
                                   "buyer": profiles[c["buyer_id"]]["nickname"],
                                   "messages": [{"from": profiles[m["sender_id"]]["nickname"], "body": m["body"], "photo_id": m.get("photo_id"), "created_at": m["created_at"]}
                                                for m in messages if m["conversation_id"] == c["id"]]})
        if name == "pending_follow_request_count":
            return self.send(200, sum(1 for (a, b), st in follows.items() if b == u["id"] and st == "pending"))
        if name == "my_follow_requests":
            rows = [{"id": a, "nickname": profiles[a]["nickname"], "avatar_id": profiles[a]["avatar_id"] if can_view(u["id"], a) else None,
                     "created_at": now_iso()} for (a, b), st in follows.items() if b == u["id"] and st == "pending"]
            return self.send(200, rows)
        if name == "follow_user":
            target = profiles.get(data["p_target"])
            if not target or not target["nickname"]:
                raise RpcError(404, "P0002", "not_found")
            if target["id"] == u["id"]:
                raise RpcError(400, "22023", "invalid_action")
            if blocked_between(u["id"], target["id"]):
                raise RpcError(403, "42501", "blocked")
            key = (u["id"], target["id"])
            if key not in follows:
                follows[key] = "pending" if target["follow_approval"] else "accepted"
                if follows[key] == "pending":
                    # Wie der Trigger in der Datenbank: Folgeanfrage erscheint unter Aktivität
                    notes.append({"id": str(uuid.uuid4()), "kind": "follow_request", "user_id": target["id"], "actor_id": u["id"],
                                  "listing_id": None, "search_id": None, "created_at": now_iso(), "read": False})
            return self.send(200, follows[key])
        if name == "unfollow_user":
            follows.pop((u["id"], data["p_target"]), None)
            return self.send(204)
        if name == "respond_follow_request":
            key = (data["p_follower"], u["id"])
            if follows.get(key) != "pending":
                raise RpcError(404, "P0002", "not_found")
            if data["p_accept"]:
                follows[key] = "accepted"
            else:
                follows.pop(key)
            return self.send(204)
        if name == "remove_follower":
            follows.pop((data["p_follower"], u["id"]), None)
            return self.send(204)
        if name == "update_privacy":
            me.update(profile_visibility=data["p_visibility"], follow_approval=bool(data["p_follow_approval"]))
            if not data["p_follow_approval"]:
                for k, st in list(follows.items()):
                    if k[1] == u["id"] and st == "pending":
                        follows[k] = "accepted"
            return self.send(204)
        if name == "set_avatar":
            old = me["avatar_id"]
            me["avatar_id"] = data.get("p_avatar_id")
            return self.send(200, old)
        if name == "create_binder_post":
            b = custom_binders.get(data["p_binder"])
            if not b or b["owner_id"] != u["id"]:
                raise RpcError(404,"P0002","not_found")
            if b["visibility"] == "private":
                raise RpcError(400,"22023","binder_private")
            audience = "followers" if b["visibility"] == "followers" or me["profile_visibility"] == "followers" else data.get("p_audience","public")
            pid = str(uuid.uuid4())
            posts[pid] = {"id":pid,"author_id":u["id"],"caption":data["p_caption"],"created_at":now_iso(),"highlighted_at":None,"hidden":False,"audience":audience,"binder_id":b["id"]}
            return self.send(200,pid)
        if name == "create_post":
            if not me["nickname"]:
                raise RpcError(403, "42501", "onboarding_required")
            ph = data.get("p_photos") or []
            if not ph:
                raise RpcError(400, "22023", "photo_required")
            for f in ph:
                if f"post-photos/{u['id']}/{f}.jpg" not in files or f in post_photos:
                    raise RpcError(400, "22023", "photo_missing")
            pid = str(uuid.uuid4())
            if (data.get("p_audience") or "public") not in ("public", "followers"):
                raise RpcError(400, "22023", "invalid_audience")
            posts[pid] = {"id": pid, "author_id": u["id"], "caption": (data.get("p_caption") or "").strip(), "created_at": now_iso(),
                          "highlighted_at": None, "hidden": False, "audience": data.get("p_audience") or "public"}
            for i, f in enumerate(ph):
                post_photos[f] = {"post_id": pid, "position": i}
            return self.send(200, pid)
        if name == "delete_post":
            po = posts.get(data["p_id"])
            if not po or po["author_id"] != u["id"]:
                raise RpcError(404, "P0002", "not_found")
            ids = photos_of(po["id"])
            for f in ids:
                post_photos.pop(f)
            posts.pop(po["id"])
            return self.send(200, ids)
        if name == "toggle_like":
            po = posts.get(data["p_post"])
            if not can_view_post(u["id"], po) or po["hidden"]:
                raise RpcError(404, "P0002", "not_found")
            key = (po["id"], u["id"])
            if key in post_likes:
                post_likes.discard(key)
            else:
                post_likes.add(key)
            return self.send(200, {"liked": key in post_likes, "like_count": sum(1 for (p_, _) in post_likes if p_ == po["id"])})
        if name == "add_comment":
            po = posts.get(data["p_post"])
            if not po or po["hidden"] or not can_view_post(u["id"], po):
                raise RpcError(404, "P0002", "not_found")
            body = (data.get("p_body") or "").strip()
            if not 1 <= len(body) <= 500:
                raise RpcError(400, "22023", "comment_invalid")
            cid = str(uuid.uuid4())
            comments[cid] = {"id": cid, "post_id": po["id"], "author_id": u["id"], "body": body, "created_at": now_iso()}
            return self.send(200, cid)
        if name == "delete_comment":
            c = comments.get(data["p_id"])
            if not c or not (u["id"] in (c["author_id"], posts[c["post_id"]]["author_id"]) or is_team(u["id"])):
                raise RpcError(404, "P0002", "not_found")
            comments.pop(c["id"])
            return self.send(204)
        if name in ("report_post", "report_comment"):
            key = "post_id" if name == "report_post" else "comment_id"
            target = data.get("p_post") or data.get("p_comment")
            if any(r["reporter_id"] == u["id"] and r["status"] == "open" and r.get(key) == target for r in reports.values()):
                raise RpcError(409, "23505", "already_reported")
            rid = str(uuid.uuid4())
            reports[rid] = {"id": rid, "reporter_id": u["id"], "listing_id": None, "profile_id": None, "conversation_id": None,
                            "post_id": None, "comment_id": None, key: target, "reason": data["p_reason"],
                            "details": data.get("p_details"), "status": "open", "created_at": now_iso()}
            return self.send(204)
        if name == "set_post_highlight":
            if not is_team(u["id"]):
                raise RpcError(403, "42501", "forbidden")
            posts[data["p_id"]]["highlighted_at"] = now_iso() if data["p_on"] else None
            return self.send(204)
        if name == "moderate_post":
            if not is_team(u["id"]):
                raise RpcError(403, "42501", "forbidden")
            po = posts[data["p_id"]]
            po["hidden"] = bool(data["p_hide"])
            if po["hidden"]:
                po["highlighted_at"] = None
                for r in reports.values():
                    if r.get("post_id") == po["id"] and r["status"] == "open":
                        r["status"] = "resolved"
            return self.send(204)
        if name == "moderate_comment":
            if not is_team(u["id"]):
                raise RpcError(403, "42501", "forbidden")
            c = comments.pop(data["p_id"], None)
            if not c:
                raise RpcError(404, "P0002", "not_found")
            for r in reports.values():
                if r.get("comment_id") == c["id"] and r["status"] == "open":
                    r.update(status="resolved", comment_id=None, post_id=c["post_id"])
            return self.send(204)
        if name == "instagram_sync_status":
            if not is_team(u["id"]):
                raise RpcError(403, "42501", "forbidden")
            return self.send(200, {k: ig_state[k] for k in ("synced_at", "error", "imported_count", "token_refreshed_at")})
        if name == "set_listing_events":
            l = listings.get(data["p_listing"])
            if not l or l["owner_id"] != u["id"]:
                return self.send(400, {"code": "P0002", "message": "not_found"})
            now = time.time()
            for key in [k for k in listing_events if k[0] == l["id"] and parse_iso(events[k[1]]["ends_at"]) >= now]:
                listing_events.discard(key)
            for eid in data["p_events"] or []:
                if eid in events and events[eid]["published"] and parse_iso(events[eid]["ends_at"]) >= now:
                    listing_events.add((l["id"], eid))
            return self.send(204)
        if name == "team_checkin_code":
            if not is_team(u["id"]):
                return self.send(403, {"code": "42501", "message": "forbidden"})
            if data["p_event"] not in checkin_codes or data.get("p_renew"):
                checkin_codes[data["p_event"]] = uuid.uuid4().hex + uuid.uuid4().hex[:8]
            return self.send(200, checkin_codes[data["p_event"]])
        if name == "team_event_overview":
            if not is_team(u["id"]):
                return self.send(403, {"code": "42501", "message": "forbidden"})
            rows = sorted(events.values(), key=lambda e: e["starts_at"])
            return self.send(200, [{k: e[k] for k in ("id", "name", "starts_at", "ends_at", "city", "published")} | {
                "has_code": e["id"] in checkin_codes, "checkin_count": sum(1 for (ev, _) in checkins if ev == e["id"])} for e in rows])
        if name == "check_in":
            if not me["nickname"]:
                return self.send(403, {"code": "42501", "message": "onboarding_required"})
            code = data["p_code"].strip().lower()
            eid = next((k for k, v in checkin_codes.items() if v == code), None)
            if not eid:
                return self.send(404, {"code": "P0002", "message": "checkin_invalid"})
            e = events[eid]
            now = time.time()
            if now < parse_iso(e["starts_at"]) - 7200:
                return self.send(400, {"code": "22023", "message": "checkin_not_open"})
            if now > parse_iso(e["ends_at"]) + 7200:
                return self.send(400, {"code": "22023", "message": "checkin_closed"})
            new = (eid, u["id"]) not in checkins
            checkins.setdefault((eid, u["id"]), now_iso())
            return self.send(200, {"event_id": eid, "name": e["name"], "starts_at": e["starts_at"], "new": new, "visits": visits(u["id"])})
        if name == "delete_own_account":
            for lid in [l["id"] for l in listings.values() if l["owner_id"] == u["id"]]:
                for pid in listing_photos(lid):
                    photos.pop(pid)
                listings.pop(lid)
            users.pop(u["email"], None)
            profiles.pop(u["id"], None)
            for key in [k for k in checkins if k[1] == u["id"]]:
                checkins.pop(key)
            return self.send(204)
        return self.send(404, {"message": "unknown rpc"})


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 54321
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
