"""Synthetic browser fixture for digital desk numbers; PostgreSQL tests cover permissions/locking."""
import os
import sys
from datetime import datetime, timedelta, timezone
from http.server import ThreadingHTTPServer
from kasse_mock import KasseHandler
from mock_supabase import now_iso, is_team, profiles, events

if os.environ.get("MOCK_DESK_WAIT") == "1":
    event_id="00000000-0000-4000-8000-00000000e001"
    now=datetime.now(timezone.utc)
    events[event_id]=dict(id=event_id,odoo_id=8,name="Messe Kornwestheim",subtitle=None,starts_at=(now-timedelta(hours=1)).isoformat(),ends_at=(now+timedelta(hours=5)).isoformat(),timezone="Europe/Berlin",venue="Testhalle",address=None,city="Kornwestheim",ticket_url=None,website_url=None,published=True)

class DeskWaitHandler(KasseHandler):
    wait_enabled = os.environ.get('MOCK_DESK_WAIT') == '1'
    wait_tickets = {}
    handoffs = {}
    estimates = {}
    def rpc_inner(self,name,data):
        x=type(self)
        who=self.me()
        user=who['id'] if who else None
        probe=data.get('p_rehearsal',False)
        admin=bool(user and profiles[user]['role']=='admin')
        if name=='desk_wait_enabled':
            return self.send(200,(is_team(user) if probe else x.wait_enabled))
        if name=='desk_wait_set_enabled':
            if not admin:return self.send(403,{'code':'42501','message':'forbidden'})
            x.wait_enabled=data['p_enabled'];return self.send(200,True)
        if name=='desk_wait_entry_status':
            return self.send(200,dict(serverNow=now_iso(),closed=not x.counter_open,stopUntil=None,initialSeconds=0,adjustmentMinutes=0,revision=x.revision,hasQueue=any(v['status'] in ('waiting','soon','called') for v in x.wait_tickets.values()),calledThrough=x.called,lastCallFrom=x.called,cashManaged=True,cashCurrent=x.current if x.counter_open else None,estimatedWaitMinutes=x.estimates.get(probe)))
        if name=='desk_wait_issue_handoff':
            if not (admin or probe and user and is_team(user)):return self.send(403,{'code':'42501','message':'forbidden'})
            with x.mutex:
                code=data['p_handoff'];key=(probe,code)
                if key not in x.handoffs:
                    for old in [k for k,v in x.handoffs.items() if k[0]==probe and v.get('private') is None]:del x.handoffs[old]
                    x.issued+=1;x.handoffs[key]=dict(number=x.issued,persons=data['p_persons'],status='waiting',notify=False,owner=None,private=None)
                return self.send(200,dict(ok=True,number=x.handoffs[key]['number']))
        if name=='desk_wait_redeem':
            with x.mutex:
                entry=x.handoffs.get((probe,data['p_handoff']))
                if not entry:return self.send(200,{'error':'invalid'})
                private=data['p_private']
                if entry['private'] is not None and entry['private']!=private:return self.send(200,{'error':'claimed'})
                entry['private']=private;x.wait_tickets[(probe,private)]=entry
                return self.send(200,dict(ok=True,number=entry['number']))
        if name=='desk_wait_estimate_set':
            if not (admin or probe and user and is_team(user)):return self.send(403,{'code':'42501','message':'forbidden'})
            x.estimates[probe]=data['p_minutes'];return self.send(200,True)
        if name=='desk_wait_estimate_get':return self.send(200,x.estimates.get(probe))
        if name=='desk_wait_issue':
            if not (admin or probe and user and is_team(user)):return self.send(403,{'code':'42501','message':'forbidden'})
            with x.mutex:
                code=data['p_code']; key=(probe,code)
                if key not in x.wait_tickets:
                    x.issued+=1;x.wait_tickets[key]=dict(number=x.issued,persons=data['p_persons'],status='waiting',notify=False,owner=None)
                return self.send(200,dict(ok=True,number=x.wait_tickets[key]['number']))
        if name=='desk_wait_status':
            with x.mutex:
                v=x.wait_tickets.get((probe,data.get('p_code'))) if data.get('p_code') else next((v for (r,c),v in x.wait_tickets.items() if probe==r and user and v['owner']==user),None)
                if not v or v['owner'] and v['owner']!=user:return self.send(200,{'error':'invalid'})
                action=data['p_action']
                if action=='cancel':
                    if v['status']=='called':return self.send(200,{'error':'already_called'})
                    v.update(status='cancelled',notify=False)
                if action=='bind':
                    if not user:return self.send(200,{'error':'login'})
                    v.update(owner=user,notify=True)
                if action=='mute':v['notify']=False
                return self.send(200,{**{k:v[k] for k in ('number','persons','status','notify')},'at':now_iso(),'ahead':0,'canCancel':v['status'] in ('waiting','soon','paused')})
        if name=='desk_wait_summary':
            vs=[v for (r,c),v in x.wait_tickets.items() if probe==r and v['status'] in ('waiting','soon','called')]
            return self.send(200,dict(groups=len(vs),persons=sum(v['persons'] for v in vs),next=[dict(number=v['number'],persons=v['persons'],called=v['status']=='called',warned=v['status']=='soon') for v in vs]))
        if name=='desk_wait_warn':
            v=next((v for (r,c),v in x.wait_tickets.items() if r==probe and v['status']=='waiting'),None)
            if not v:return self.send(200,{'error':'no_digital_next'})
            v['status']='soon';return self.send(200,dict(ok=True,number=v['number']))
        if name=='desk_wait_push_claim':return self.send(200,[])
        if name=='pos_desk_action' and data['p_action']=='next' and x.wait_tickets:
            if not x.counter_open:return self.send(200,{'error':'closed'})
            v=next((v for (r,c),v in x.wait_tickets.items() if r==probe and v['status'] in ('waiting','soon')),None)
            if v:v['status']='called';x.current=x.called=v['number']
            return self.send(200,dict(ok=True,number=x.current))
        return super().rpc_inner(name,data)

if __name__=='__main__':ThreadingHTTPServer(('127.0.0.1',int(sys.argv[1])),DeskWaitHandler).serve_forever()
