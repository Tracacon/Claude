/* eslint-disable @typescript-eslint/no-require-imports -- standalone Node test runner */
const assert=require("node:assert/strict"),path=require("node:path");
const {Miniflare,convertV4MiniflareOptions}=require("miniflare");
const {build}=require("esbuild");
require("../../public/rundgang-das-k/standnummern.v1.js");
require("../../public/rundgang-das-k/grundriss.v18.js");
const hall=globalThis.DasK;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const bundle=await build({entryPoints:[path.join(__dirname,"fixture-worker.js")],bundle:true,format:"esm",external:["cloudflare:workers"],define:{TOUR_FIXTURE_ASSETS:"{}"},write:false});
 const mf=new Miniflare((convertV4MiniflareOptions??(x=>x))({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:"2026-07-30",durableObjects:{RUNDGANG_RAUM:{className:"RundgangRaum",useSQLite:true}},bindings:{RUNDGANG_TEST:"1",ROOM_CHAT:"1",SUPABASE_SECRET_KEY:"fixture-signing-material"}}));
 const origin=(await mf.ready).origin,event="11111111-1111-4111-8111-111111111111";
 const room="/api/rundgang/raum/besucher-das-k?termin="+event,share="/api/rundgang/tauschtisch/binder?termin="+event;
 const fetch=(path,args)=>mf.dispatchFetch(origin+path,args),sockets=[];
 async function waitFor(p,predicate){
   for(let i=0;i<200;i++){const match=p.messages.findLast(predicate);if(match)return match;await sleep(25);}
   assert.fail(JSON.stringify(p.messages.slice(-12)));
 }
 async function connect(account="",priorCookie=null){
   const res=priorCookie?null:await fetch("/api/rundgang/gast",{method:"POST",headers:{Origin:origin}});
   const Cookie=priorCookie??(res.headers.get("set-cookie").split(";")[0]+(account?"; tour-fixture="+account:""));
   const result=await fetch(room,{headers:{Origin:origin,Cookie,Upgrade:"websocket"}});
   assert.equal(result.status,101);const ws=result.webSocket;ws.accept();sockets.push(ws);
   const p={ws,Cookie,messages:[],send:data=>ws.send(JSON.stringify(data))};
   ws.addEventListener("message",e=>p.messages.push(JSON.parse(e.data)));
   p.hello=await waitFor(p,m=>m.type==="hello");return p;
 }
 async function walk(p,destination){
   const nav=p.hello.stand?hall.dealerNavigation:hall;
   let current=p.hello;
   for(const target of nav.route(current,destination)){
     while(hall.distance(current,target)>.001){
       const length=hall.distance(current,target),step=Math.min(.18,length);
       current={x:current.x+(target.x-current.x)*step/length,z:current.z+(target.z-current.z)*step/length};
       await sleep(95);p.send({type:"pose",...current,heading:0,moving:true});
     }
   }
   await sleep(150);
   assert.ok(!p.messages.some(m=>m.type==="reset"),"walk accepted");
 }
 try{
   const publicPath="/de/u/Zweitkonto/binder/55555555-5555-4555-8555-555555555555";
   assert.equal((await fetch(publicPath)).headers.get("X-Frame-Options"),"DENY");
   assert.equal((await fetch("/de/u/Zweitkonto?imRundgang=1")).headers.get("X-Frame-Options"),"DENY");
   const embedded=await fetch(publicPath+"?imRundgang=1");
   assert.equal(embedded.headers.get("X-Frame-Options"),"SAMEORIGIN");
   assert.equal(embedded.headers.get("Content-Security-Policy"),"frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'");
   const a=await connect("dealer2"),b=await connect(),c=await connect();
   const s1=hall.tradeSeats[0],s2=hall.tradeSeats[1],publicId="55555555-5555-4555-8555-555555555555";
   a.send({type:"sit",seat:s1.id});await waitFor(a,m=>m.type==="seat-error"&&m.reason==="distance");
   await Promise.all([walk(a,s1.approach),walk(b,s1.approach)]);
   a.send({type:"sit",seat:s1.id});b.send({type:"sit",seat:s1.id});
   const winner=(await Promise.race([waitFor(a,m=>m.type==="seat-self"&&m.seat===s1.id).then(()=>a),waitFor(b,m=>m.type==="seat-self"&&m.seat===s1.id).then(()=>b)]));
   const loser=winner===a?b:a;
   await waitFor(loser,m=>m.type==="seat-error"&&m.reason==="occupied");
   loser.send({type:"sit",seat:s2.id});await waitFor(loser,m=>m.type==="seat-self"&&m.seat===s2.id);
   const as=a.messages.findLast(m=>m.type==="seat-self").seat;
   assert.ok(as);
   const post=(id,peer=a.hello.id,seat=as,Cookie=a.Cookie)=>fetch(share,{method:"POST",headers:{Origin:origin,Cookie,"Content-Type":"application/json"},body:JSON.stringify({id,peer,seat,nickname:"forged"})});
   assert.equal((await post("44444444-4444-4444-8444-444444444444")).status,404,"foreign public binder rejected");
   assert.equal((await post(publicId,c.hello.id)).status,409,"stale tab/peer denied");
   assert.equal((await post(publicId,a.hello.id,"trade-8")).status,409,"stale chair denied");
   assert.equal((await post(publicId)).status,200);
   const shown=await waitFor(b,m=>m.type==="seat-binder");
   assert.equal(shown.nickname,"Zweitkonto");assert.equal(shown.title,"Meine Sammlung");
   assert.ok(!c.messages.some(m=>m.type==="seat-binder"));
   a.send({type:"table-chat",text:"Tischprobe"});
   await waitFor(b,m=>m.type==="chat"&&m.text==="Tischprobe");
   assert.ok(!c.messages.some(m=>m.type==="chat"&&m.text==="Tischprobe"));
   // No client pose can move the server-side seated avatar.
   const before=c.messages.filter(m=>m.type==="peer"&&m.id===a.hello.id).length;
   a.send({type:"pose",...s2.approach,heading:0,moving:true});await sleep(150);
   assert.equal(c.messages.filter(m=>m.type==="peer"&&m.id===a.hello.id).length,before);
   b.send({type:"block",id:a.hello.id});await waitFor(b,m=>m.type==="blocked");
   await sleep(3100);assert.equal((await post(publicId)).status,200);
   assert.equal(b.messages.filter(m=>m.type==="seat-binder").length,1,"blocked recipient gets no new binder");
   a.ws.close(1000);await waitFor(c,m=>m.type==="seat-state"&&!m.taken.includes(as)&&m.taken.length===1);
   const restored=await connect("dealer2",a.Cookie);
   await waitFor(restored,m=>m.type==="hello");
   assert.ok(!restored.hello.seat,"reconnect does not restore a claimed chair");
   b.send({type:"stand-up"});await waitFor(b,m=>m.type==="seat-self"&&m.seat===null);
   await waitFor(c,m=>m.type==="seat-state"&&m.taken.length===0);
   console.log("OK: proximity, atomic collision, guest and public-only binder, stale seat/tab, private table chat, block, seated pose, release/reconnect.");
 }finally{for(const ws of sockets)try{ws.close(1000);}catch{}await mf.dispose();}
})().catch(err=>{console.error(err);process.exit(1);});
