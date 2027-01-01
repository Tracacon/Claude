"""Local actual renderer test: final NYCS Stand 46 + L-shaped Stand 2. No live requests."""
import functools,math,os,threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect,sync_playwright
from stand_signs_visual import ROOT,EVENT,Handler

def run():
    server=ThreadingHTTPServer(("127.0.0.1",0),functools.partial(Handler,directory=ROOT))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    base=f"http://127.0.0.1:{server.server_port}"
    shots=os.environ.get("TOUR_SHOTS")
    if shots:Path(shots).mkdir(parents=True,exist_ok=True)
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"),args=["--no-sandbox","--disable-dev-shm-usage","--use-angle=swiftshader","--enable-unsafe-swiftshader","--mute-audio"])
            for width,height in [(1280,750),(390,844)]:
                ctx=browser.new_context(viewport={"width":width,"height":height},device_scale_factor=1,has_touch=width<500,is_mobile=width<500)
                page=ctx.new_page()
                page.route("**/*",lambda r:r.continue_() if r.request.url.startswith(base+"/") else r.abort())
                page.goto(base+"/rundgang-das-k/index.html?termin="+EVENT)
                page.wait_for_function("window.Staende && window.DasKRundgang")
                results=page.evaluate("""async()=>{await Staende.ready;const h=DasK;const s=h.stations.find(s=>s.stand?.number===46),t=h.stations.find(s=>s.stand?.number===7);
                  const p=h.props.find(x=>x.id==='event-table-118');
                  document.body.innerHTML='<canvas id="gl" style="position:fixed;inset:0;width:100vw;height:100vh"></canvas><canvas id="ink" style="position:fixed;inset:0;width:100vw;height:100vh"></canvas>';
                  const renderer=DasKRundgang.make(document.querySelector('#gl'),document.querySelector('#ink'));if(!renderer)throw Error('WebGL renderer absent');
                  const x=s.x,z=s.z,yaw=Math.atan2(p.x-x,-(p.z-z));window.renderer=renderer;
                  const state={position:{x,z},look:{yaw,pitch:-.04},behind:false,moving:false,quality:'light',path:[],targets:[],visitors:[],figures:false};
                  renderer.render(state,1000);renderer.render(state,1033);
                  return {stands:h.stations.filter(s=>s.stand).length,tableCount:h.props.filter(x=>x.kind==='booth').length,stand46:s.stand.tables,stand2:t.stand.tables,angle:p.angle,standWalkable:h.canStand(x,z),route:h.route(h.spawn,s).length,error:document.querySelector('#gl').getContext('webgl').getError()};}""")
                assert results["stands"]==46 and results["tableCount"]==118 and results["stand46"]==results["stand2"]==2
                assert results["angle"]==40 and results["standWalkable"] and results["route"]>0 and results["error"]==0,results
                if shots:page.screenshot(path=f"{shots}/stand46-{width}.png")
                assert page.evaluate("""()=>{const c=document.createElement('canvas');c.style='position:fixed;inset:0;width:100vw;height:100vh';document.body.append(c);const s=DasK.stations.find(s=>s.stand?.number===46);const view=PaperStage.make(c);view.render({position:{x:s.x,z:s.z},targets:[],visitors:[],path:[],moving:false,facing:1,figures:false,overview:false},1000,.016);view.render({position:{x:s.x,z:s.z},targets:[],visitors:[],path:[],moving:false,facing:1,figures:false,overview:true},1033,.033);return true;}""")
                if shots:page.screenshot(path=f"{shots}/stand46-paper-{width}.png")
                print(width,results,flush=True)
                ctx.close()
            browser.close()
    finally:server.shutdown()

if __name__=="__main__":run()
