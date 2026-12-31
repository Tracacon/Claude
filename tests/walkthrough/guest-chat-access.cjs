/* eslint-disable @typescript-eslint/no-require-imports -- standalone Worker test */
const assert=require("node:assert/strict");
const {Miniflare,convertV4MiniflareOptions}=require("miniflare");
const {build}=require("esbuild");
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
(async()=>{
  const bundle=await build({entryPoints:[require("node:path").join(__dirname,"fixture-worker.js")],bundle:true,format:"esm",external:["cloudflare:workers"],define:{TOUR_FIXTURE_ASSETS:"{}"},write:false});
  const mf=new Miniflare((convertV4MiniflareOptions??(x=>x))({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:"2026-07-30",durableObjects:{RUNDGANG_RAUM:{className:"RundgangRaum",useSQLite:true}},bindings:{RUNDGANG_TEST:"1",ROOM_CHAT:"1",SUPABASE_SECRET_KEY:"fixture-signing-material"}}));
  const origin=(await mf.ready).origin,event="11111111-1111-4111-8111-111111111111";
  const room="/api/rundgang/raum/besucher-das-k?termin="+event, sockets=[];
  const request=(path,init)=>mf.dispatchFetch(origin+path,init);
  async function waitFor(p,test){for(let i=0;i<100;i++){const m=p.messages.find(test);if(m)return m;await pause(25);}assert.fail("missing message: "+JSON.stringify(p.messages.slice(-5)));}
  async function join(account=""){
    const iss=await request("/api/rundgang/gast",{method:"POST",headers:{Origin:origin}});
    assert.equal(iss.status,200);
    const cookie=iss.headers.get("set-cookie").split(";")[0]+(account?"; tour-fixture="+account:"");
    const result=await request(room,{headers:{Cookie:cookie,Origin:origin,Upgrade:"websocket","X-Tour-Chat":"1","X-Tour-Account":"forged"}});
    assert.equal(result.status,101);const ws=result.webSocket;ws.accept();sockets.push(ws);
    const p={ws,messages:[]};ws.addEventListener("message",e=>p.messages.push(JSON.parse(e.data)));
    p.hello=await waitFor(p,m=>m.type==="hello");return p;
  }
  try{
    const guest=await join(),pending=await join("pending"),a=await join("a"),b=await join("member");
    assert.equal(guest.hello.chatAllowed,false);
    assert.equal(pending.hello.chatAllowed,false);
    assert.equal(a.hello.chatAllowed,true);assert.equal(b.hello.chatAllowed,true);
    await waitFor(guest,m=>m.type==="count"&&m.count===4);
    await pause(1900);
    for(const p of [guest,pending])p.ws.send(JSON.stringify({type:"chat",text:"guest injection attempt",chatAllowed:true}));
    a.ws.send(JSON.stringify({type:"chat",text:"account-only room message"}));
    await waitFor(b,m=>m.type==="chat"&&m.text==="account-only room message");
    await pause(350);
    for(const p of [guest,pending])assert.equal(p.messages.filter(m=>m.type==="chat").length,0,"guest never receives text");
    assert.ok(![...a.messages,...b.messages].some(m=>m.type==="chat"&&m.text==="guest injection attempt"));
    const move={type:"pose",x:guest.hello.x,z:guest.hello.z,heading:1,moving:false,avatar:{shirt:"koralle",hair:"blond",style:"kappe",glasses:true}};
    guest.ws.send(JSON.stringify(move));
    await waitFor(b,m=>m.type==="peer"&&m.id===guest.hello.id&&m.avatar.shirt==="koralle");
    for(const who of ["","pending"]){
      const headers={Origin:origin,"Content-Type":"application/json",...(who?{Cookie:"tour-fixture="+who}:{})};
      const disallowed=await request("/api/rundgang/figur-konto?termin="+event,{method:"POST",headers,body:JSON.stringify({avatar:{shirt:"koralle"},picture:null})});
      assert.equal(disallowed.status,401);
    }
    console.log("OK: Gäste und unbestätigte Konten gemeinsam spielbar; manipulierte Chat-Felder wirkungslos; Chat nur zwischen bestätigten Konten; Figuren-Konto gesperrt.");
  }finally{for(const ws of sockets)try{ws.close(1000);}catch{} await mf.dispose();}
})().catch(err=>{console.error(err);process.exit(1);});
