"""Kleiner Ersatz für die Kartendatenbank (TCGdex) im Kartenscanner-Test. Aufruf: python3 tests/e2e/tcgdex_mock.py 54400"""
import json, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
DATA = {
 "/de/sets/me06": {"id":"me06","name":"Delta-Herrschaft","cardCount":{"official":103},"cards":[{"id":"me06-060","localId":"060","name":"Zobiris"}]},
 "/en/sets/me06": {"id":"me06","name":"Delta Dominion","cardCount":{"official":103},"cards":[{"id":"me06-060","localId":"060","name":"Sableye"}]},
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
