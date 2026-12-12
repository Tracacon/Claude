"""HTTP-Check mit mock_supabase + Odoo-Umgebung aus README.md und TRACACON_EVENT_INDEX=1."""
import json
import re
import sys
import urllib.request
from html.parser import HTMLParser
from xml.etree import ElementTree

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3005"
HOST = "app.tracacon.de"
PREVIEW = "tracacon-app.sm-f98.workers.dev"


def get(path, host):
    req = urllib.request.Request(BASE + path, headers={"Host": host})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode()


class Metadata(HTMLParser):
    def __init__(self, content):
        super().__init__()
        self.values = {}
        self.feed(content)

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "meta" and values.get("name"):
            self.values[values["name"]] = values.get("content")
        if tag == "link" and values.get("rel") == "canonical":
            self.values["canonical"] = values.get("href")


listing = get("/de/termine", HOST)
path = re.search(r'href="(/de/termine/[0-9a-f-]{36})"', listing).group(1)
page = get(path, HOST)
meta = Metadata(page).values
assert meta["canonical"] == f"https://{HOST}{path}", meta
assert meta["robots"] == "index, follow", meta
assert meta["description"] and "Community-App" not in meta["description"]
schemas = [json.loads(s) for s in re.findall(r'<script type="application/ld\+json">(.*?)</script>', page)]
assert any(s.get("@type") == "Event" and s["url"] == meta["canonical"] for s in schemas), schemas

for route, domain in [(path, PREVIEW), (path.replace("/de/", "/en/", 1), HOST), ("/de/anmelden", HOST)]:
    hidden = Metadata(get(route, domain)).values
    assert "noindex" in hidden["robots"] and "canonical" not in hidden, (route, domain, hidden)

def urls(xml):
    return [e.text for e in ElementTree.fromstring(xml).iter() if e.tag.endswith("}loc")]

index_urls = urls(get("/sitemap.xml", HOST))
assert meta["canonical"] in index_urls
assert all(u.startswith(f"https://{HOST}/de/termine/") for u in index_urls)
assert urls(get("/sitemap.xml", PREVIEW)) == []
print("OK: kanonischer öffentlicher Eventlink + JSON-LD + Sitemap; Vorschau, EN und Login bleiben noindex")
