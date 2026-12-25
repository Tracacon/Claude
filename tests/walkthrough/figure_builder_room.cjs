/* eslint-disable @typescript-eslint/no-require-imports -- standalone Node test runner */
const assert=require("node:assert/strict");
const {Miniflare,convertV4MiniflareOptions}=require(process.env.TOUR_MINIFLARE||"miniflare");
const {build}=require("esbuild");
const path=require("node:path");
(async()=>{
  const bundle=await build({entryPoints:[path.join(__dirname,"fixture-worker.js")],bundle:true,format:"esm",external:["cloudflare:workers"],
    define:{TOUR_FIXTURE_ASSETS:"{}"},write:false});
  const mf=new Miniflare((convertV4MiniflareOptions??(x=>x))({https:true,modules:true,script:bundle.outputFiles[0].text,compatibilityDate:"2026-07-30",
    durableObjects:{RUNDGANG_RAUM:{className:"RundgangRaum",useSQLite:true}},
    bindings:{RUNDGANG_TEST:"1",ROOM_CHAT:"1",SUPABASE_SECRET_KEY:"fixture-signing-material"}}));
  const sockets=[];
  try{
    const origin=(await mf.ready).origin;
    async function guest(){
      const issue=await mf.dispatchFetch(origin+"/api/rundgang/gast",{method:"POST",headers:{Origin:origin}});
      assert.equal(issue.status,200);
      const cookie=issue.headers.get("set-cookie").split(";")[0];
      const result=await mf.dispatchFetch(origin+"/api/rundgang/raum/besucher-das-k",
        {headers:{Cookie:cookie,Origin:origin,Upgrade:"websocket"}});
      assert.equal(result.status,101);const ws=result.webSocket;sockets.push(ws);
      const received=[];ws.addEventListener("message",e=>received.push(JSON.parse(e.data)));ws.accept();
      return {ws,received};
    }
    const a=await guest(),b=await guest();
    async function wait(fn){const start=Date.now();while(!fn()){if(Date.now()-start>5000)throw Error("Room timeout");await new Promise(r=>setTimeout(r,25));}return fn();}
    const hello=await wait(()=>a.received.find(p=>p.type==="hello"));
    await new Promise(r=>setTimeout(r,100));
    const input={shirt:"koralle",hair:"blond",style:"lang",skin:"warm",hat:"hasenohren",height:"gross",top:"hoodie",pattern:"herz",pants:"shorts",shoes:"clown",accessory:"fluegel",glasses:true,hatColor:"rosa",pantsColor:"blau",shoesColor:"gelb",name:"no custom free text",unknown:{a:1}};
    a.ws.send(JSON.stringify({type:"pose",x:hello.x,z:hello.z,heading:hello.heading,moving:false,avatar:input}));
    const peer=await wait(()=>b.received.find(p=>p.type==="peer"&&p.id===hello.id&&p.avatar?.hat==="hasenohren"));
    for(const [key,value] of Object.entries(input))if(key!=="name"&&key!=="unknown")assert.equal(peer.avatar[key],value,key);
    assert.ok(!("name" in peer.avatar)&&!("unknown" in peer.avatar));
    await new Promise(r=>setTimeout(r,100));
    a.ws.send(JSON.stringify({type:"pose",x:hello.x,z:hello.z,heading:hello.heading,moving:false,avatar:{hat:"<img>",height:999,skin:"custom",top:{wrong:true}}}));
    const safe=await wait(()=>b.received.find(p=>p.type==="peer"&&p.id===hello.id&&p.avatar?.hat==="ohne"&&p.avatar?.height==="normal"));
    assert.equal(safe.avatar.top,"jacke");assert.equal(safe.avatar.skin,"sand");
    console.log("OK: guest modular avatar replicated to peer; invalid values and arbitrary text discarded.");
  }finally{for(const socket of sockets)try{socket.close(1000);}catch{/* closed */}await mf.dispose();}
})().catch(error=>{console.error(error);process.exitCode=1;});
