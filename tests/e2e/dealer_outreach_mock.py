"""Isolierte Beispieldaten für die Händler-Sammel-Einladung."""
import sys
import time
from http.server import ThreadingHTTPServer

from mock_supabase import Handler, events, is_team

EVENT = "00000000-0000-4000-8000-00000000d009"
OTHER = "00000000-0000-4000-8000-00000000d010"
starts = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + 86400))
ends = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() + 90000))
for eid, name, odoo in [(EVENT, "New Year Cardshow – Probe", 9), (OTHER, "Zweiter Prüftermin", 10)]:
    events[eid] = dict(id=eid, odoo_id=odoo, name=name, subtitle=None, starts_at=starts, ends_at=ends,
                       timezone="Europe/Berlin", venue="DAS K", city="Kornwestheim", ticket_url=None,
                       address=None, details=None, published=True, website_url=f"https://www.tracacon.de/event/messe-{odoo}")


class DealerOutreachHandler(Handler):
    def rpc_inner(self, name, data):
        if name in ("team_dealer_accounts", "team_dealer_requests"):
            u = self.me()
            if not u or not is_team(u["id"]):
                return self.send(403, {"code": "42501", "message": "forbidden"})
            if name == "team_dealer_requests":
                return self.send(200, [])
            if data.get("p_event") != EVENT:
                return self.send(503, {"message": "fixture missing"})
            return self.send(200, {"bookings": [
                {"name": "Probe ohne Treffer", "nickname": None, "odoo_partner_id": 260},
                {"name": "Probe ohne Nickname", "nickname": None, "user_id": u["id"], "status": "approved"},
            ], "invites": [], "approvals": []})
        if name == "my_dealer_requests":
            return self.send(200, [])
        return super().rpc_inner(name, data)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), DealerOutreachHandler).serve_forever()
