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
const mf=new Miniflare((convertV4MiniflareOptions??(x=>x))({...settings,name:"tour-on",bindings:{RUNDGANG_TEST:"1"}}));
const off=new Miniflare((convertV4MiniflareOptions??(x=>x))({...settings,name:"tour-off",bindings:{}}));
let browser;
try{
const origin=(await mf.ready).origin;
const offAddr=(await off.ready).origin;
const room="/api/rundgang/raum/"+"a".repeat(24);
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
const start=origin+"/rundgang-das-k/index.html";
await g.goto(start);await g.locator("#explore").click();assert.equal(await g.locator("#join-probe").isVisible(),false);
await a.goto(start);
await a.locator("#avatar-open").click();
const first=await a.locator("#avatar-preview").evaluate(c=>c.toDataURL());
await a.locator("#avatar-angle").focus();await a.keyboard.press("Home");for(let i=0;i<18;i++)await a.keyboard.press("PageUp");await a.keyboard.press("ArrowLeft");
const turned=await a.locator("#avatar-preview").evaluate(c=>c.toDataURL());assert.notEqual(first,turned);
await a.locator("#avatar-photo").setInputFiles({name:"synthetic.jpg",mimeType:"image/jpeg",buffer:Buffer.from((await a.locator("#avatar-preview").evaluate(c=>c.toDataURL("image/jpeg"))).split(",")[1],"base64")});
await a.locator("#avatar-generate").click();
await a.getByText("Dreh die Figur, ändere Details oder probier ein anderes Foto.").waitFor();
await a.locator("#avatar-confirm").click();
assert.equal(await a.evaluate(()=>JSON.parse(localStorage.getItem("tc-avatar-test-v2:aaaaaaaa-01cc-49d2-b8cc-3601186a9019")).style),"kappe");
await a.locator("#join-probe").click();
const invite=await a.locator("#probe-share").inputValue();
await b.goto(invite);await b.locator("#join-probe").click();
for(const p of [a,b])await p.waitForFunction(()=>document.querySelector("#probe-status").textContent.startsWith("2 "));
await a.locator("#camera-mode").click();assert.equal(await a.locator("#camera-mode").getAttribute("aria-pressed"),"true");
await a.locator("#walk-input").focus();await a.keyboard.down("w");
await b.waitForFunction(()=>window.tags.includes("Dani Probe"),undefined,{timeout:10000});
await a.keyboard.up("w");
await a.locator("#probe-message").fill("Testnachricht am Eingang");await a.locator("#probe-form button").click();
await b.getByText("Testnachricht am Eingang",{exact:false}).waitFor();
await b.getByRole("button",{name:"Melden",exact:true}).click();
await b.getByText("Nachricht ans Team gemeldet.").waitFor();
await a.locator("#probe-reports").click();await a.locator("#probe-report-list").getByText("Dani Probe: Testnachricht am Eingang").waitFor();
await b.getByRole("button",{name:"Blockieren",exact:true}).click();
await b.getByText("Profil in diesem Raum blockiert.").waitFor();
assert.equal(await b.locator("#probe-log").getByText("Testnachricht am Eingang",{exact:false}).isVisible(),false);
assert.deepEqual(errors,[]);
console.log("OK: Gäste solo, Raum deaktivierbar, fremder Ursprung und Gast abgewiesen, zwei Testkonten sichtbar, Körperkamera, 360°-Vorschau, synthetischer Fotovorschlag, Chat, Melden, Adminsicht und Blockieren.");
} finally {
  await browser?.close();
  await Promise.all([mf.dispose(),off.dispose()]);
  require("node:fs").rmSync(temp,{recursive:true,force:true});
}
})().catch(err=>{console.error(err);process.exit(1);});
