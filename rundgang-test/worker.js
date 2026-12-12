import { routeTour } from "../workers/rundgang-entry.js";
export { RundgangRaum } from "../workers/rundgang-room.js";

const activeUntil = Date.parse("2026-12-15T16:00:00Z");
const reference = {
  a: {digest:"d7ae4db00368b1b65e061c9cef077cf9cdddb82bf11d59c66b38a45ab2b16cf9",id:"ac12c72d-f1ba-4ad0-820e-192da45eb669",nickname:"Testfigur 1",role:"admin"},
  b: {digest:"6db1236e328ed017d14a3f74233df61a0ab0cb407e1851ad2f43d9374c73162f",id:"b4370e8d-1d9e-491f-a671-0bcc6db87aaa",nickname:"Testfigur 2",role:"team"}
};
const selectedRoom = "cc423c7419333fe8db65f7a6";
const gamePath = "/rundgang-das-k/index.html?runde=" + selectedRoom;
const cookieName = "__Host-tracacon-stage";
const headers = {
  "Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow",
  "X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY",
  "Permissions-Policy":"camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy":"default-src 'self'; connect-src 'self' wss:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'"
};
const stop = status => new Response(null,{status,headers});
const secure = response => {
  const clean=new Response(response.body,response);
  for(const [key,value] of Object.entries(headers)) clean.headers.set(key,value);
  return clean;
};
async function identify(bearer){
  const found=/^([ab])-([a-f0-9]{64})$/.exec(bearer??"");
  if(!found || Date.now()>activeUntil)return null;
  const entry=reference[found[1]];
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(found[2]));
  const cmp=[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,"0")).join("");
  let diff=0;
  for(let i=0;i<64;i++) diff|=cmp.charCodeAt(i)^entry.digest.charCodeAt(i);
  if(diff)return null;
  return {id:entry.id,nickname:entry.nickname,role:entry.role,photoEnabled:false};
}
const gateway = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>TRACACON · Privater Rundgang-Test</title><style>body{background:#201c2b;color:#fff4db;font:18px system-ui;margin:0;padding:16vw 8vw}main{max-width:38ch}h1{font-size:clamp(36px,8vw,60px);line-height:1.04}small{color:#d8ccee}p{line-height:1.5}</style><script defer src="/einladung.js"></script></head><body><main><small>TRACACON · DAS K</small><h1>Privater Rundgang-Test</h1><p id="status" role="status">Bitte verwende deinen persönlichen Testlink.</p><p>Diese Testumgebung verwendet keine App-Konten oder Messedaten. Die Foto-Funktion ist aus.</p></main></body></html>`;
const entry = `(()=>{
  const secret=location.hash.slice(1);
  if(!secret)return;
  history.replaceState(null,"","/");
  const label=document.getElementById("status");
  label.textContent="Öffne deinen Testzugang …";
  fetch("/einladung",{method:"POST",headers:{"Content-Type":"text/plain"},body:secret}).then(async res=>{
    if(!res.ok)throw Error();
    location.replace((await res.json()).next);
  }).catch(()=>{label.textContent="Dieser Testlink ist abgelaufen oder ungültig."});
})();`;
const worker={
  async fetch(request,env){
    const u=new URL(request.url);
    const p=u.pathname;
    if(p==="/"&&request.method==="GET")return new Response(gateway,{headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
    if(p==="/einladung.js"&&request.method==="GET")return new Response(entry,{headers:{...headers,"Content-Type":"application/javascript; charset=utf-8"}});
    if(p==="/einladung"&&request.method==="POST"){
      if(request.headers.get("Origin")!==u.origin||request.headers.get("Content-Type")!=="text/plain")return stop(403);
      if(!request.body)return stop(400);
      const stream=request.body.getReader();
      let token="";
      try {
        const decoder=new TextDecoder();
        for(;;){const {done,value}=await stream.read();if(done)break;if(token.length+value.length>67){await stream.cancel();return stop(413);}token+=decoder.decode(value,{stream:true});}
        token+=decoder.decode();
      } finally {stream.releaseLock();}
      if(!await identify(token))return stop(403);
      const ttl=Math.max(0,Math.floor((activeUntil-Date.now())/1000));
      return Response.json({next:gamePath},{headers:{...headers,"Set-Cookie":cookieName+"="+token+"; Path=/; Max-Age="+ttl+"; HttpOnly; Secure; SameSite=Strict"}});
    }
    const token=(request.headers.get("Cookie")??"").split(/;\s*/).find(x=>x.startsWith(cookieName+"="))?.slice(cookieName.length+1);
    const me=await identify(token);
    if(p.startsWith("/rundgang-das-k/") && request.method==="GET"){
      if(!me)return stop(401);
      return secure(await env.ASSETS.fetch(request));
    }
    if(p==="/api/rundgang/zugang" && request.method==="GET")return me?Response.json(me,{headers}):stop(401);
    if(p!=="/api/rundgang/raum/"+selectedRoom && p!=="/api/rundgang/raum/"+selectedRoom+"/meldungen")return stop(404);
    return routeTour(request,{RUNDGANG_TEST:"1",RUNDGANG_RAUM:env.RUNDGANG_RAUM},()=>me?Response.json(me,{headers}):stop(401));
  }
};
export default worker;
