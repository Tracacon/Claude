"""Local visitor renderer test for table-proportional dealer signs. No production API or room join."""
import functools
import json
import math
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ROOT=Path(__file__).resolve().parents[2]/'public'
EVENT='c770cd6b-d38a-4269-ab29-d157e2c71f03'
FIXTURE={'staende': [{'nr':31,'name':'CardToon','tische':8,'logos':['/hallenplan/das-k-2027/stand-31.webp'],'shop':None},
 {'nr':9,'name':'Schwaben TCG','tische':6,'logos':['/hallenplan/das-k-2027/stand-9.webp'],'shop':None},
 {'nr':7,'name':'Tayfun','tische':2,'logos':[],'shop':None},
 {'nr':46,'name':'Burak Ko.','tische':2,'logos':[],'shop':None}]}
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*_): pass
    def do_GET(self):
        if self.path.startswith('/api/rundgang/staende?'):
            self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(json.dumps(FIXTURE).encode());return
        return super().do_GET()

def run():
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=ROOT))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    base=f'http://127.0.0.1:{server.server_port}'
    shots=os.environ.get('TOUR_SHOTS')
    if shots:Path(shots).mkdir(parents=True,exist_ok=True)
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get('CHROME_PATH'),args=['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--mute-audio'])
            for w,h in [(1280,750),(390,844)]:
                ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,has_touch=w<500,is_mobile=w<500)
                page=ctx.new_page();errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
                page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
                page.goto(base+'/rundgang-das-k/index.html?termin='+EVENT,wait_until='load')
                expect(page.locator("#avatar-confirm")).to_be_visible(timeout=60000)
                page.locator("#avatar-confirm").click()
                expect(page.locator('#play-screen')).to_be_visible(timeout=30000)
                page.goto(base+'/rundgang-das-k/index.html?termin='+EVENT,wait_until='load')
                page.evaluate('''async()=>{await Staende.ready;document.body.innerHTML='<canvas id="gl" style="position:fixed;inset:0;width:100vw;height:100vh"></canvas><canvas id="ink" style="position:fixed;inset:0;width:100vw;height:100vh"></canvas>';window.markers=[];const original=Staende.layoutMarkers;Staende.layoutMarkers=(...args)=>{window.markers=original(...args);return markers};window.renderer=DasKRundgang.make(document.querySelector('#gl'),document.querySelector('#ink'));const c=document.createElement('canvas').getContext('2d');for(const st of Staende.stations)if(st.stand.logos?.length)Staende.marker(c,st,25,25,20,false);await Promise.all(["/hallenplan/das-k-2027/stand-31.webp","/hallenplan/das-k-2027/stand-9.webp"].map(src=>new Promise(resolve=>{const img=new Image();img.onload=img.onerror=resolve;img.src=src;})));}''')
                max_cardtoon=0;seen=set();single=False
                for name,x,z,tx,tz in [('left',10.7,3.8,14.2,5.16),('central',14.37,3.7,14.37,5.16),('first-table',11.38,4.0,11.38,5.16),('last-table',18.35,4.0,18.35,5.16),('right',18.5,3.8,15.2,5.16),('single',10.1,3.85,10.02,2.95),('dealer',14.0,8.15,13.63,7.28)]:
                    yaw=math.atan2(tx-x,-(tz-z))
                    info=page.evaluate('''([x,z,yaw,quality])=>{const state={position:{x,z},look:{yaw,pitch:-.04},behind:false,moving:false,quality,path:[],targets:[],visitors:Staende.actors(1000),figures:true};renderer.render(state,1000);renderer.render(state,1033);const results=markers.filter(m=>m.station.stand).map(m=>({nr:m.station.stand.number,id:m.station.id,table:m.pos?.id,title:m.title?.text??null,x:m.at.x,y:m.at.y,pick:renderer.pick(m.at.x,m.at.y).station?.id}));return {results,error:document.querySelector('#gl').getContext('webgl').getError(),walkable:DasK.canStand(x,z)};}''',[x,z,yaw,'sharp' if w>500 else 'light'])
                    assert info['walkable'] and not info['error'],(name,info)
                    assert all(r['id']==r['pick'] for r in info['results']),(name,info)
                    cardtoon=[r for r in info['results'] if r['nr']==31]
                    max_cardtoon=max(max_cardtoon,len(cardtoon));seen.update(r['table'] for r in cardtoon)
                    assert sum(r['title'] is not None for r in cardtoon)<=1
                    single=single or any(r['nr']==7 for r in info['results'])
                    if shots:page.screenshot(path=f'{shots}/{w}-{name}.png')
                    print(w,name,[(r['nr'],r['table'],r['title']) for r in info['results']])
                assert max_cardtoon>=2 and len(seen)>=4 and single,(w,max_cardtoon,seen,single)
                paper=page.evaluate('''()=>{const canvas=document.createElement('canvas');canvas.style='position:fixed;inset:0;width:100vw;height:100vh';document.body.append(canvas);const view=PaperStage.make(canvas);const st={position:{x:14.37,z:3.7},targets:[],visitors:[],path:[],moving:false,facing:1,figures:false,overview:false};view.render(st,1000,.016);const actual=markers.filter(m=>m.station.stand?.number===31);const picks=actual.every(m=>view.pick(m.at.x,m.at.y).station?.id==='stand-31');view.render({...st,overview:true},1033,.033);return {count:actual.length,picks};}''')
                assert paper['count']>=1 and paper['picks'],(w,paper)
                assert not errors,errors
                ctx.close()
            browser.close()
    finally:server.shutdown()
if __name__=='__main__':run()
