/* global TOUR_FIXTURE_ASSETS */
import {routeTour} from "../../workers/rundgang-entry.js";
export {RundgangRaum} from "../../workers/rundgang-room.js";

const handler = {
  fetch(req,env){
    return routeTour(req,env,async inner=>{
      const path=new URL(inner.url).pathname;
      if(path==="/api/rundgang/zugang"){
        const who=/(?:^|; ?)tour-fixture=(a|b|c|member)(?:;|$)/.exec(inner.headers.get("Cookie")??"")?.[1];
        if(!who)return new Response(null,{status:401});
        if(who==="member")return new Response(null,{status:403});
        const ch=who;
        return Response.json({id:ch.repeat(8)+"-01cc-49d2-b8cc-3601186a9019",nickname:who==="a"?"Dani Probe":who==="b"?"Mika Probe":"Toni Probe",role:who==="a"?"admin":"team",photoEnabled:true});
      }
      if(path==="/rundgang-das-k/index.html"){
        const who=/(?:^|; ?)tour-fixture=(a|b|c|member)(?:;|$)/.exec(inner.headers.get("Cookie")??"")?.[1];
        if(!who)return new Response(null,{status:401});
        if(who==="member")return new Response(null,{status:403});
      }
      if(path==="/api/rundgang/figur")return Response.json({shirt:"koralle",hair:"schwarz",style:"kappe",glasses:true});
      const asset=TOUR_FIXTURE_ASSETS[path];
      if(!asset)return new Response(null,{status:404});
      return new Response(Uint8Array.from(atob(asset.payload),c=>c.charCodeAt(0)),{headers:{"Content-Type":asset.mime}});
    });
  },
};
export default handler;
