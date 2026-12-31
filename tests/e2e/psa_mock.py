"""Kleiner Ersatz für die PSA-Abfrage im Slab-Test (slab_flow.py). Aufruf: python3 tests/e2e/psa_mock.py 54500"""
import json, sys, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
CARDS = {"81234569": {"CertNumber": "81234569", "Year": "2026", "Brand": "POKEMON DELTA DOMINION EN", "CardNumber": "060", "Subject": "SABLEYE",
                      "GradeDescription": "GEM MT 10", "CardGrade": "10", "TotalPopulation": 1234, "PopulationHigher": 0}}
class H(BaseHTTPRequestHandler):
    def do_GET(self):
        time.sleep(1.5)
        ok = self.headers.get("Authorization") == "bearer psa-test"
        card = CARDS.get(self.path.rsplit("/", 1)[-1])
        self.send_response(200 if ok else 500)
        self.send_header("Content-Type", "application/json"); self.end_headers()
        self.wfile.write(json.dumps({"PSACert": card} if card else {"IsValidRequest": True, "ServerMessage": "No data found"}).encode())
    def log_message(self, *a): pass
ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
