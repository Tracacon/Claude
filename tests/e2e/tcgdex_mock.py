"""Kleiner Ersatz für die Kartendatenbank (TCGdex) im Kartenscanner-Test. Aufruf: python3 tests/e2e/tcgdex_mock.py 54400"""
import json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
DATA = {
 "/de/sets/me06": {"id":"me06","name":"Delta-Herrschaft","cardCount":{"official":103},"cards":[{"id":"me06-060","localId":"060","name":"Zobiris"}]},
 "/en/sets/me06": {"id":"me06","name":"Delta Dominion","cardCount":{"official":103},"cards":[{"id":"me06-060","localId":"060","name":"Sableye"}]},
 "/de/sets": [{"id":"me06","name":"Delta-Herrschaft","cardCount":{"official":103}}],
 "/en/sets": [{"id":"me06","name":"Delta Dominion","cardCount":{"official":103}}],
 "/de/cards": [{"id":"me06-060","localId":"060","name":"Zobiris"}],
 "/en/cards": [{"id":"me06-060","localId":"060","name":"Sableye"}],
 "/de/cards/me06-060": {"id":"me06-060","localId":"060","name":"Zobiris","rarity":"Häufig","set":{"id":"me06","name":"Delta-Herrschaft","cardCount":{"official":103}}},
 "/en/cards/me06-060": {"id":"me06-060","localId":"060","name":"Sableye","set":{"id":"me06","name":"Delta Dominion","cardCount":{"official":103}},"pricing":{"cardmarket":{
   "updated":"2026-12-05T15:42:07.464Z","unit":"EUR","idProduct":901234,"low":0.02,"trend":0.18,"avg1":0.15,"avg7":0.19,"avg30":0.2,
   "low-holo":0.1,"trend-holo":0.45,"avg1-holo":0.4,"avg7-holo":0.44,"avg30-holo":0.5}}},
}
class H(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0].removeprefix("/v2")
        body = DATA.get(path, [] if path.count("/") <= 2 else None)
        self.send_response(200 if body is not None else 404)
        self.send_header("Content-Type","application/json"); self.end_headers()
        self.wfile.write(json.dumps(body).encode())
    def log_message(self,*a): pass
ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
