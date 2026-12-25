"""Browser fixture; PostgreSQL tests cover the actual business rules."""
import sys
import threading
from datetime import datetime, timezone, timedelta
from http.server import ThreadingHTTPServer
from entry_desk_mock import EntryHandler
from mock_supabase import is_team, now_iso


class KasseHandler(EntryHandler):
    mutex=threading.Lock()
    issued=0
    current=None
    counter_open=False
    door_open=False
    groups={}
    tickets={}
    called=0
    receipt=0
    block=0
    stop_until=None
    revision=0

    def rpc_inner(self,name,data):
        if name not in ("pos_state","pos_desk_action","pos_sell","entry_command_v3","entry_status_v3","pos_entry_blocks","pos_entry_block_action","pos_direct_ticket","pos_reset_rehearsal"):
            return super().rpc_inner(name,data)
        user=self.me()
        if not user or not is_team(user["id"]):
            return self.send(403,{"code":"42501","message":"forbidden"})
        x=type(self)
        with x.mutex:
            def door_state():
                return dict(serverNow=now_iso(),capacityHold=getattr(x,"hold",False),stopUntil=x.stop_until,closed=False,revision=x.revision,
                    initialSeconds=600 if x.stop_until else 0,adjustmentMinutes=0,hasQueue=False,calledThrough=0,lastCallFrom=0,
                    paidCalling=[n for n,g in x.groups.items() if g["called"] and not g["admitted"]])
            if name=="entry_status_v3":
                if x.revision==0 and not data["p_desk"]: return self.send(200,None)
                if data["p_desk"]:
                    # Wie entry_status_v3: die Kasse ruft einzeln, geschlossen steht keine Nummer da
                    return self.send(200,dict(door_state(),paidCalling=[],stopUntil=None,initialSeconds=0,capacityHold=False,closed=not x.counter_open,
                        hasQueue=x.issued>0,calledThrough=x.called,lastCallFrom=x.called,cashManaged=True,cashCurrent=x.current if x.counter_open else None))
                return self.send(200,door_state())
            if name=="entry_command_v3":
                x.hold=data["p_action"]=="hold"
                x.door_open=data["p_action"] in ("open","release")
                x.stop_until=None if x.door_open else (datetime.now(timezone.utc)+timedelta(minutes=10)).isoformat()
                x.revision+=1
                return self.send(200,{"state":door_state()})
            if name=="pos_entry_blocks":
                return self.send(200,dict(serverNow=now_iso(),current=x.block or None,nextAfter=None,
                    waiting=sum(not g.get("block") for g in x.groups.values()),
                    open=[dict(number=n,persons=g["persons"],block=g["block"],called=g["called"]) for n,g in x.groups.items() if g.get("block") and not g["admitted"]]))
            if name=="pos_entry_block_action":
                if not x.door_open: return self.send(200,{"error":"entry_closed"})
                a,n=data["p_action"],data["p_value"]
                if a=="call":
                    x.block+=1
                    candidates=[g for g in x.groups.values() if not g.get("block")]
                    for g in candidates[:n]: g.update(block=x.block,called=True)
                elif a=="admit": x.groups[n].update(admitted=True)
                return self.send(200,{"ok":True,"number":n})
            if name=="pos_reset_rehearsal":
                x.issued=x.called=x.receipt=x.block=x.revision=0
                x.current=x.stop_until=None
                x.counter_open=x.door_open=x.hold=False
                x.groups={}; x.tickets={}
                return self.send(200,{"ok":True})
            if name=="pos_direct_ticket":
                code=data["p_code"]
                if code not in x.tickets: return self.send(200,{"error":"ticket_invalid"})
                t=x.tickets[code]
                if data["p_admit"]:
                    if not x.door_open: return self.send(200,{"error":"entry_closed"})
                    if t["admitted"]: return self.send(200,{"error":"ticket_used"})
                    t["admitted"]=True
                return self.send(200,t)
            if name=="pos_state":
                return self.send(200,dict(serverNow=now_iso(),berlinTime="12:00",rehearsal=True,isAdmin=True,
                    pricesConfirmed=True,open=x.counter_open,deskOpen=x.counter_open,entryOpen=x.door_open,controlEnabled=False,
                    issued=x.issued,called=x.called,paid=len(x.groups)+len(x.tickets),admitted=sum(g["admitted"] for g in x.groups.values()),
                    admittedPersons=sum(g["persons"] for g in [*x.groups.values(),*x.tickets.values()] if g["admitted"]),next=x.current,
                    directReady=True,cashWaiting=max(0,x.issued-len(x.groups)),
                    paidCallLimit=20,
                    paidWaiting=[dict(number=n,persons=g["persons"],called=g["called"],deferred=g.get("deferred",False)) for n,g in x.groups.items() if not g["admitted"]],
                    tier={"key":"regular","label":"Regulär","from":"11:00"},nextTier=None,recent=[],
                    items=[dict(key="adult",label="Erwachsene",age="ab 18",cents=1490),dict(key="youth",label="Jugendliche",age="12–17",cents=490),dict(key="kid",label="Kinder",age="bis 11",cents=100)]))
            if name=="pos_sell":
                n=data["p_number"]
                assert x.counter_open and (n==0 or x.current==n)
                x.receipt+=1
                persons=sum(i["qty"] for i in data["p_lines"])
                total=sum(i["qty"]*i["cents"] for i in data["p_lines"])
                if n==0:
                    code=f"TK-130126-1542-{persons:02d}-{x.receipt:012X}"
                    x.tickets[code]=dict(ticketCode=code,persons=persons,admitted=False)
                    return self.send(200,{"sale":dict(number=0,receipt=x.receipt,persons=persons,totalCents=total,ticketCode=code),"next":x.current})
                x.groups[n]=dict(persons=persons,called=False,admitted=False)
                x.current=n+1 if n<x.issued else None
                if x.current is not None: x.called=x.current
                return self.send(200,{"sale":dict(number=n,receipt=x.receipt,persons=persons,totalCents=total),"next":x.current})
            a,n=data["p_action"],data["p_number"]
            if a=="open": x.counter_open=True
            elif a=="close": x.counter_open=False
            elif a=="issue": x.issued+=1; n=x.issued
            elif a=="next": x.current=x.called+1; x.called=x.current; n=x.current
            elif a=="paid_call": x.groups[n]["called"]=True
            elif a=="paid_defer": x.groups[n].update(called=False,deferred=True)
            elif a=="paid_recall": x.groups[n].update(called=True,deferred=False)
            elif a=="paid_admit": x.groups[n]["admitted"]=True
            return self.send(200,{"ok":True,"number":n})


if __name__=="__main__":
    ThreadingHTTPServer(("127.0.0.1",int(sys.argv[1])),KasseHandler).serve_forever()
