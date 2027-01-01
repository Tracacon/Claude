"""Isolated UI fixture for staff release and K→E guest recovery. Real rules: tests/db/staff-waitlist.test.ts."""
import os
os.environ["MOCK_DESK_WAIT"]="1"
from desk_wait_mock import DeskWaitHandler, ThreadingHTTPServer, now_iso, is_team
import sys
class StaffHandler(DeskWaitHandler):
    release={}
    display={}
    def rpc_inner(self,name,data):
        x=type(self); who=self.me(); user=who["id"] if who else None
        probe=data.get("p_rehearsal",False); lane=data.get("p_lane","desk"); key=(probe,lane)
        if name=="entry_wait_enabled":return self.send(200,True)
        if name=="entry_staff_status":
            if not user or not is_team(user):return self.send(403,{"code":"42501","message":"forbidden"})
            allowed=x.release.get((probe,"desk"),False) and not x.counter_open
            return self.send(200,dict(deskMode="waitlist" if allowed else "cash" if x.counter_open else "closed",
              entryMode="paused" if not x.door_open else "open",occupancy="full",canIssueDesk=allowed,entryDigital=True,inside=800,capacity=800))
        if name=="monitor_remote_set":
            if data["p_action"]=="notice":
                x.release[key]=bool(data["p_value"])
                if not x.release[key]:x.display.pop(key,None)
            return self.send(200,True)
        if name=="monitor_remote_get":
            return self.send(200,dict(handoff=x.display.get(key),notice=x.release.get(key,False),sound=None,volume=None,connected=False,full=False,offline=False))
        if name=="desk_staff_issue":
            if not x.release.get((probe,"desk"),False) or x.counter_open:return self.send(200,{"error":"not_released"})
            code=data["p_handoff"]; k=(probe,code)
            if k not in x.handoffs:
                x.issued+=1
                x.handoffs[k]=dict(number=x.issued,persons=data["p_count"],status="waiting",notify=False,owner=None,private=None)
            n=x.handoffs[k]["number"];x.display[(probe,"desk")]=dict(number=n,to=n,code=code)
            return self.send(200,dict(ok=True,number=n))
        if name=="pos_desk_action" and data["p_action"] in ("open","close","next","miss"):
            x.release[(probe,"desk")]=False;x.display.pop((probe,"desk"),None)
        if name=="entry_wait_cash_paid":
            n=data["p_number"]
            if not x.counter_open or x.current!=n:return self.send(200,dict(error="stale"))
            for v in x.wait_tickets.values():
                if v["number"]==n:v["status"]="finished";v["persons"]=data["p_persons"]
            x.current=None
            return self.send(200,dict(ok=True,next=None,entryFrom=10,entryTo=10+data["p_persons"]-1))
        if name=="entry_wait_status":
            claim=x.wait_tickets.get((probe,data.get("p_code")))
            if data.get("p_source")!="desk" or not claim or claim["status"]!="finished":return self.send(200,{"error":"invalid"})
            return self.send(200,dict(status="paused",persons=claim["persons"],paid=True,**{"from":10,"to":10+claim["persons"]-1},ready=0,admitted=0,deskNumber=claim["number"],source="cash",checked=False,scanCode="ABCDEF0123456789ABCDEF0123456789",notify=False,at=now_iso()))
        return super().rpc_inner(name,data)
if __name__=="__main__":ThreadingHTTPServer(("127.0.0.1",int(sys.argv[1])),StaffHandler).serve_forever()
