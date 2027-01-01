"""Local fixture for the browser-only guest workflow. Actual rights and ledger are tested in Postgres."""
import sys
import uuid
from datetime import datetime, timedelta, timezone
from http.server import ThreadingHTTPServer
from kasse_mock import KasseHandler
from mock_supabase import SERVICE_KEY, is_team, events

class HallGuestHandler(KasseHandler):
    guest_grants = {}
    def rpc_inner(self, name, data):
        if name=="get_event" and data.get("p_id")=="c770cd6b-d38a-4269-ab29-d157e2c71f03" and data["p_id"] not in events:
            original=next((e for e in events.values() if e["name"]=="Messe Kornwestheim"),None)
            if original: events[data["p_id"]]=dict(original,id=data["p_id"])
        if not name.startswith("entry_hall_guest_"):
            return super().rpc_inner(name,data)
        grants=self.guest_grants
        ev=data["p_event"]
        now=datetime.now(timezone.utc)
        if name in ("entry_hall_guest_invite","entry_hall_guest_list","entry_hall_guest_revoke"):
            user=self.me()
            if not user or not is_team(user["id"]):
                return self.send(403,{"code":"42501"})
            rehearsal=data["p_rehearsal"]
            if name=="entry_hall_guest_invite":
                gid=str(uuid.uuid4())
                grant=dict(id=gid,event=ev,rehearsal=rehearsal,invite=data["p_hash"],session=None,place=None,counts={},ops=set(),revoked=False,until=(now+timedelta(minutes=5)).isoformat(),expires=(now+timedelta(hours=2)).isoformat())
                grants[gid]=grant
                return self.send(200,dict(id=gid,until=grant["until"],expires=grant["expires"]))
            if name=="entry_hall_guest_revoke":
                grant=grants.get(data["p_id"])
                if not grant or grant["event"]!=ev or grant["rehearsal"]!=rehearsal:return self.send(200,{"error":"forbidden"})
                grant["revoked"]=True
                return self.send(200,{"ok":True})
            return self.send(200,[dict(id=g["id"],place=g["place"],redeemed=g["session"] is not None,until=g["until"],expires=g["expires"],active=g["session"] is not None,canRevoke=True) for g in grants.values() if g["event"]==ev and g["rehearsal"]==rehearsal and not g["revoked"]])
        if self.headers.get("Authorization")!=f"Bearer {SERVICE_KEY}":
            return self.send(403,{"code":"42501"})
        if name=="entry_hall_guest_redeem":
            g=next((g for g in grants.values() if g["event"]==ev and not g["revoked"] and g["invite"]==data["p_invite"] and g["session"] is None),None)
            if not g:return self.send(200,{"error":"expired"})
            g["session"]=data["p_session"]
        else:
            g=next((g for g in grants.values() if g["event"]==ev and not g["revoked"] and g["session"]==data["p_session"]),None)
            if not g:return self.send(200,{"error":"expired"})
            action="batch" if name=="entry_hall_guest_tick_many" else data["p_action"]
            if action=="leave":
                g["revoked"]=True
                return self.send(200,{"closed":True})
            if action=="choose":g["place"]=data["p_place"]
            if action=="batch":
                if g["id"]!=data["p_guest"]:return self.send(200,{"error":"expired"})
                if not g["place"] or g["place"]!=data["p_place"]:return self.send(200,{"error":"invalid"})
                for op in data["p_ops"]:
                    if op["op"] not in g["ops"]:
                        g["ops"].add(op["op"])
                        g["counts"][g["place"]]=g["counts"].get(g["place"],0)+op["delta"]
            if action=="tick":
                if not g["place"] or g["place"]!=data["p_place"]:return self.send(200,{"error":"invalid"})
                op=data["p_op"]
                if op not in g["ops"]:
                    g["ops"].add(op)
                    g["counts"][g["place"]]=g["counts"].get(g["place"],0)+data["p_delta"]
        return self.send(200,dict(id=g["id"],rehearsal=g["rehearsal"],place=g["place"],count=g["counts"].get(g["place"],0),expires=g["expires"]))

if __name__=="__main__":
    ThreadingHTTPServer(("127.0.0.1",int(sys.argv[1])),HallGuestHandler).serve_forever()
