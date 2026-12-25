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
const settings={https: true,modules:true,script:built.outputFiles[0].text,compatibilityDate:"2026-07-30",durableObjects:{RUNDGANG_RAUM:{className:"RundgangRaum",useSQLite:true}}};
const mf=new Miniflare((convertV4MiniflareOptions??(x=>x))({...settings,name:"tour-on",bindings:{RUNDGANG_TEST:"1",ROOM_CHAT:"1",SUPABASE_SECRET_KEY:"fixture-signing-material"}}));
const off=new Miniflare((convertV4MiniflareOptions??(x=>x))({...settings,name:"tour-off",bindings:{}}));
const burst = new Miniflare((convertV4MiniflareOptions??(x=>x))({...settings,name:"tour-burst",bindings:{RUNDGANG_TEST:"1",ROOM_CHAT:"1",SUPABASE_SECRET_KEY:"fixture-signing-material",TOUR_BURST:"1"}}));
let browser;
try{
const origin=(await mf.ready).origin;
const offAddr=(await off.ready).origin;
const room="/api/rundgang/raum/besucher-das-k", guest="/api/rundgang/gast";
assert.equal((await off.dispatchFetch(offAddr+room)).status,404);
assert.equal((await mf.dispatchFetch(origin+room,{headers:{Origin:"https://anders.example"}})).status,403);
assert.equal((await mf.dispatchFetch(origin+room,{headers:{Origin:origin}})).status,426);
assert.equal((await mf.dispatchFetch(origin+guest,{method:"POST",headers:{Origin:"https://anders.example"}})).status,403);
assert.equal((await mf.dispatchFetch(origin+room+"/meldungen",{headers:{Cookie:"tour-fixture=b"}})).status,403);
assert.equal((await mf.dispatchFetch(origin+room+"/meldungen")).status,401);
const issued=await mf.dispatchFetch(origin+guest,{method:"POST",headers:{Origin:origin}});
assert.equal(issued.status,200);
const cookie=issued.headers.get("set-cookie");
assert.match(cookie,/Secure; HttpOnly; SameSite=Strict/);
const invalid=cookie.split(";")[0].replace(/[a-f]$/,c=>c==="a"?"b":"a")+"0";
const verify=await mf.dispatchFetch(origin+guest,{method:"POST",headers:{Origin:origin,Cookie:invalid}});
assert.notEqual((await verify.json()).id,(await issued.json()).id);
// Alle 64 Plätze bekommen im gleichen Netz ein Cookie und einen eigenen WebSocket.
const burstOrigin=(await burst.ready).origin;
const shared={"CF-Connecting-IP":"192.0.2.1",Origin:burstOrigin};
async function issueFromSharedNetwork(cookie){
  return burst.dispatchFetch(burstOrigin+guest,{method:"POST",headers:{...shared,...(cookie?{Cookie:cookie}:{})}});
}
async function connectFromSharedNetwork(cookie){
  return burst.dispatchFetch(burstOrigin+room,{headers:{...shared,Cookie:cookie,Upgrade:"websocket"}});
}
const burstGuests=await Promise.all(Array.from({length:64},()=>issueFromSharedNetwork()));
const cookies=burstGuests.map(r=>{
  assert.equal(r.status,200);
  return r.headers.get("set-cookie").split(";")[0];
});
const sockets=[];
for(const cookie of cookies){
  const res=await connectFromSharedNetwork(cookie);
  assert.equal(res.status,101);
  res.webSocket.accept();
  res.webSocket.addEventListener("message",()=>{});
  sockets.push(res.webSocket);
}
const extras=await Promise.all(Array.from({length:26},()=>issueFromSharedNetwork()));
assert.ok(extras.every(r=>r.status===200));
assert.equal((await issueFromSharedNetwork()).status,429);
const capacity=await connectFromSharedNetwork(extras[0].headers.get("set-cookie").split(";")[0]);
assert.equal(capacity.status,409);
assert.equal((await issueFromSharedNetwork(cookies[0])).status,200);
for(let attempt=0;attempt<11;attempt++){
  const reconnected=await connectFromSharedNetwork(cookies[0]);
  assert.equal(reconnected.status,101,"verified guest reconnects while IP budget is exhausted");
  reconnected.webSocket.accept();
  reconnected.webSocket.addEventListener("message",()=>{});
  sockets.push(reconnected.webSocket);
}
assert.equal((await connectFromSharedNetwork(cookies[0])).status,429);
for(const ws of sockets) { try{ws.close(1000);}catch{/* replaced */} }
console.log("OK: 64 Gäste aus demselben Netz, getrennte Ausgabe-/Verbindungsgrenzen und Wiederbeitritt bei vollem Raum.");
browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined,args:["--no-sandbox","--ignore-certificate-errors","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
const aCtx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1280,height:840}}),bCtx=await browser.newContext({...devices["iPhone 13"],ignoreHTTPSErrors:true}),cCtx=await browser.newContext({ignoreHTTPSErrors:true});
await aCtx.addCookies([{name:"tour-fixture",value:"a",url:origin}]);
await bCtx.addCookies([{name:"tour-fixture",value:"member",url:origin}]);
const pages=await Promise.all([aCtx,bCtx,cCtx].map(c=>c.newPage())), errors=[], incoming=[[],[],[]];
async function start(p, withAvatar=false){
  await p.goto(origin+"/event");
  await p.getByRole("link",{name:"Messe in 3D erkunden"}).click();
  const game=p.frameLocator("iframe");
  if(withAvatar){
    await game.getByRole("button",{name:/Meine Figur|Figur ändern/}).click();
    const dialog=game.getByRole("dialog",{name:"Meine Legetrick-Figur"});
    if(!(await dialog.locator("#avatar-manual").evaluate(el=>el.open)))await dialog.getByText("Figuren-Baukasten · Weitere Möglichkeiten",{exact:true}).click();
    await dialog.getByRole("button",{name:"Outfit",exact:true}).click();
    await dialog.getByLabel("Oberteil",{exact:true}).selectOption("koralle");
    await dialog.getByRole("button",{name:"Kopf",exact:true}).click();
    await dialog.getByLabel("Haarfarbe").selectOption("schwarz");
    await dialog.getByLabel("Frisur").selectOption("kappe");
    await dialog.getByRole("button",{name:"Extras",exact:true}).click();
    await dialog.getByRole("checkbox",{name:"Brille"}).check();
    await dialog.getByRole("button",{name:"Figur übernehmen"}).click();
  }else await game.getByRole("button",{name:"Gemeinsam starten"}).click();
  return game;
}
for(const [i,p] of pages.entries()){
  p.on("pageerror",e=>errors.push(String(e)));
  p.on("websocket",ws=>ws.on("framereceived",f=>{
    try{incoming[i].push(JSON.parse(f.payload.toString()));}catch{/* irrelevant frame */}
  }));
}
const [a,b,c]=await Promise.all(pages.map((page,i)=>start(page,i===1)));
const population=game=>game.getByText("3 im Rundgang",{exact:true});
for(const game of [a,b,c])await population(game).waitFor();
const avatarName=(await b.locator("#probe-own-name").textContent()).slice("Du bist ".length);
for(const i of [0,2]){
  const deadline=Date.now()+5000;
  let received;
  while(Date.now()<deadline&&!received){
    received=incoming[i].find(p=>p.type==="peer"&&p.name===avatarName&&p.avatar?.shirt==="koralle");
    if(!received) await pages[i].waitForTimeout(70);
  }
  assert.deepEqual(Object.fromEntries(["shirt","hair","style","skin","glasses","hat"].map(key=>[key,received?.avatar?.[key]])),{shirt:"koralle",hair:"schwarz",style:"kappe",skin:"sand",glasses:true,hat:"cap"},
    "beide anderen Teilnehmer erhalten nur die bestätigten Figurenmerkmale");
}
const nickname=(await a.locator("#probe-own-name").textContent()).slice("Du bist ".length);
assert.match(nickname,/^Gast [A-F0-9]{6}$/);
await a.locator("#walk-input").focus();await pages[0].keyboard.down("w");
await pages[0].waitForTimeout(1400);await pages[0].keyboard.up("w");
await pages[0].waitForTimeout(400);
for(const i of [1,2]){
 const subject=incoming[i].filter(p=>p.type==="peer"&&p.name===nickname);
 assert.ok(new Set(subject.map(p=>p.z.toFixed(3))).size>=4,"both peers observe motion");
}
// Händlerstände: alle 43 Stände stehen in der Karte; mit Daten aus der App tragen sie den Händlernamen.
await c.locator("#map-button").click();
await c.locator("#route-map").waitFor();
assert.equal(await c.locator(".stand-map-stop").count(),43);
assert.equal(await c.getByRole("button",{name:"Stand 12",exact:true}).count(),1,"Stand ohne Daten bleibt neutral");
// Ein Klick auf den Stand führt hin und öffnet das Infofenster mit Logo, Charakter und dem Weg in den Shop.
await c.getByRole("button",{name:"Stand 1 · Game-Shop"}).click();
await c.locator("#fast-button").click();
await c.getByRole("heading",{name:"Game-Shop"}).waitFor({timeout:60000});
assert.equal(await c.locator("#panel-kicker").textContent(),"Händlerstand 1 · 7 Tische");
assert.match(await c.locator(".panel-copy").textContent(),/seine 12 Angebote/);
await c.locator(".stand-figure").waitFor();
assert.ok(await c.locator(".stand-logo").evaluate(el=>el.complete&&el.naturalWidth>0&&el.src.endsWith("b=logo")),"Ersatzlogo wird geladen, wenn das erste fehlt");
const shopLink=c.getByRole("link",{name:"Shop in der App öffnen"});
assert.equal(await shopLink.getAttribute("href"),"/de/u/Game%20Shop?rundgang=11111111-1111-4111-8111-111111111111&tab=inserate");
assert.equal(await shopLink.getAttribute("target"),"_top");
await c.locator("#panel-close").click();
assert.equal(await c.locator("#interact").textContent(),"EStand 1 · Game-Shop ansehen");
// Konto ohne Inserate führt ins Händlerprofil; die Tischzahl stimmt mit dem Ausstellerplan überein.
const stand30=await pages[2].frames()[1].evaluate(()=>{const s=Staende.stations.find(s=>s.stand.number===30).stand;return [Staende.tables(s),Staende.shopLink(s).label,Staende.shopLink(s).href];});
assert.deepEqual(stand30,["3 Tische","Händlerprofil öffnen","/de/u/Doca?rundgang=11111111-1111-4111-8111-111111111111"]);
const hasWebGL = await b.locator("#walk-view").isVisible();
if(hasWebGL){
  await b.locator("#camera-mode").click();
  assert.equal(await b.locator("#camera-mode").getAttribute("aria-pressed"),"true");
}else {
  assert.ok(await b.locator("#scene").isVisible(),"without WebGL the 2D floor plan remains playable");
}
await b.locator("#map-button").click();
await b.locator("#route-map").waitFor();
await b.locator("#panel-close").click();
// Handy: Der zugeklappte Chat liegt durchsichtig über dem Bild und lässt Steuerung und Umsehen frei.
const openChat=async game=>{if(await game.locator("#probe-compact").getAttribute("aria-expanded")==="false")await game.locator("#probe-compact").click();};
assert.equal(await b.locator("#probe-compact").getAttribute("aria-expanded"),"false");
assert.equal(await b.locator("#probe-chat").evaluate(el=>getComputedStyle(el).pointerEvents),"none");
assert.equal(await b.locator("#probe-chat").evaluate(el=>getComputedStyle(el).backgroundColor),"rgba(0, 0, 0, 0)");
for(const id of ["#movement-pad [data-direction=up]","#movement-pad [data-direction=right]","#camera-mode","#fast-button","#zoom-button","#map-button"]){
  assert.ok(await b.locator(id).evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),id+" bleibt antippbar");
}
assert.ok(await b.locator("#probe-log").evaluate(el=>{const r=el.parentElement.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height*.7);return !hit.closest("#probe-chat");}),"Chatfläche lässt Berührungen durch");
// Die Seite scrollt im Rundgang weder im Spiel noch in der App dahinter.
assert.ok(await b.locator("html").evaluate(el=>el.scrollHeight<=el.clientHeight+1&&getComputedStyle(el).overflowY==="hidden"),"Spiel scrollt nicht");
// Der Knopf „Chat“ blendet den Chat ganz aus und wieder ein; „Karte öffnen“ unter dem Spiel ist weg.
await b.locator("#probe-toggle").click();
assert.equal(await b.locator("#probe-toggle").getAttribute("aria-pressed"),"false");
assert.ok(!(await b.locator("#probe-log").isVisible())&&!(await b.locator("#probe-compact").isVisible()),"Chat ausgeblendet");
await b.locator("#probe-toggle").click();
assert.ok(await b.locator("#probe-compact").isVisible(),"Chat wieder da");
if(process.env.TOUR_SHOTS)await pages[1].screenshot({path:process.env.TOUR_SHOTS+"/handy.png"});
assert.ok(!(await b.locator("#guide").isVisible()));
assert.ok(await b.locator(".notebook").evaluate(el=>el.getBoundingClientRect().height<=64),"Zettel unter dem Spiel ist schmal");
await openChat(b);
await b.getByRole("button",{name:nickname+" im Raumchat ansprechen"}).click();
assert.equal(await b.locator("#probe-message").inputValue(),"@"+nickname+" ");
await b.locator("#probe-message").fill("@"+nickname+" Hallo im DAS K");
await b.locator("#probe-form button").click();
await a.getByText("Hallo im DAS K",{exact:false}).waitFor();
assert.ok(!(await c.locator("#probe-compact").isVisible()),"Gast hat keinen Chat");
assert.ok(!incoming[2].some(p=>p.type==="chat"),"Gast erhält keinen Chattext");
assert.match(await a.locator("#probe-log b").first().evaluate(el=>el.style.color),/^hsl|^rgb/);
await openChat(a);
await a.getByRole("button",{name:"Melden",exact:true}).click();
await a.getByText("Nachricht ans Team gemeldet.").waitFor();
await a.locator("#probe-reports").click();
await a.locator("#probe-report-list").getByText("Hallo im DAS K",{exact:false}).waitFor();
const own=await aCtx.newPage();
const latest=await start(own);
for(const game of [latest,b,c])await population(game).waitFor();
await a.getByText("Der Rundgang ist in einem anderen Tab geöffnet.").waitFor();
// App-Profil verlässt den Rahmen, danach geht es ohne Startklick an derselben Stelle weiter.
const before = incoming[0].filter(p=>p.type==="peer" && /^Gast/.test(p.name)).length;
assert.ok(before>0);
await c.locator("#interact").click();
await c.getByRole("link",{name:"Shop in der App öffnen"}).click();
await pages[2].getByRole("heading",{name:"Shop in der App"}).waitFor();
await pages[2].getByRole("link",{name:"Zurück in den 3D-Rundgang"}).click();
await c.locator("#play-screen").waitFor();
await c.locator("#interact").getByText("Stand 1 · Game-Shop ansehen",{exact:true}).waitFor();

// Ein echter Händler-Account übernimmt seine hochgeladene Figur und verdrängt das Offline-Duplikat.
const dealerCtx=await browser.newContext({...devices["iPhone 13"],ignoreHTTPSErrors:true});
await dealerCtx.addCookies([{name:"tour-fixture",value:"dealer",url:origin}]);
const dealer=await dealerCtx.newPage();
const dealerMessages=[];
dealer.on("websocket",ws=>ws.on("framereceived",f=>{
  try{dealerMessages.push(JSON.parse(f.payload.toString()));}catch{/* irrelevant */}
}));
const offline = () => pages[2].frames()[1].evaluate(()=>Staende.actors().find(a=>a.stand===9)??null);
assert.ok(await offline());
await dealer.goto(origin+"/event/rundgang");
const d=dealer.frameLocator("iframe");
await d.getByRole("button",{name:/Meine Figur|Figur ändern/}).click();
const dialog=d.getByRole("dialog",{name:"Meine Legetrick-Figur"});
await dialog.getByText("Figuren-Baukasten · Weitere Möglichkeiten",{exact:true}).click();
await dialog.getByRole("button",{name:"Fertige Legetrick-Figur hochladen"}).waitFor();
const png=await dealer.frames()[1].evaluate(()=>{
  const canvas=document.createElement("canvas");canvas.width=95;canvas.height=120;
  const g=canvas.getContext("2d");g.fillStyle="#a83778";g.fillRect(20,15,50,90);
  return canvas.toDataURL("image/png").split(",")[1];
});
await dialog.locator('input[accept="image/png,image/webp,image/jpeg"]').setInputFiles({
  name:"Fertige-Figur.png",mimeType:"image/png",buffer:Buffer.from(png,"base64"),
});
await dialog.getByText("Fertige Figur in der Vorschau.",{exact:false}).waitFor();
assert.match(await dialog.locator("#avatar-share-hint").innerText(),/für andere sichtbar/);
await dialog.getByRole("button",{name:"Figur übernehmen"}).click();
await dialog.waitFor({state:"hidden"});
await d.getByText("Du bist Schwaben TCG",{exact:true}).waitFor({state:"attached"});
const hello=dealerMessages.find(p=>p.type==="hello");
assert.equal(hello.stand,9);
assert.match(hello.picture,/^\/api\/rundgang\/figurbild\//);
assert.equal((await mf.dispatchFetch(origin+hello.picture)).headers.get("content-type"),"image/webp");
assert.equal(await offline(),null);
const grey=await dealer.frames()[1].evaluate(({x,z})=>[Boolean(DasK.restrictedAt(x,z)),DasK.canStand(x,z),DasK.dealerNavigation.canStand(x,z)],hello);
assert.deepEqual(grey,[true,false,true]);
await d.locator("#probe-compact").click();
await d.getByRole("button",{name:"Zum Start"}).click();
for(let i=0;i<60&&!(await offline());i++)await pages[2].waitForTimeout(100);
assert.equal((await offline())?.picture,hello.picture,"Dieselbe Figur kehrt nach dem Verlassen zum Stand zurück");
assert.deepEqual(errors,[]);
console.log("OK: App-Einstieg, Bewegung, Raumchat, Händlerfigur, Standzugang und Rückkehr vom Profil. Kamera: "+(hasWebGL?"WebGL geprüft":"2D-Fallback geprüft"));
} finally {
  await browser?.close();
  await Promise.all([mf.dispose(),off.dispose(),burst.dispose()]);
  require("node:fs").rmSync(temp,{recursive:true,force:true});
}
})().catch(err=>{console.error(err);process.exit(1);});
