/* global TOUR_FIXTURE_ASSETS */
import {routeTour} from "../../workers/rundgang-entry.js";
export {RundgangRaum} from "../../workers/rundgang-room.js";

// Lokale Zähler mit denselben Grenzen wie der produktive Worker, ohne Cloudflare-Konto.
const limiter = max => {
  const keys = new Map();
  return { async limit({key}) {
    const next = (keys.get(key) ?? 0) + 1;
    keys.set(key,next);
    return {success:next <= max};
  } };
};
const issue = limiter(90), connect = limiter(12);

const handler = {
  fetch(req,env){
    return routeTour(req,env.TOUR_BURST ? {...env,RL_RUNDGANG_ISSUE:issue,RL_RUNDGANG_CONNECT:connect} : env,async inner=>{
      const path=new URL(inner.url).pathname;
      if(path==="/api/rundgang/zugang"){
        const who=/(?:^|; ?)tour-fixture=(a|b|c|member)(?:;|$)/.exec(inner.headers.get("Cookie")??"")?.[1];
        if(!who)return new Response(null,{status:401});
        if(who==="member")return new Response(null,{status:403});
        const ch=who;
        return Response.json({id:ch.repeat(8)+"-01cc-49d2-b8cc-3601186a9019",nickname:who==="a"?"Dani Probe":who==="b"?"Mika Probe":"Toni Probe",role:who==="a"?"admin":"team",photoEnabled:true});
      }
      if (path === "/event") return new Response('<a href="/event/rundgang">Messe in 3D erkunden</a>',{headers:{"Content-Type":"text/html"}});
      if (path === "/event/rundgang") return new Response('<meta name="viewport" content="width=device-width, initial-scale=1"><iframe title="Gemeinsamer 3D-Rundgang" src="/rundgang-das-k/index.html" style="width:100%;height:90vh;border:0"></iframe>',{headers:{"Content-Type":"text/html"}});
      if(path==="/api/rundgang/figur")return Response.json({shirt:"koralle",hair:"schwarz",style:"kappe",glasses:true});
      const asset=TOUR_FIXTURE_ASSETS[path];
      if(!asset)return new Response(null,{status:404});
      return new Response(Uint8Array.from(atob(asset.payload),c=>c.charCodeAt(0)),{headers:{"Content-Type":asset.mime}});
    });
  },
};
export default handler;
