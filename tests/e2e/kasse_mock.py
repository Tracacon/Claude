"""Browser fixture; PostgreSQL tests cover the actual business rules."""
import sys
import threading
from datetime import datetime, timezone, timedelta
from http.server import ThreadingHTTPServer
from entry_desk_mock import EntryHandler
import uuid
from mock_supabase import events, is_team, kasse_access, notes, now_iso, profiles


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
    log=[]

    def sold_persons(self,key):
        return len(type(self).tickets)  # ein Ticket pro verkaufter Person
    entry_issued=0
    issued_for={}

    def access_rpc(self,name,data):
        """Zugang zur Tageskasse wie 20261226090000_kasse_zugang.sql"""
        user=self.me()
        if not user or not is_team(user["id"]):
            return self.send(403,{"code":"42501","message":"forbidden"})
        uid=user["id"]; admin=profiles[uid]["role"]=="admin"
        def status(ev):
            if admin: return {"state":"admin"}
            mine=[k for k in kasse_access.values() if k["user_id"]==uid and k["event_id"]==ev]
            if any(k["status"]=="unlocked" for k in mine): return {"state":"unlocked"}
            last=mine[-1]["status"] if mine else None
            return {"state":last} if last in ("pending","denied") else {"state":"none"}
        if name=="kasse_access_status": return self.send(200,status(data["p_event"]))
        if name=="kasse_access_request":
            ev=data["p_event"]
            if status(ev)["state"] in ("none","denied"):
                k=dict(id=str(uuid.uuid4()),event_id=ev,event_name=events[ev]["name"] if ev in events else "Event",user_id=uid,status="pending",code=None,code_until=None,tries=0)
                kasse_access[k["id"]]=k
                for p in profiles.values():
                    if p["role"]=="admin":
                        notes.append({"id":str(uuid.uuid4()),"kind":"kasse_request","user_id":p["id"],"actor_id":uid,"listing_id":None,"created_at":now_iso(),"read":False,"kasse_id":k["id"]})
            return self.send(200,status(ev))
        if name=="kasse_access_decide":
            if not admin: return self.send(403,{"code":"42501","message":"forbidden"})
            k=kasse_access[data["p_id"]]
            if k["status"]!="pending": return self.send(200,{"status":k["status"],"code":None,"nickname":profiles[k["user_id"]]["nickname"],"already":True})
            if data["p_approve"]:
                for o in kasse_access.values():
                    if o["user_id"]==k["user_id"] and o["event_id"]==k["event_id"] and o["status"]=="unlocked": o["status"]="ended"
                k["status"]="unlocked"
            else: k["status"]="denied"
            notes.append({"id":str(uuid.uuid4()),"kind":"kasse_answer","user_id":k["user_id"],"actor_id":uid,"listing_id":None,"created_at":now_iso(),"read":False,"kasse_id":k["id"]})
            return self.send(200,{"status":k["status"],"code":None,"nickname":profiles[k["user_id"]]["nickname"],"user":k["user_id"]})
        if name=="kasse_access_leave":
            for k in kasse_access.values():
                if k["user_id"]==uid and k["status"] in ("unlocked","pending") and data["p_event"] in (None,k["event_id"]): k["status"]="ended"
            return self.send(200,{"state":"none"})

    def rpc_inner(self,name,data):
        if name.startswith("monitor_remote_"): return self.send(404, {"code":"PGRST202","message":"Optional migration missing"})
        if name in ("desk_wait_enabled","entry_wait_enabled"): return self.send(200,False)  # klassische Kasse, kein QR-Modus
        if name.startswith("kasse_access_"):
            return self.access_rpc(name,data)
        if name not in ("pos_state","pos_desk_action","pos_sell","entry_command_v3","entry_status_v3","entry_status_v4","pos_entry_blocks","pos_entry_block_action","pos_direct_ticket",
                        "pos_reset_rehearsal","staff_log_read","pos_sale_tickets","pos_ticket_check","pos_tickets_admitted","entry_issue_many","pos_cash_open","pos_prices"):
            return super().rpc_inner(name,data)
        user=self.me()
        if not user or not is_team(user["id"]):
            return self.send(403,{"code":"42501","message":"forbidden"})
        x=type(self)
        with x.mutex:
            def note(area,action,number=None,**detail):
                x.log.append(dict(id=len(x.log)+1,area=area,action=action,number=number,detail=detail,name=profiles[user["id"]]["nickname"],at=now_iso(),user=user["id"]))
            if name=="staff_log_read":
                if profiles[user["id"]]["role"]!="admin": return self.send(403,{"code":"42501","message":"forbidden"})
                rows=[e for e in x.log if data["p_rehearsal"] and data["p_area"] in (None,e["area"])]
                people=[]
                for uid in dict.fromkeys(e["user"] for e in rows):
                    own=[e for e in rows if e["user"]==uid]; sold=[e["detail"]["cents"] for e in own if e["action"]=="sale"]
                    people.append(dict(id=uid,name=own[0]["name"],first=own[0]["at"],last=own[-1]["at"],actions=len(own),sales=len(sold),cents=sum(sold)))
                return self.send(200,dict(people=people,entries=[e for e in reversed(rows) if data["p_user"] in (None,e["user"])]))
            def door_state():
                return dict(serverNow=now_iso(),capacityHold=getattr(x,"hold",False),stopUntil=x.stop_until,closed=False,revision=x.revision,
                    initialSeconds=600 if x.stop_until else 0,adjustmentMinutes=0,hasQueue=False,calledThrough=0,lastCallFrom=0,
                    paidCalling=[n for n,g in x.groups.items() if g["called"] and not g["admitted"]])
            if name in ("entry_status_v3","entry_status_v4"):
                if x.revision==0 and not data["p_desk"]: return self.send(200,None)
                if name=="entry_status_v4" and not data["p_desk"]:
                    return self.send(200,dict(door_state(),pauseReason=x.reasons.get((data["p_event"],data["p_rehearsal"]))))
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
                note("einlass",data["p_action"] if data["p_action"] in ("open","release","hold","stop") else "adjust",minutes=10)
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
            def ticket_list(sale):
                return [dict(code=c,label=t["label"],admitted=t["admitted"]) for c,t in x.tickets.items() if t["sale"]==sale]
            if name=="pos_sale_tickets":
                return self.send(200,{str(n):ticket_list(n) for n in data["p_numbers"] if ticket_list(n)})
            if name=="pos_tickets_admitted":
                return self.send(200,sum(t["admitted"] for t in x.tickets.values()))
            if name=="entry_issue_many":
                if not (x.stop_until or getattr(x,"hold",False)): return self.send(200,{"error":"not_stopped"})
                got=x.issued_for.get(data["p_request"])
                if not got:
                    got=dict(**{"from":x.entry_issued+1,"to":x.entry_issued+data["p_count"]}); x.entry_issued+=data["p_count"]; x.issued_for[data["p_request"]]=got
                return self.send(200,got)
            if name=="pos_ticket_check":
                code="".join(ch for ch in data["p_code"].upper() if ch.isalnum())
                if code not in x.tickets: return self.send(200,{"error":"ticket_invalid"})
                t=x.tickets[code]; mine=[v for v in x.tickets.values() if v["sale"]==t["sale"]]
                count=0
                if data["p_admit"]:
                    if not x.door_open: return self.send(200,{"error":"entry_closed"})
                    todo=[t] if data["p_admit"]=="one" else mine
                    todo=[v for v in todo if not v["admitted"]]
                    if not todo: return self.send(200,{"error":"ticket_used"})
                    for v in todo: v["admitted"]=True
                    count=len(todo)
                    note("einlass","ticket_admit",t["sale"],ticket=code)
                return self.send(200,dict(code=code,sale=t["sale"],tier="Regulär",persons=len(mine),admittedNow=count,tickets=ticket_list(t["sale"])))
            if name=="pos_reset_rehearsal":
                x.issued=x.called=x.receipt=x.block=x.revision=x.entry_issued=0
                x.issued_for={}; x.reasons.clear(); x.halls.clear()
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
            if name=="pos_prices":
                it=lambda a,y,k: [dict(key="adult",label="Erwachsene",age="ab 18",cents=a),dict(key="youth",label="Jugendliche",age="12–17",cents=y),dict(key="kid",label="Kinder",age="bis 11",cents=k)]
                return self.send(200,dict(confirmedAt=now_iso(),tiers=[dict(key="early",label="Early Access",**{"from":"10:00"},items=it(2490,1490,990)),
                    dict(key="regular",label="Regulär",**{"from":"11:00"},items=it(1490,490,100)),dict(key="late",label="Late Access",**{"from":"14:00"},items=it(790,490,100))]))
            if name=="pos_state":
                return self.send(200,dict(serverNow=now_iso(),berlinTime="12:00",rehearsal=True,isAdmin=True,
                    pricesConfirmed=True,open=x.counter_open,deskOpen=x.counter_open,entryOpen=x.door_open,controlEnabled=False,
                    issued=x.issued,called=x.called,paid=len(x.groups)+len(x.tickets),admitted=sum(g["admitted"] for g in x.groups.values()),
                    admittedPersons=sum(g["persons"] for g in x.groups.values() if g["admitted"]),next=x.current,
                    directReady=True,cashWaiting=max(0,x.issued-len(x.groups)),
                    paidCallLimit=20,
                    paidWaiting=[dict(number=n,persons=g["persons"],called=g["called"],deferred=g.get("deferred",False)) for n,g in x.groups.items() if not g["admitted"]],
                    tier={"key":"regular","label":"Regulär","from":"11:00"},nextTier=None,recent=[],
                    items=[dict(key="adult",label="Erwachsene",age="ab 18",cents=1490),dict(key="youth",label="Jugendliche",age="12–17",cents=490),dict(key="kid",label="Kinder",age="bis 11",cents=100)]))
            if name=="pos_sell":
                if not data["p_rehearsal"] and profiles[user["id"]]["role"]!="admin" and not any(
                        k["user_id"]==user["id"] and k["event_id"]==data["p_event"] and k["status"]=="unlocked" for k in kasse_access.values()):
                    return self.send(403,{"code":"42501","message":"kasse_locked"})
                if not data["p_rehearsal"] and data["p_method"]=="bar":
                    return self.send(403,{"code":"42501","message":"cash_off"})
                n=data["p_number"]
                assert x.counter_open and (n==0 or x.current==n)
                x.receipt+=1
                persons=sum(i["qty"] for i in data["p_lines"])
                total=sum(i["qty"]*i["cents"] for i in data["p_lines"])
                note("kasse","sale",x.receipt,cents=total,method=data["p_method"],persons=persons)
                # Wie der Auslöser in der Datenbank: ein Ticket pro Person
                for line in data["p_lines"]:
                    label={"adult":"Erwachsene","youth":"Jugendliche","kid":"Kinder"}[line["key"]]
                    for _ in range(line["qty"]):
                        k=len(x.tickets)*7919+104729; code=""
                        for _ in range(6): code+="ACDEFGHJKMNPQRTUVWXY34679"[k%25]; k//=25
                        x.tickets[code]=dict(sale=x.receipt,label=label,admitted=False)
                if n==0:
                    code=f"TK-130126-1542-{persons:02d}-{x.receipt:012X}"
                    return self.send(200,{"sale":dict(number=0,receipt=x.receipt,persons=persons,totalCents=total,ticketCode=code),"next":x.current})
                x.groups[n]=dict(persons=persons,called=False,admitted=False)
                x.current=n+1 if n<x.issued else None
                if x.current is not None: x.called=x.current
                return self.send(200,{"sale":dict(number=n,receipt=x.receipt,persons=persons,totalCents=total),"next":x.current})
            if name=="pos_cash_open":
                n=data["p_number"]
                if x.current!=n: return self.send(200,{"error":"stale","next":x.current})
                note("kasse","cash_open",n)
                x.current=n+1 if n<x.issued else None
                if x.current is not None: x.called=x.current
                return self.send(200,{"ok":True,"next":x.current})
            a,n=data["p_action"],data["p_number"]
            if a=="open": x.counter_open=True
            elif a=="close": x.counter_open=False
            elif a=="issue": x.issued+=1; n=x.issued
            elif a=="next": x.current=x.called+1; x.called=x.current; n=x.current
            elif a=="paid_call": x.groups[n]["called"]=True
            elif a=="paid_defer": x.groups[n].update(called=False,deferred=True)
            elif a=="paid_recall": x.groups[n].update(called=True,deferred=False)
            elif a=="paid_admit": x.groups[n]["admitted"]=True
            elif a=="miss":
                x.current=n+1 if n<x.issued else None
                if x.current is not None: x.called=x.current
            if a in ("open","close","issue"): note("kasse",a,n)
            return self.send(200,{"ok":True,"number":n})


if __name__=="__main__":
    ThreadingHTTPServer(("127.0.0.1",int(sys.argv[1])),KasseHandler).serve_forever()
