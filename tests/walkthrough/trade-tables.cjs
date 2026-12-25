/* eslint-disable @typescript-eslint/no-require-imports -- standalone Node test runner */
const assert=require("node:assert/strict");
const path=require("node:path"),fs=require("node:fs");
const {Miniflare,convertV4MiniflareOptions}=require(process.env.TOUR_MINIFLARE||"miniflare");
const {build}=require("esbuild");
const {chromium,devices}=require("playwright");
const root=path.resolve(__dirname,"../..");
const assets={};
const types={".html":"text/html; charset=utf-8",".js":"application/javascript",".css":"text/css",".png":"image/png",".jpg":"image/jpeg",".svg":"image/svg+xml",".webp":"image/webp"};
const event="11111111-1111-4111-8111-111111111111";
const endpoint="/api/rundgang/tauschtisch/binder?termin="+event;
const publicId="55555555-5555-4555-8555-555555555555";
(async()=>{
for(const file of fs.readdirSync(path.join(root,"public/rundgang-das-k"),{recursive:true})){
  const mime=types[path.extname(file)];if(mime)assets["/rundgang-das-k/"+file]={mime,payload:fs.readFileSync(path.join(root,"public/rundgang-das-k",file)).toString("base64")};
}
const built=await build({entryPoints:[path.join(__dirname,"fixture-worker.js")],bundle:true,format:"esm",external:["cloudflare:workers"],define:{TOUR_FIXTURE_ASSETS:JSON.stringify(assets)},write:false});
const mf=new Miniflare((convertV4MiniflareOptions??(x=>x))({name:"trade-tables",https:true,modules:true,script:built.outputFiles[0].text,compatibilityDate:"2026-07-30",durableObjects:{RUNDGANG_RAUM:{className:"RundgangRaum",useSQLite:true}},bindings:{RUNDGANG_TEST:"1",ROOM_CHAT:"1",SUPABASE_SECRET_KEY:"fixture-signing-material"}}));
let browser;
try{
  const origin=(await mf.ready).origin;
  browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,args:["--no-sandbox","--ignore-certificate-errors","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--mute-audio"]});
  const contexts=await Promise.all([
    browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1280,height:840}}),
    browser.newContext({...devices["iPhone 13"],ignoreHTTPSErrors:true}),
    browser.newContext({ignoreHTTPSErrors:true,viewport:{width:900,height:650}}),
  ]);
  await contexts[0].addCookies([{name:"tour-fixture",value:"dealer2",url:origin}]);
  const pages=await Promise.all(contexts.map(c=>c.newPage())),frames=[],errors=[],packets=[[],[],[]];
  for(const [i,page] of pages.entries()){
    page.on("pageerror",e=>errors.push(String(e)));
    page.on("websocket",ws=>ws.on("framereceived",f=>{try{packets[i].push(JSON.parse(f.payload.toString()));}catch{}}));
    // Keep this test local and isolate original assets from other hosts.
    await page.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
    await page.goto(origin+"/event/rundgang");
    frames[i]=page.frameLocator("iframe");
    await frames[i].getByRole("button",{name:"Gemeinsam starten"}).click();
  }
  for(const frame of frames)await frame.getByText("3 im Rundgang",{exact:true}).waitFor({timeout:30000});
  const [a,b]=frames;
  await a.locator("#trade-controls").waitFor({state:"hidden"});
  // Confirm HTTP rejects unsigned/foreign, invalid or private binder selection.
  const share=(page,id)=>page.evaluate(async ({endpoint,id})=>(await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id,peer:"77777777-7777-4777-8777-777777777777",seat:"trade-1"})})).status,{endpoint,id});
  assert.equal(await share(pages[0],publicId),409,"cannot share while not seated");
  assert.equal(await share(pages[1],publicId),401,"guest cannot publish an existing account's binder");
  assert.equal(await share(pages[0],"66666666-6666-4666-8666-666666666666"),404,"not on public picker");
  const walkToTrade=async frame=>{
    await frame.locator("#fast-button").click();
    await frame.locator("#map-button").click();
    await frame.getByRole("button",{name:"Trade Area",exact:true}).click();
    await frame.locator("#trade-controls").waitFor({state:"visible",timeout:90000});
    // When the map route reaches Trade Area, its standard info dialog may appear.
    const panel=frame.locator("#panel");
    if(await panel.evaluate(el=>el.open))await frame.locator("#panel-close").click();
  };
  console.log("Three clients connected; routing first player");
  await walkToTrade(a);
  await a.getByRole("button",{name:/^Tisch 2 ·/}).click();
  await a.locator("#trade-sit").click();
  await a.locator("#trade-stand").waitFor({timeout:30000});
  const first=packets[0].findLast(p=>p.type==="seat-self");
  assert.ok(first.seat,"server reserved the seat");
  assert.ok(packets[2].some(p=>p.type==="peer"&&p.seat===first.seat),"remote player saw sitting");
  console.log("First seated; routing mobile player");
  await walkToTrade(b);
  await b.getByRole("button",{name:/^Tisch 2 ·/}).click();
  await b.locator("#trade-sit").click();
  await b.locator("#trade-stand").waitFor({timeout:30000});
  const second=packets[1].findLast(p=>p.type==="seat-self");
  assert.ok(second.seat&&second.seat!==first.seat,"distinct seats");
  console.log("Both seated; sharing binder");
  await a.locator("#trade-share").click();
  await a.locator("#trade-binder").waitFor();
  assert.equal(await a.locator("#trade-binder option").count(),1);
  assert.equal(await a.locator("#trade-binder").inputValue(),publicId);
  await a.getByRole("button",{name:"Am Tisch zeigen"}).click();
  const link=b.getByRole("link",{name:/Meine Sammlung ansehen/});
  await link.waitFor({timeout:10000});
  assert.equal(await link.getAttribute("href"),"/de/u/Zweitkonto/binder/"+publicId);
  await link.click();
  await b.locator(".trade-binder-frame").waitFor();
  assert.equal(await b.locator(".trade-binder-frame").getAttribute("src"),"/de/u/Zweitkonto/binder/"+publicId+"?imRundgang=1");
  await b.frameLocator(".trade-binder-frame").getByRole("heading",{name:"Shop in der App"}).waitFor();
  if(process.env.TOUR_SHOTS){fs.mkdirSync(process.env.TOUR_SHOTS,{recursive:true});await pages[1].screenshot({path:process.env.TOUR_SHOTS+"/binder-mobile.png"});}
  await b.getByRole("button",{name:"Zurück zum Tisch"}).click();
  await b.locator("#trade-stand").waitFor();
  assert.ok(!packets[2].some(p=>p.type==="seat-binder"),"outside table must not receive share");
  console.log("Binder viewer opened and closed in game");
  await a.locator("#trade-chat").click();
  await a.locator("#probe-message").fill("Hallo am virtuellen Tisch");
  await a.locator("#probe-form button").click();
  await b.getByText("Hallo am virtuellen Tisch",{exact:false}).waitFor({timeout:10000});
  assert.ok(!packets[2].some(p=>p.type==="chat"&&p.text==="Hallo am virtuellen Tisch"));
  if(process.env.TOUR_SHOTS){
    fs.mkdirSync(process.env.TOUR_SHOTS,{recursive:true});
    await a.locator("#probe-compact").click();
    await pages[0].screenshot({path:process.env.TOUR_SHOTS+"/desktop.png"});
    await pages[1].screenshot({path:process.env.TOUR_SHOTS+"/mobile.png"});
  }
  await b.locator("#trade-stand").click();
  await b.locator("#trade-sit").waitFor({timeout:10000});
  assert.equal(await b.locator("#trade-shares a").count(),0);
  await a.locator("#trade-stand").click();
  await a.locator("#trade-sit").waitFor({timeout:10000});
  assert.equal(await share(pages[0],publicId),409);
  assert.deepEqual(errors,[]);
  console.log("OK: actual room, two browser users, unique seats, table-only chat + public Binder share, no outsider delivery, standing up, mobile UI.");
}finally{await browser?.close();await mf.dispose();}
})().catch(err=>{console.error(err);process.exit(1);});
