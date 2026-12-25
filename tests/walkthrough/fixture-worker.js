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
      if(path==="/api/rundgang/spieler"){
        const who=/(?:^|; ?)tour-fixture=(dealer2?)(?:;|$)/.exec(inner.headers.get("Cookie")??"")?.[1];
        if(!who)return new Response(null,{status:401});
        if(who==="dealer2")return Response.json({id:"33333333-3333-4333-8333-333333333333",nickname:"Zweitkonto",name:null,stand:null});
        return Response.json({id:"22222222-2222-4222-8222-222222222222",nickname:"Schwaben",name:"Schwaben TCG",stand:9});
      }
      if(path==="/api/rundgang/tauschtisch/binder"){
        const who=/(?:^|; ?)tour-fixture=(dealer2?)(?:;|$)/.exec(inner.headers.get("Cookie")??"")?.[1];
        if(!who)return new Response(null,{status:401});
        const isDealer=who==="dealer";
        return Response.json({user:isDealer?"22222222-2222-4222-8222-222222222222":"33333333-3333-4333-8333-333333333333",
          nickname:isDealer?"Schwaben":"Zweitkonto",binders:isDealer?[{id:"44444444-4444-4444-8444-444444444444",name:"Öffentlicher Tauschbinder"}]:[{id:"55555555-5555-4555-8555-555555555555",name:"Meine Sammlung"}]});
      }
      if (path === "/event") return new Response('<a href="/event/rundgang">Messe in 3D erkunden</a>',{headers:{"Content-Type":"text/html"}});
      if (path === "/event/rundgang") return new Response('<meta name="viewport" content="width=device-width, initial-scale=1"><iframe title="Gemeinsamer 3D-Rundgang" src="/rundgang-das-k/index.html?termin=11111111-1111-4111-8111-111111111111&sprache=de" style="width:100%;height:90vh;border:0"></iframe>',{headers:{"Content-Type":"text/html"}});
      // Händlerstände wie aus der App: Stand 33 mit Shop, Logo und Charakter, Stand 19 ohne Konto, Stand 30 mit Konto ohne Inserate.
      if(path==="/api/rundgang/staende"){
        if(new URL(inner.url).searchParams.get("termin")!=="11111111-1111-4111-8111-111111111111")return new Response(null,{status:404});
        return Response.json({staende:[
          {nr:9,name:"Schwaben TCG",tische:6,logos:[],figur:null,shop:{nickname:"Schwaben",name:"Schwaben TCG",angebote:0}},
          {nr:33,name:"Game-Shop",tische:7,logos:["/api/rundgang/standbild?b=fehlt","/api/rundgang/standbild?b=logo"],figur:"/api/rundgang/standbild?b=figur",shop:{nickname:"Game Shop",name:"Game-Shop",angebote:12}},
          {nr:19,name:"7-Eleven Games",tische:6,logos:[],figur:null,shop:null},
          {nr:30,name:"Pokémago & DOCA CARDS",tische:3,logos:[],figur:null,shop:{nickname:"Doca",name:null,angebote:0}},
        ]});
      }
      if(path==="/api/rundgang/standbild"){
        const picture=TOUR_FIXTURE_ASSETS["/rundgang-das-k/assets/dani.webp"];
        if(new URL(inner.url).searchParams.get("b")==="fehlt"||!picture)return new Response(null,{status:404});
        return new Response(Uint8Array.from(atob(picture.payload),c=>c.charCodeAt(0)),{headers:{"Content-Type":picture.mime}});
      }
      if(path.startsWith("/de/u/"))return new Response('<h1>Shop in der App</h1><a href="/event/rundgang">Zurück in den 3D-Rundgang</a>',{headers:{"Content-Type":"text/html","X-Frame-Options":"DENY","Content-Security-Policy":"frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'"}});
      if(path==="/api/rundgang/figur")return Response.json({shirt:"koralle",hair:"schwarz",style:"kappe",glasses:true});
      const asset=TOUR_FIXTURE_ASSETS[path];
      if(!asset)return new Response(null,{status:404});
      return new Response(Uint8Array.from(atob(asset.payload),c=>c.charCodeAt(0)),{headers:{"Content-Type":asset.mime}});
    });
  },
};
export default handler;
