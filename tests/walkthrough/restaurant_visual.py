"""Local WebGL regression test for the complete DAS K visual renderer.

CHROME_PATH=/path/to/chrome python3 tests/walkthrough/restaurant_visual.py
Set TOUR_SHOTS to a scratch directory to inspect screenshots. No live API.
"""
import functools
import math
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def run():
    root = Path(__file__).resolve().parents[2] / "public"
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(QuietHandler, directory=root))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    dirs = os.environ.get("TOUR_SHOTS")
    if dirs:
        Path(dirs).mkdir(parents=True, exist_ok=True)
    views = [
        ("trade-in", 16.12, 11.45, 16, 15.7, -.02),
        ("trade-table", 16.1, 13.42, 14.7, 12.4, -.14),
        ("food-bar", 20.25, 19.28, 18.45, 18.75, -.10),
        ("food-seating", 19.85, 20.05, 18.8, 21.55, -.15),
        ("food-room", 22.4, 19.6, 15.5, 20.8, -.08),
        ("food-door", 16.5, 18.7, 20.9, 20.5, -.05),
        ("chill", 27.86, 17.63, 28.9, 19.5, -.13),
        ("hall", 28.7, 7.87, 29, 1, -.02),
        ("entry", 1.20, 16.80, 1.24, 10.1, -.02),
        ("foyer", 10.75, 7.36, 20.7, 5.4, -.04),
        ("exit", 12.36, 15.78, 12.33, 10, -.04),
        ("chill-door", 27.86, 17.63, 27.17, 15.1, -.04),
    ]
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROME_PATH"),
                args=["--no-sandbox", "--disable-dev-shm-usage", "--use-angle=swiftshader",
                      "--enable-unsafe-swiftshader", "--mute-audio"])
            for width, height in ((1280, 750), (390, 844)):
                context = browser.new_context(viewport={"width": width, "height": height},
                    device_scale_factor=1, has_touch=width<500, is_mobile=width<500)
                page = context.new_page()
                # Never contact the production multiplayer, account or ticket endpoints.
                page.route("**/*", lambda route: route.continue_()
                    if route.request.url.startswith(base+"/") else route.abort())
                page.add_init_script('''(() => {window.meshBytes=[];
                  const original=WebGLRenderingContext.prototype.bufferData;
                  WebGLRenderingContext.prototype.bufferData=function(target,data,usage){
                    if(usage===this.STATIC_DRAW&&data?.byteLength)meshBytes.push(data.byteLength);
                    return original.call(this,target,data,usage);
                  };})()''')
                page.goto(base+"/rundgang-das-k/index.html", wait_until="load")
                expect(page.get_by_role("button", name="Gemeinsam starten")).to_be_visible(timeout=60000)
                assert page.evaluate("!!window.DasKRundgang && !!window.PaperStage")
                # The actual visitor entry opens in the local, isolated game.
                page.get_by_role("button", name="Gemeinsam starten").click()
                expect(page.locator("#play-screen")).to_be_visible(timeout=30000)
                expect(page.locator("#map-button")).to_be_visible()
                expect(page.locator("#camera-mode")).to_be_visible()
                assert page.locator("#trade-controls").count()==0
                # Reload without entering another room and use the exact same
                # renderer as the floorplan editor at stable walkable positions.
                page.goto(base+"/rundgang-das-k/index.html", wait_until="load")
                page.wait_for_function("window.DasKRundgang && window.DasK")
                meta = page.evaluate('''() => {
                  document.body.innerHTML='<canvas id="visual-gl" style="position:fixed;inset:0;width:100vw;height:100vh"></canvas><canvas id="visual-ink" style="position:fixed;inset:0;width:100vw;height:100vh"></canvas>';
                  window.meshBytes=[];
                  window.visualRenderer=DasKRundgang.make(document.querySelector("#visual-gl"),document.querySelector("#visual-ink"),{editor:true});
                  return {available:!!visualRenderer,bytes:meshBytes.reduce((a,b)=>a+b,0)};
                }''')
                assert meta["available"], meta
                # Bound static geometry (baseline ~7 MB; more than 140 separate chairs in the new plan).
                # Texture atlas is 2048x1024 and separate; no per-frame mesh allocation.
                print(f"{width}px static bytes: {meta['bytes']}", flush=True)
                assert 0 < meta["bytes"] <= 10_000_000, meta
                for name,x,z,tx,tz,pitch in views:
                    yaw=math.atan2(tx-x,-(tz-z))
                    info=page.evaluate('''([x,z,yaw,pitch,quality]) => {
                      const canvas=document.querySelector("#visual-gl");
                      const gl=canvas.getContext("webgl"),pixel=new Uint8Array(4),colours=new Set();
                      visualRenderer.render({position:{x,z},look:{yaw,pitch},behind:false,moving:false,quality,path:[]},1000);
                      for(const a of [.15,.35,.55,.75])for(const b of [.15,.35,.55,.75]){
                        gl.readPixels(Math.floor(canvas.width*a),Math.floor(canvas.height*b),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
                        colours.add(Array.from(pixel).join(","));
                      }
                      return {stand:DasK.canStand(x,z),available:visualRenderer.isAvailable(),colours:colours.size,error:gl.getError()};
                    }''',[x,z,yaw,pitch,"sharp" if width>500 else "light"])
                    assert info["stand"] and info["available"] and info["error"]==0 and info["colours"]>=4,(width,name,info)
                    if dirs:
                        page.screenshot(path=f"{dirs}/{width}-{name}.png")
                assert page.evaluate('''() => {
                  const stops=["trade","food","chill"].map(id=>DasK.stations.find(s=>s.id===id));
                  return stops.every(s=>DasK.canStand(s.x,s.z))
                    && DasK.route(stops[0],stops[1]).length>0 && DasK.route(stops[1],stops[2]).length>0;
                }''')
                # Every portal viewed from each available walkable side.
                # Small view changes reveal unstable coplanar surfaces; fixed
                # camera must be pixel-identical between frames. This is a
                # software-WebGL regression, not a physical phone FPS claim.
                if width == 1280:
                    page.set_viewport_size({"width": 540, "height": 360})
                    sweep = page.evaluate('''() => {
                      const canvas=document.querySelector("#visual-gl"),gl=canvas.getContext("webgl");
                      const out=[],bad=[];
                      const capture=state=>{
                        visualRenderer.render(state,1000);
                        const pixels=new Uint8Array(canvas.width*canvas.height*4);
                        gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
                        return pixels;
                      };
                      const delta=(a,b)=>{let strong=0,all=0;for(let i=0;i<a.length;i+=4){
                        const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
                        if(d>60)strong++;if(d>0)all++;
                      }return {strong:strong/(a.length/4),all:all/(a.length/4)};};
                      for(const p of DasK.partitions){
                        const center=(p.left+p.right)/2,sideways=p.axis==="x"?"z":"x",axis=p.axis;
                        let found=0;
                        for(const dir of [-1,1]){
                          let pos;
                          for(const offset of [.72,.54,.42,.90,1.08,.32]){
                            const q={[axis]:p.at+dir*offset,[sideways]:center};
                            if(DasK.canStand(q.x,q.z)){pos=q;break;}
                          }
                          if(!pos)continue;
                          const tx=p.axis==="x"?p.at:center,tz=p.axis==="x"?center:p.at;
                          const state={position:pos,look:{yaw:Math.atan2(tx-pos.x,-(tz-pos.z)),pitch:0},behind:false,moving:false,quality:"sharp",path:[]};
                          const a=capture(state),repeat=delta(a,capture(state));
                          const b=capture({...state,position:{...pos,[sideways]:pos[sideways]+.0007}});
                          const change=delta(a,b);
                          out.push({id:p.id,dir,staticDiff:repeat.all,jitterStrong:change.strong,error:gl.getError()});
                          if(repeat.all!==0||change.strong>.025||out.at(-1).error!==0)bad.push(out.at(-1));
                          found++;
                        }
                        if(!found)bad.push({id:p.id,noWalkableView:true});
                      }
                      return {out,bad};
                    }''')
                    print(f"Portal sweep: {len(sweep['out'])} directions; worst micro-movement difference {max(x['jitterStrong'] for x in sweep['out']):.4f}", flush=True)
                    assert not sweep["bad"], sweep["bad"]
                    page.set_viewport_size({"width":width,"height":height})
                paper = page.evaluate('''() => {
                  const canvas=document.createElement("canvas");
                  canvas.style="position:fixed;inset:0;width:100vw;height:100vh";
                  document.body.append(canvas);
                  const stage=PaperStage.make(canvas);
                  const state={position:{x:16.12,z:13.42},targets:[],visitors:[],path:[],moving:false,facing:1,figures:false,overview:false};
                  stage.render(state,1000,.016);stage.render({...state,overview:true},1033,.033);
                  return {paper:canvas.width>0};
                }''')
                assert paper["paper"],paper
                if dirs:
                    page.screenshot(path=f"{dirs}/{width}-paper.png")
                paper=page.evaluate('''() => {
                  const map=document.createElement("canvas");map.style="position:fixed;inset:0;width:100vw;height:100vh";
                  document.body.append(map);
                  const result=PaperStage.drawMap(map,{x:16.12,z:13.42},[],{zoom:1,x:DasK.extent.x/2,z:DasK.extent.z/2},[]);
                  return {map:!!result&&Number.isFinite(result.scale),width:map.width};
                }''')
                assert paper["map"] and paper["width"]>0,paper
                if dirs:
                    page.screenshot(path=f"{dirs}/{width}-overview.png")
                if width==390:
                    fallback=page.evaluate('''() => {
                      const old=WebGLRenderingContext.prototype.getExtension;
                      WebGLRenderingContext.prototype.getExtension=function(name){return name==="OES_standard_derivatives"?null:old.call(this,name);};
                      const canvas=document.createElement("canvas"),ink=document.createElement("canvas");
                      for(const c of [canvas,ink]){c.style="position:fixed;inset:0;width:100vw;height:100vh";document.body.append(c);}
                      try{const r=DasKRundgang.make(canvas,ink,{editor:true});if(!r)return false;
                        r.render({position:{x:16.12,z:13.42},look:{yaw:Math.PI,pitch:0},behind:false,moving:false,quality:"light",path:[]},1234);
                        return r.isAvailable()&&canvas.getContext("webgl").getError()===0;
                      }finally{WebGLRenderingContext.prototype.getExtension=old;}
                    }''')
                    assert fallback,"WebGL without derivatives"
                print(f"{width}px: {len(views)} local views, 2D and overview, entry, camera, routes and WebGL OK; {meta['bytes']} static bytes")
                context.close()
            browser.close()
    finally:
        server.shutdown()


if __name__=="__main__":
    run()
