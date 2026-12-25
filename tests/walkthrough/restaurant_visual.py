"""Local WebGL smoke test for the visual restaurant/trade polish.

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
                # Texture atlas is 1024x512 and separate; no per-frame mesh allocation.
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
                paper = page.evaluate('''() => {
                  const canvas=document.createElement("canvas");
                  canvas.style="position:fixed;inset:0;width:100vw;height:100vh";
                  document.body.append(canvas);
                  const stage=PaperStage.make(canvas);
                  const state={position:{x:16.12,z:13.42},targets:[],visitors:[],path:[],moving:false,facing:1,figures:false,overview:false};
                  stage.render(state,1000,.016);stage.render({...state,overview:true},1033,.033);
                  const map=document.createElement("canvas");map.style="position:fixed;inset:0;width:100vw;height:100vh";
                  document.body.append(map);
                  const result=PaperStage.drawMap(map,{x:16.12,z:13.42},[],{zoom:1,x:DasK.extent.x/2,z:DasK.extent.z/2},[]);
                  return {map:!!result&&Number.isFinite(result.scale),width:canvas.width};
                }''')
                assert paper["map"] and paper["width"]>0,paper
                if dirs:
                    page.screenshot(path=f"{dirs}/{width}-overview.png")
                print(f"{width}px: 8 local views, 2D and overview, entry, camera, routes and WebGL OK; {meta['bytes']} static bytes")
                context.close()
            browser.close()
    finally:
        server.shutdown()


if __name__=="__main__":
    run()
