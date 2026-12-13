/* eslint-disable @typescript-eslint/no-require-imports -- standalone Node test runner */
const assert=require("node:assert/strict");
const {Miniflare,convertV4MiniflareOptions}=require("miniflare");
const {build}=require("esbuild");
const sharp=require("sharp");
require("../../public/rundgang-das-k/grundriss.v18.js");

(async()=>{
  const bundle=await build({entryPoints:[require("node:path").join(__dirname,"fixture-worker.js")],bundle:true,format:"esm",
    external:["cloudflare:workers"],define:{TOUR_FIXTURE_ASSETS:"{}"},write:false});
  const mf=new Miniflare((convertV4MiniflareOptions??(x=>x))({modules:true,script:bundle.outputFiles[0].text,
    compatibilityDate:"2026-07-30",durableObjects:{RUNDGANG_RAUM:{className:"RundgangRaum",useSQLite:true}},
    bindings:{RUNDGANG_TEST:"1",ROOM_CHAT:"1",SUPABASE_SECRET_KEY:"fixture-signing-material"}}));
  const origin=(await mf.ready).origin;
  const event="11111111-1111-4111-8111-111111111111";
  const room="/api/rundgang/raum/besucher-das-k?termin="+event, avatar="/api/rundgang/figur-konto?termin="+event;
  const dealer={Cookie:"tour-fixture=dealer",Origin:origin};
  const get=(path,args)=>mf.dispatchFetch(origin+path,args);
  const sockets=[];
  async function connect(account="",resume=false){
    const res=await get("/api/rundgang/gast",{method:"POST",headers:{Origin:origin}});
    const Cookie=res.headers.get("set-cookie").split(";")[0]+(account?"; tour-fixture="+account:"");
    const client=async again=>{
      const response=await get(room+(again?"&weiter=1":"")+"&stand=9",{
        headers:{Upgrade:"websocket",Origin:origin,Cookie,"X-Tour-Stand":"9"},
      });
      assert.equal(response.status,101);
      const ws=response.webSocket, messages=[];
      ws.accept();sockets.push(ws);
      ws.addEventListener("message",e=>messages.push(JSON.parse(e.data)));
      return {ws,messages,client};
    };
    return client(resume);
  }
  async function waitFor(messages,predicate){
    for(let i=0;i<100;i++){
      const matched=messages.find(predicate);
      if(matched)return matched;
      await new Promise(resolve=>setTimeout(resolve,30));
    }
    assert.fail(JSON.stringify(messages.slice(-8)));
  }
  try{
    const watcher=await connect();
    const guest=await waitFor(watcher.messages,p=>p.type==="hello");
    assert.equal(guest.stand,null,"no client-provided stand grants entry");
    const art=await sharp({create:{width:80,height:120,channels:4,background:{r:220,g:80,b:90,alpha:1}}}).webp().toBuffer();
    const body=JSON.stringify({avatar:{shirt:"koralle"},picture:art.toString("base64")});
    const save=headers=>get(avatar,{method:"POST",headers:{...headers,"Content-Type":"application/json"},body});
    assert.equal((await save({Origin:origin})).status,401);
    assert.equal((await save({...dealer,Origin:"https://another.example"})).status,403);
    const uploaded=await save(dealer);
    assert.equal(uploaded.status,200);
    const {picture}=await uploaded.json();
    assert.equal((await get(picture)).headers.get("Content-Type"),"image/webp");
    const offline=async()=>await (await get("/api/rundgang/standfiguren?termin="+event)).json();
    assert.equal((await offline()).figuren.find(v=>v.stand===9).picture,picture);
    const d=await connect("dealer");
    const actor=await waitFor(d.messages,p=>p.type==="hello");
    assert.equal(actor.stand,9);
    assert.equal(actor.picture,picture);
    assert.equal(globalThis.DasK.canStand(actor.x,actor.z),false);
    assert.equal(globalThis.DasK.dealerNavigation.canStand(actor.x,actor.z),true);
    await waitFor(watcher.messages,p=>p.type==="stand-online"&&p.online&&p.stand===9);
    const nav=globalThis.DasK.dealerNavigation;
    const step=[.14,-.14].flatMap(a=>[nav.movePoint(actor,a,0),nav.movePoint(actor,0,a)]).find(p=>globalThis.DasK.distance(actor,p)>.085);
    assert.ok(step);
    await new Promise(r=>setTimeout(r,140));
    d.ws.send(JSON.stringify({type:"pose",...step,heading:1,moving:true}));
    await waitFor(watcher.messages,p=>p.type==="peer" && p.stand===9 && p.x===step.x&&p.z===step.z);
    d.ws.send(JSON.stringify({type:"profile"}));
    await waitFor(d.messages,p=>p.type==="profile-saved");
    d.ws.close(1000);
    await waitFor(watcher.messages,p=>p.type==="stand-online"&&!p.online&&p.stand===9);
    assert.equal((await offline()).figuren.find(v=>v.stand===9).picture,picture);
    const resumed=await d.client(true);
    const restored=await waitFor(resumed.messages,p=>p.type==="hello");
    assert.deepEqual([restored.x,restored.z,restored.heading],[step.x,step.z,1]);
    const fresh=await d.client(false);
    const next=await waitFor(fresh.messages,p=>p.type==="hello");
    assert.deepEqual([next.x,next.z],[actor.x,actor.z]);
    const removed=await get(avatar,{method:"POST",headers:{...dealer,"Content-Type":"application/json"},
      body:JSON.stringify({avatar:{shirt:"violett"},picture:null})});
    assert.equal(removed.status,200);
    assert.equal((await get(picture)).status,404);
    console.log("OK: geschützter Händlerzugang, Figur-Upload, Stand-Spawn, graue Wege, Standfigur nach Verlassen, Profilrückkehr und Löschung.");
  } finally {for(const ws of sockets)try{ws.close(1000);}catch{/* bereits geschlossen */}await mf.dispose();}
})().catch(err=>{console.error(err);process.exit(1);});
