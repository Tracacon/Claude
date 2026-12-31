"""Kleiner Ersatz für die PSA-Abfrage, CompSniper (/v1/...) und den Tageskurs (/kurs) im Slab-Test (slab_flow.py). Aufruf: python3 tests/e2e/psa_mock.py 54500"""
import json, sys, time
from urllib.parse import parse_qs, urlparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
CARDS = {"81234569": {"CertNumber": "81234569", "Year": "2026", "Brand": "POKEMON DELTA DOMINION EN", "CardNumber": "060", "Subject": "SABLEYE",
                      "GradeDescription": "GEM MT 10", "CardGrade": "10", "TotalPopulation": 1234, "PopulationHigher": 0}}
def psa(cert, number, grade="10"):
    sales = [("2026-12-28T18:04:11Z", 150), ("2026-12-20T02:10:00Z", 139.5), ("2026-12-11T20:00:00Z", 162), ("2026-11-30T20:00:00Z", 128), ("2026-11-12T20:00:00Z", 120)]
    return {"cert": cert, "grade": grade, "gradeLabel": "GEM MT 10", "card": {"year": "2026", "brand": "POKEMON DELTA DOMINION EN", "subject": "SABLEYE", "cardNumber": number},
            "population": {"atGrade": 1234, "higher": 0}, "items": [{"saleDate": d, "salePrice": p, "marketplace": "eBay", "grade": grade, "url": f"https://www.ebay.com/itm/{i}"} for i, (d, p) in enumerate(sales)]
            + [{"saleDate": "2026-12-30T10:00:00Z", "salePrice": 9999, "marketplace": "eBay", "possibleMismatch": True}]}
SOLD = {"81234567": psa("81234567", "060"), "81234568": psa("81234568", "199"), "81234569": psa("81234569", "060"),
        "4089466001": {"cert": "4089466001", "grader": "cgc", "card": {"label": "2023 Pokemon 151 Charizard ex #199 CGC 9.5", "number": "199", "grade": "9.5"}, "stats": {"population": 321}, "salesStatus": "ok", "sales": []}}
class H(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/kurs": return self.answer(200, "<Cube currency='USD' rate='1.2'/>".encode())
        time.sleep(1.5)
        if url.path.startswith("/v1/"):
            if self.headers.get("Authorization") != "Bearer cs-test": return self.answer(401, b"{}")
            cert = parse_qs(url.query).get("cert", [""])[0]
            return self.answer(200 if cert in SOLD else 404, json.dumps(SOLD.get(cert, {"code": "not_found"})).encode())
        ok = self.headers.get("Authorization") == "bearer psa-test"
        card = CARDS.get(self.path.rsplit("/", 1)[-1])
        self.answer(200 if ok else 500, json.dumps({"PSACert": card} if card else {"IsValidRequest": True, "ServerMessage": "No data found"}).encode())
    def answer(self, status, body):
        self.send_response(status); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
