"""Isolated NYCS fixture with four price tiers; no real checkout or data."""
import sys,os,json
from pathlib import Path
from staff_waitlist_mock import StaffHandler, ThreadingHTTPServer, now_iso
from mock_supabase import events
target="c770cd6b-d38a-4269-ab29-d157e2c71f03"
old="00000000-0000-4000-8000-00000000e001"
events[target]={**events[old],"id":target}
class LateHandler(StaffHandler):
    counter_open=True
    door_open=True
    def send(self,status,data=None):
        if getattr(self,"phase_adjust",False) and isinstance(data,dict) and data.get("tier"):
            path=os.environ.get("KASSE_AUDIT_PHASE_FILE")
            when=json.loads(Path(path).read_text()) if path else {"key":"early","time":"10:59","from":"10:00"}
            data["tier"]={**data["tier"],"key":when["key"],"from":when["from"]}
            data["berlinTime"]=when["time"]
        return super().send(status,data)
    def rpc_inner(self,name,data):
        self.phase_adjust=name=="pos_state" and data.get("p_event")==target
        if name=="pos_prices" and data.get("p_event")==target:
            items=lambda a,y,k:[dict(key="adult",label="Erwachsene",age="ab 18",cents=a),dict(key="youth",label="Jugendliche",age="12–17",cents=y),dict(key="kid",label="Kinder",age="bis 11",cents=k)]
            tiers=[dict(key=key,label=label,**{"from":at},items=items(a,y,k)) for key,label,at,a,y,k in [
              ("early","Early Access","10:00",2490,1490,990),("regular","Regulär","11:00",1490,490,100),("late","Late Access","14:00",790,490,100),("late16","Late Access 16 Uhr","16:00",490,490,100)]]
            return self.send(200,dict(confirmedAt=now_iso(),tiers=tiers))
        if name=="entry_times_get" and data.get("p_event")==target:
            return self.send(200,dict(early="10:00",regular="11:00",late="14:00",late16="16:00",ends="18:00"))
        return super().rpc_inner(name,data)
if __name__=="__main__":ThreadingHTTPServer(("127.0.0.1",int(sys.argv[1])),LateHandler).serve_forever()
