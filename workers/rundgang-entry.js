import { issueTourGuest, tourGuest } from "./rundgang-guest.js";

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const figurBild = /^\/api\/rundgang\/figurbild\/([0-9a-f-]{36})$/;
const room = /^\/api\/rundgang\/raum\/(besucher-das-k|team-das-k|[0-9a-f]{24})(\/meldungen)?$/;
const privateHeaders = { "Cache-Control": "private, no-store" };
const stop = status => new Response(null, { status, headers: privateHeaders });

export async function routeTour(request, env, app) {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/rundgang-das-k/") && env.RUNDGANG_TEST !== "1") return stop(404);
  if (url.pathname === "/api/rundgang/gast") {
    if (env.RUNDGANG_TEST !== "1" || !env.RUNDGANG_RAUM) return stop(404);
    return issueTourGuest(request, env);
  }
  const player = async () => {
    const event = url.searchParams.get("termin");
    const cookie = request.headers.get("Cookie");
    if (!cookie || !event || !uuid.test(event)) return null;
    try {
      const probe = new URL("/api/rundgang/spieler", url);
      probe.searchParams.set("termin", event);
      const response = await app(new Request(probe, {headers:{Cookie:cookie}}));
      const data = response.ok ? await response.json() : null;
      return data && uuid.test(data.id ?? "") && typeof data.nickname === "string" ? data : null;
    } catch { return null; }
  };
  const path = url.pathname;
  // A share is a deliberate action made by the authenticated owner. No caller-supplied
  // nickname, title, URL or private binder data reaches the multiplayer room.
  if(path==="/api/rundgang/tauschtisch/binder"&&request.method==="POST"){
    if(env.RUNDGANG_TEST!=="1"||!env.RUNDGANG_RAUM)return stop(404);
    if(request.headers.get("Origin")!==url.origin)return stop(403);
    const cookie=request.headers.get("Cookie"),event=url.searchParams.get("termin");
    if(!cookie||!event||!uuid.test(event))return stop(401);
    if(!request.body||request.headers.get("Content-Type")!=="application/json")return stop(400);
    const reader=request.body.getReader(),bytes=new Uint8Array(256);let length=0;
    try{
      for(;;){const {value,done}=await reader.read();if(done)break;
        if(length+value.length>bytes.length){await reader.cancel();return stop(400);}
        bytes.set(value,length);length+=value.length;}
    }catch{return stop(400);}finally{reader.releaseLock();}
    let data;try{data=JSON.parse(new TextDecoder().decode(bytes.subarray(0,length)));}catch{return stop(400);}
    if(!data||typeof data.id!=="string"||!uuid.test(data.id)||typeof data.peer!=="string"||!uuid.test(data.peer)||typeof data.seat!=="string"||!/^trade-[1-8]$/.test(data.seat))return stop(400);
    const who=await player();if(!who)return stop(401);
    const list=await app(new Request(url,{headers:{Cookie:cookie}}));
    if(!list.ok)return stop(list.status);
    const result=await list.json();
    if(result.user!==who.id||result.nickname!==who.nickname||!Array.isArray(result.binders))return stop(403);
    const binder=result.binders.find(b=>b.id===data.id&&typeof b.name==="string");
    if(!binder)return stop(404);
    return env.RUNDGANG_RAUM.getByName("das-k:besucher-das-k").fetch(new Request("https://room.internal/seat-binder",{
      method:"POST",headers:{"X-Tour-User":who.id,"Content-Type":"application/json"},
      body:JSON.stringify({id:binder.id,name:binder.name,nickname:who.nickname,peer:data.peer,seat:data.seat})
    }));
  }
  const asset = figurBild.exec(path)?.[1];
  if (path === "/api/rundgang/figur-konto" || path === "/api/rundgang/standfiguren" || asset) {
    if (env.RUNDGANG_TEST !== "1" || !env.RUNDGANG_RAUM) return stop(404);
    const object = env.RUNDGANG_RAUM.getByName("das-k:besucher-das-k");
    if (asset) return request.method === "GET" && uuid.test(asset)
      ? object.fetch(new Request("https://room.internal/bild/" + asset)) : stop(405);
    if (path.endsWith("standfiguren")) {
      if (request.method !== "GET") return stop(405);
      const event = url.searchParams.get("termin");
      if (!event || !uuid.test(event)) return stop(400);
      const stands = await app(new Request(new URL("/api/rundgang/staende?termin="+event, url)));
      if (!stands.ok) return stop(stands.status);
      const values = (await stands.json()).staende;
      const allowed = Array.isArray(values) ? values.filter(v=>v.shop?.nickname).map(v=>[v.nr,v.shop.nickname]) : [];
      return object.fetch(new Request("https://room.internal/standfiguren",{method:"POST",body:JSON.stringify(allowed)}));
    }
    if (!["GET","POST"].includes(request.method)) return stop(405);
    if (request.method === "POST" && request.headers.get("Origin") !== url.origin) return stop(403);
    const who = await player();
    if (!who) return stop(401);
    if (request.method === "POST" && env.RL_RUNDGANG_FOTO && !(await env.RL_RUNDGANG_FOTO.limit({key:"save:"+who.id})).success) return stop(429);
    return object.fetch(new Request("https://room.internal/figur", {
      method:request.method,
      headers:{"X-Tour-User":who.id,"X-Tour-Account":encodeURIComponent(who.nickname),
        "X-Tour-Stand":String(who.stand??""),"Content-Type":request.headers.get("Content-Type")??""},
      ...(request.body ? {body:request.body} : {}),
    }));
  }
  // Only an explicitly opened Binder view may be framed by our own game.
  // Leave the app-wide DENY policy intact elsewhere and preserve every other CSP directive.
  const embeddedBinder=/^\/(?:de|en)\/u\/[^/]+\/binder\/([0-9a-f-]{36})$/i.exec(path);
  if(request.method==="GET"&&env.RUNDGANG_TEST==="1"&&embeddedBinder&&uuid.test(embeddedBinder[1])&&url.searchParams.get("imRundgang")==="1"){
    const response=await app(request);
    if(response.redirected||!response.headers.get("Content-Type")?.includes("text/html"))return response;
    const out=new Response(response.body,response);
    out.headers.set("X-Frame-Options","SAMEORIGIN");
    const csp=out.headers.get("Content-Security-Policy");
    out.headers.set("Content-Security-Policy",csp
      ? /(?:^|;)\s*frame-ancestors\s/i.test(csp)
        ? csp.replace(/frame-ancestors\s+[^;]+/i,"frame-ancestors 'self'")
        : csp+"; frame-ancestors 'self'"
      : "frame-ancestors 'self'");
    return out;
  }
  const target = room.exec(url.pathname);
  if (!target) return app(request);
  if (env.RUNDGANG_TEST !== "1" || !env.RUNDGANG_RAUM) return stop(404);
  if (request.method !== "GET") return stop(405);
  const reports = Boolean(target[2]);
  if (!reports) {
    if (request.headers.get("Origin") !== url.origin) return stop(403);
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return stop(426);
  }
  const publicRoom = target[1] === "besucher-das-k";
  let id, safeName, account;
  if (publicRoom && !reports) {
    id = await tourGuest(request,env);
    if (!id) return stop(401);
    // A verified guest reconnects independently of everyone on the same Wi-Fi.
    if (env.RL_RUNDGANG_CONNECT && !(await env.RL_RUNDGANG_CONNECT.limit({key:id})).success) return stop(429);
    safeName = "Gast " + id.slice(0,6).toUpperCase();
    account = await player();
    if (account && Number.isInteger(account.stand) && typeof account.name === "string" && account.name.trim()) {
      safeName = account.name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0,40) || safeName;
    }
  } else {
    const cookie = request.headers.get("Cookie");
    if (!cookie) return stop(401);
    const auth = await app(new Request(new URL("/api/rundgang/zugang", url), { headers: { Cookie: cookie } }));
    if (!auth.ok) return stop(auth.status === 401 || auth.status === 403 ? auth.status : 503);
    const { id:profileId, nickname, role } = await auth.json();
    if (typeof profileId !== "string" || !/^[0-9a-f-]{36}$/i.test(profileId) ||
        typeof nickname !== "string" || !nickname.trim() ||
        (reports ? role !== "admin" : role !== "team" && role !== "admin")) return stop(403);
    id = profileId;
    safeName = nickname.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, 40);
    if (!safeName) return stop(403);
  }
  const headers = { "X-Tour-User": id, "X-Tour-Name": encodeURIComponent(safeName) };
  if (!reports) headers.Upgrade = "websocket";
  if (publicRoom) headers["X-Tour-Public"] = "1";
  if (account) {
    headers["X-Tour-User"] = account.id;
    headers["X-Tour-Account"] = encodeURIComponent(account.nickname);
    if (Number.isInteger(account.stand)) headers["X-Tour-Stand"] = String(account.stand);
  }
  if (url.searchParams.get("weiter") === "1") headers["X-Tour-Resume"] = "1";
  return env.RUNDGANG_RAUM.getByName("das-k:"+target[1]).fetch(
    new Request(reports?"https://room.internal/meldungen":"https://room.internal/connect",{ headers }),
  );
}
