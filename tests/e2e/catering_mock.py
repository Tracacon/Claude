"""Catering mobile UI fixture only. Real permissions and pricing are covered by tests/db/catering.test.ts."""
import sys,uuid
from http.server import ThreadingHTTPServer
from mock_supabase import Handler, profiles, now_iso

EVENT="c770cd6b-d38a-4269-ab29-d157e2c71f03"
ITEM="00000000-0000-4000-8000-00000000f001"
class CateringMock(Handler):
    orders=[]
    def me(self):
        me=super().me()
        if me and me.get("email")=="cat-test@example.com":
            profiles[me["id"]]["role"]="team"
        return me
    def rpc_inner(self,name,data):
        if not name.startswith("catering_"):return super().rpc_inner(name,data)
        who=self.me()
        if not who:return self.send(403,{"message":"forbidden"})
        staff=data.get("p_staff",False)
        if name=="catering_events":return self.send(200,[{"id":EVENT,"name":"Testmesse"}])
        if name=="catering_get":
            return self.send(200,dict(enabled=True,wait_minutes=12,stands=[] if staff else [3],menu=[dict(id=ITEM,name="Testgetränk",category="drink",price_cents=350,available=True)],orders=self.orders))
        if name=="catering_request":
            assert data["p_stand"]==3 and data["p_items"]==[dict(id=ITEM,qty=2,price_cents=350)]
            if not self.orders:self.orders.append(dict(id=str(uuid.uuid4()),stand_nr=3,items=[dict(id=ITEM,name="Testgetränk",qty=2,price_cents=350)],total_cents=700,status="requested",created_at=now_iso()))
            return self.send(200,self.orders[0]["id"])
        if name=="catering_status":
            self.orders[0]["status"]=data["p_status"]
            return self.send(200,True)
        if name=="catering_admin_get":return self.send(200,dict(staff=[],dealers=[]))
        return self.send(400,{"message":"unknown catering mock rpc"})

if __name__=="__main__":ThreadingHTTPServer(("127.0.0.1",int(sys.argv[1])),CateringMock).serve_forever()
