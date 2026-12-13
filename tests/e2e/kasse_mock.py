"""Browser fixture; PostgreSQL tests cover the actual business rules."""
import sys
import threading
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
    called=0
    receipt=0

    def rpc_inner(self,name,data):
        if name not in ("pos_state","pos_desk_action","pos_sell","entry_command_v3","entry_status_v3"):
            return super().rpc_inner(name,data)
        user=self.me()
        if not user or not is_team(user["id"]):
            return self.send(403,{"code":"42501","message":"forbidden"})
        x=type(self)
        with x.mutex:
            if name=="entry_status_v3":
                if not x.door_open and not data["p_desk"]: return self.send(200,None)
                return self.send(200,dict(serverNow=now_iso(),stopUntil=None,closed=False,revision=1 if x.door_open else 0,
                                         initialSeconds=0,adjustmentMinutes=0,hasQueue=False,calledThrough=0,lastCallFrom=0))
            if name=="entry_command_v3":
                x.door_open=data["p_action"]=="open"
                return self.send(200,{"state":dict(serverNow=now_iso(),stopUntil=None,closed=False,revision=1,initialSeconds=0,adjustmentMinutes=0,hasQueue=False,calledThrough=0,lastCallFrom=0)})
            if name=="pos_state":
                return self.send(200,dict(serverNow=now_iso(),berlinTime="12:00",rehearsal=True,isAdmin=True,
                    pricesConfirmed=True,open=x.counter_open,deskOpen=x.counter_open,entryOpen=x.door_open,controlEnabled=False,
                    issued=x.issued,called=x.called,paid=len(x.groups),admitted=sum(g["admitted"] for g in x.groups.values()),
                    admittedPersons=sum(g["persons"] for g in x.groups.values() if g["admitted"]),next=x.current,
                    paidCallLimit=20,
                    paidWaiting=[dict(number=n,persons=g["persons"],called=g["called"],deferred=g.get("deferred",False)) for n,g in x.groups.items() if not g["admitted"]],
                    tier={"key":"regular","label":"Regulär","from":"11:00"},nextTier=None,recent=[],
                    items=[dict(key="adult",label="Erwachsene",age="ab 18",cents=1490),dict(key="kid",label="Kinder",age="bis 11",cents=100)]))
            if name=="pos_sell":
                n=data["p_number"]
                assert x.counter_open and x.current==n
                x.receipt+=1
                persons=sum(i["qty"] for i in data["p_lines"])
                total=sum(i["qty"]*i["cents"] for i in data["p_lines"])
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
