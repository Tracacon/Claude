/* eslint-disable @typescript-eslint/no-require-imports -- standalone Node test runner */
const assert = require("node:assert/strict");
const path=require("node:path");
const {Miniflare,convertV4MiniflareOptions}=require(process.env.TOUR_MINIFLARE || "miniflare");
const {build}=require("esbuild");
const { chromium,devices }=require("playwright");

(async()=>{
const root=path.resolve(__dirname,"../..");
const temp=require("node:fs").mkdtempSync(path.join(require("node:os").tmpdir(),"tc-tour-"));
const fs=require("node:fs");
const assets={};
const types={".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css",".png":"image/png",".jpg":"image/jpeg",".svg":"image/svg+xml",".webp":"image/webp"};
for(const file of fs.readdirSync(path.join(root,"public/rundgang-das-k"),{recursive:true})){
 const mime=types[path.extname(file)];if(mime)assets["/rundgang-das-k/"+file]={mime,payload:fs.readFileSync(path.join(root,"public/rundgang-das-k",file)).toString("base64")};
}
const built=await build({entryPoints:[path.join(__dirname,"fixture-worker.js")],bundle:true,format:"esm",external:["cloudflare:workers"],define:{TOUR_FIXTURE_ASSETS:JSON.stringify(assets)},write:false});
const settings={modules:true,script:built.outputFiles[0].text,compatibilityDate:"2026-07-30",durableObjects:{RUNDGANG_RAUM:{className:"RundgangRaum",useSQLite:true}}};
const mf=new Miniflare((convertV4MiniflareOptions??(x=>x))({...settings,name:"tour-on",bindings:{RUNDGANG_TEST:"1",ROOM_CHAT:"1"}}));
const off=new Miniflare((convertV4MiniflareOptions??(x=>x))({...settings,name:"tour-off",bindings:{}}));
let browser;
try{
const origin=(await mf.ready).origin;
const offAddr=(await off.ready).origin;
const room="/api/rundgang/raum/"+"team-das-k";
assert.equal((await fetch(offAddr+room)).status,404);
assert.equal((await fetch(origin+room,{headers:{Origin:"https://anders.example"}})).status,403);
assert.equal((await fetch(origin+room,{headers:{Origin:origin}})).status,426);
assert.equal((await fetch(origin+room+"/meldungen",{headers:{Cookie:"tour-fixture=b"}})).status,403);
browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const aCtx=await browser.newContext({viewport:{width:1280,height:840}}),bCtx=await browser.newContext(devices["Pixel 7"]),guest=await browser.newContext();
await aCtx.addCookies([{name:"tour-fixture",value:"a",url:origin}]);
await bCtx.addCookies([{name:"tour-fixture",value:"b",url:origin}]);
const a=await aCtx.newPage(),b=await bCtx.newPage(),g=await guest.newPage(),errors=[];
for(const p of [a,b,g]){
 p.on("pageerror",e=>errors.push(String(e)));
 await p.addInitScript(()=>{
   window.tags=[];const paint=CanvasRenderingContext2D.prototype.fillText;
   CanvasRenderingContext2D.prototype.fillText=function(text,...args){if(text==="Dani Probe"||text==="Mika Probe")window.tags.push(text);return paint.call(this,text,...args);};
 });
}
const cCtx=await browser.newContext({viewport:{width:950,height:720}});
await cCtx.addCookies([{name:"tour-fixture",value:"c",url:origin}]);
const c=await cCtx.newPage();
c.on("pageerror",e=>errors.push(String(e)));
const own=await aCtx.newPage();
own.on("pageerror",e=>errors.push(String(e)));
const start=origin+"/rundgang-das-k/index.html";
const blocked=await g.goto(start);assert.equal(blocked.status(),401);
const member=await guest.newPage();
await guest.addCookies([{name:"tour-fixture",value:"member",url:origin}]);
assert.equal((await member.goto(start)).status(),403);
const incoming=[[],[],[]];
for(const [i,p] of [a,b,c].entries()){
 p.on("websocket",ws=>ws.on("framereceived",f=>{
   try {const packet=JSON.parse(f.payload.toString());if(packet.type==="peer")incoming[i].push(packet);}catch{/* irrelevant frame */}
 }));
 await p.goto(start);
 await p.locator("#join-probe").click();
}
for(const p of [a,b,c])await p.getByText("Verbunden · 3 im gemeinsamen Rundgang").waitFor();
await a.locator("#walk-input").focus();await a.keyboard.down("w");
await a.waitForTimeout(1400);await a.keyboard.up("w");
await a.waitForTimeout(400);
for(const i of [1,2]){
 const subject=incoming[i].filter(p=>p.name==="Dani Probe");
 assert.ok(new Set(subject.map(p=>p.z.toFixed(3))).size>=4,"both peers observe motion");
}
await a.locator("#probe-message").fill("Testnachricht an drei Teamkonten");
await a.locator("#probe-form button").click();
for(const p of [b,c])await p.getByText("Testnachricht an drei Teamkonten",{exact:false}).waitFor();
await own.goto(start);await own.locator("#join-probe").click();
for(const p of [own,b,c])await p.getByText("Verbunden · 3 im gemeinsamen Rundgang").waitFor();
await a.getByText("Teamraum in einem anderen Tab geöffnet.",{exact:false}).waitFor();
await own.reload();await own.locator("#join-probe").click();
for(const p of [own,b,c])await p.getByText("Verbunden · 3 im gemeinsamen Rundgang").waitFor();
assert.deepEqual(errors,[]);
console.log("OK: Gast und normales Mitglied ausgesperrt; drei unabhängige Teamkonten; beidseitige Bewegung, gemeinsamer Chat, Tabübernahme und Neuladen ohne Doppelzählung.");
} finally {
  await browser?.close();
  await Promise.all([mf.dispose(),off.dispose()]);
  require("node:fs").rmSync(temp,{recursive:true,force:true});
}
})().catch(err=>{console.error(err);process.exit(1);});
