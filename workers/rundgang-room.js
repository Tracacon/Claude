import { DurableObject } from "cloudflare:workers";
import { figureImageType } from "./rundgang-figur-format.js";
import "../public/rundgang-das-k/grundriss.v18.js";
import "../public/rundgang-das-k/avatar-shape.js";
const { normalize } = globalThis.TourAvatar;
const hall = globalThis.DasK;
const blocked = (a,b) => a.blocks.includes(b.user) || b.blocks.includes(a.user);
const send = (ws,message) => {
  if (ws.readyState === 1 && (ws.bufferedAmount ?? 0) < 64000) {
    try { ws.send(JSON.stringify(message)); } catch { /* Gegenstelle ist nicht mehr erreichbar */ }
  }
};
const publicPose = ({id,name,avatar,picture,stand,pose,seat}) => ({type:"peer",id,name,avatar,picture,stand,...pose,seat:seat??null});
const seatById=id=>hall.tradeSeats.find(s=>s.id===id);
const tableOf=p=>seatById(p.seat)?.table;
const sameTable=(a,b)=>Boolean(tableOf(a)&&tableOf(a)===tableOf(b));
const walkable = stand => stand ? hall.dealerNavigation : hall;
const json = data => Response.json(data,{headers:{"Cache-Control":"private, no-store"}});
const picturePath = token => token ? "/api/rundgang/figurbild/"+token : null;
const maxPicture = 100_000;
const maxPayload = maxPicture + 1024;
const resumeTtl=60*60_000;
async function boundedJson(request) {
  if (!request.body || Number(request.headers.get("Content-Length"))>maxPayload ||
      request.headers.get("Content-Type")!=="application/json") return null;
  const reader=request.body.getReader(), bytes=new Uint8Array(maxPayload);
  let length=0;
  try {
    for(;;){
      const {value,done}=await reader.read();
      if(done)break;
      if(length+value.length>maxPayload){await reader.cancel();return null;}
      bytes.set(value,length);length+=value.length;
    }
    return JSON.parse(new TextDecoder().decode(bytes.subarray(0,length)));
  } catch { return null; } finally { reader.releaseLock(); }
}
const quiet = n => new Response(null,{status:n,headers:{"Cache-Control":"private, no-store"}});
const near = (a,b) => a.pose && b.pose && hall.distance(a.pose,b.pose)*hall.metresPerUnit <= 5 && hall.clearLine(a.pose,b.pose);


export class RundgangRaum extends DurableObject {
  constructor(ctx,env) { super(ctx,env); this.resume=new Map(); }
  async figure(request,user) {
    if (!user || !request.headers.get("X-Tour-Account")) return quiet(403);
    const key="figur:"+user;
    if (request.method==="GET"){
      const saved=await this.ctx.storage.get(key);
      return json({avatar:saved?.avatar??null,picture:picturePath(saved?.token),user});
    }
    const input=await boundedJson(request);
    // Der Browser nennt das Konto, für das er speichern will; es muss zur aktuellen Sitzung passen.
    if(input&&input.user!==undefined&&input.user!==user)return quiet(409);
    if(!input || !input.avatar || typeof input.avatar!=="object" ||
        !(input.picture===null||input.picture==="keep"||typeof input.picture==="string"))return quiet(400);
    let bytes;
    if(typeof input.picture==="string"&&input.picture!=="keep"){
      if(input.picture.length>maxPicture || !/^[A-Za-z0-9+/]+={0,2}$/.test(input.picture))return quiet(400);
      try{bytes=Uint8Array.from(atob(input.picture),c=>c.charCodeAt(0));}catch{return quiet(400);}
      if(!figureImageType(bytes))return quiet(415);
    }
    const avatar=normalize(input.avatar), stand=Number(request.headers.get("X-Tour-Stand"))||null;
    const nickname=decodeURIComponent(request.headers.get("X-Tour-Account"));
    const token=await this.ctx.storage.transaction(async txn=>{
      const prev=await txn.get(key);
      const next=input.picture==="keep" ? prev?.token??null : bytes ? crypto.randomUUID() : null;
      if(bytes)await txn.put("figurbild:"+next,bytes);
      if(prev?.token&&prev.token!==next)await txn.delete("figurbild:"+prev.token);
      await txn.put(key,{avatar,token:next});
      if(stand && hall.dealerSpots[stand])await txn.put("standfigur:"+stand,{nickname,user});
      return next;
    });
    const picture=picturePath(token);
    for(const [ws,a] of this.peers()){
      if(a.user!==user)continue;
      a.avatar=avatar;a.picture=picture;a.fixed=true;ws.serializeAttachment(a);
      for(const [sock,other] of this.peers())if(ws!==sock&&!blocked(a,other))send(sock,publicPose(a));
    }
    if(stand)for(const [sock] of this.peers())send(sock,{type:"standfigur",stand,nickname,avatar,picture});
    return json({avatar,picture,user});
  }
  async standFigures(request) {
    const allowed=await request.json();
    if(!Array.isArray(allowed))return quiet(400);
    const rows=await Promise.all(allowed.slice(0,100).map(async ([stand,nickname])=>{
      if(!Number.isInteger(stand) || !hall.dealerSpots[stand])return null;
      const match=await this.ctx.storage.get("standfigur:"+stand);
      if(match?.nickname!==nickname)return null;
      const saved=await this.ctx.storage.get("figur:"+match.user);
      return saved?{stand,nickname,avatar:saved.avatar,picture:picturePath(saved.token)}:null;
    }));
    return json({figuren:rows.filter(Boolean)});
  }
  peers() { return this.ctx.getWebSockets().map(ws=>[ws,ws.deserializeAttachment()]).filter(([,p])=>p&&!p.replaced); }
  seatState() {
    const peers=this.peers();
    const taken=peers.map(([,p])=>p.seat).filter(Boolean);
    for(const [ws] of peers)send(ws,{type:"seat-state",taken});
  }
  setSeat(ws,p,seat,now){
    p.seat=seat?.id??null;p.poseAt=now;p.seatAt=now;
    if(seat)p.pose={...seat.approach,heading:seat.heading,moving:false};
    ws.serializeAttachment(p);
    send(ws,{type:"seat-self",seat:p.seat,...p.pose});
    for(const [sock,other] of this.peers())if(sock!==ws&&!blocked(p,other))send(sock,publicPose(p));
    this.seatState();
  }
  async shareBinder(request,user){
    if(!user)return quiet(403);
    const data=await boundedJson(request);
    if(!data||typeof data.id!=="string"||!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.id)||
      typeof data.name!=="string"||typeof data.nickname!=="string")return quiet(400);
    const peers=this.peers(),current=peers.find(([,p])=>p.user===user);
    if(!current)return quiet(409);
    const [ws,p]=current,now=Date.now();
    if(!p.seat||p.seat!==data.seat||p.id!==data.peer||!p.visitor||!p.account||p.account!==data.nickname||now-p.joined>30*60_000)return quiet(409);
    if(now-(p.binderAt??0)<3000)return quiet(429);
    p.binderAt=now;ws.serializeAttachment(p);
    const packet={type:"seat-binder",id:p.id,name:p.name,binder:data.id,title:data.name.slice(0,100),nickname:p.account,table:tableOf(p)};
    for(const [sock,other] of peers)if(sameTable(p,other)&&!blocked(p,other))send(sock,packet);
    return json({ok:true});
  }
  count() { const peers=this.peers(); for(const [ws,a] of peers)send(ws,{type:"count",count:peers.filter(([,b])=>a!==b&&!blocked(a,b)).length+1}); }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if(path==="/seat-binder")return this.shareBinder(request,request.headers.get("X-Tour-User"));
    if(path==="/figur")return this.figure(request,request.headers.get("X-Tour-User"));
    if(path==="/standfiguren")return this.standFigures(request);
    if(path.startsWith("/bild/")){
      const bytes=await this.ctx.storage.get("figurbild:"+path.slice(6));
      const type=figureImageType(bytes);
      return type?new Response(bytes,{headers:{"Content-Type":type,"Cache-Control":"private, no-store",
        "X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"}}):quiet(404);
    }
    if(path==="/meldungen"){
      const records=await this.ctx.storage.list({prefix:"meldung:",reverse:true,limit:30});
      return Response.json([...records.values()].filter(r=>r.expires>Date.now()),{headers:{"Cache-Control":"private, no-store"}});
    }
    const user=request.headers.get("X-Tour-User");
    const name=request.headers.get("X-Tour-Name");
    if(path!=="/connect"||!user||!name||request.headers.get("Upgrade")!=="websocket")return quiet(400);
    const saved=await this.ctx.storage.get("block:"+user);
    const blocks=saved?.expires>Date.now()?saved.users:[];
    const account=Boolean(request.headers.get("X-Tour-Account"));
    const savedFigure=account ? await this.ctx.storage.get("figur:"+user) : null;
    const candidate=Number(request.headers.get("X-Tour-Stand"))||null;
    const stand=candidate&&hall.dealerSpots[candidate]?candidate:null;
    if(savedFigure&&stand){
      const nickname=decodeURIComponent(request.headers.get("X-Tour-Account"));
      await this.ctx.storage.put("standfigur:"+stand,{nickname,user});
    }
    const resumeKey="weiter:"+user;
    const wantsResume=request.headers.get("X-Tour-Resume")==="1";
    const last=wantsResume ? this.resume.get(user)??await this.ctx.storage.get(resumeKey) : null;
    this.resume.delete(user);
    if(last)await this.ctx.storage.delete(resumeKey);
    const connected=this.peers();
    const previous=connected.find(([,p])=>p.user===user);
    const visitor = request.headers.get("X-Tour-Public")==="1";
    if(connected.length >= (visitor?64:16)&&!previous)return quiet(409);
    if(previous){
      const [old,person]=previous;old.serializeAttachment({...person,replaced:true});
      for(const [sock,seen] of connected)if(sock!==old&&!blocked(seen,person))send(sock,{type:"gone",id:person.id});
      try{old.close(4001,"In einem anderen Tab geöffnet");}catch{/* alte Verbindung ist schon weg */}
    }
    const peers=this.peers();
    const fresh={...(hall.dealerSpots[stand]??hall.spawn),heading:hall.dealerSpots[stand]?.heading??0,moving:false};
    const restore=wantsResume ? (previous ? {...previous[1],time:Date.now()} : last) : null;
    const pose=restore&&(restore.expires??(restore.time+resumeTtl))>Date.now()&&restore.stand===stand&&
      walkable(stand).canStand(restore.pose.x,restore.pose.z) ? {...restore.pose,moving:false} : fresh;

    const pair = new WebSocketPair();
    const [client,server]=Object.values(pair);
    const p={id:crypto.randomUUID(),user,visitor,stand,account:account?decodeURIComponent(request.headers.get("X-Tour-Account")):null,seat:null,name:decodeURIComponent(name),pose,avatar:savedFigure?.avatar??normalize(null),picture:picturePath(savedFigure?.token),fixed:Boolean(savedFigure||stand),joined:Date.now(),poseAt:Date.now(),chatAt:0,reportAt:0,blockAt:0,blocks,last:[]};
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(p);
    send(server,{type:"hello",id:p.id,name:p.name,stand,picture:p.picture,saved:Boolean(savedFigure),avatar:p.avatar,...pose});
    // Presence is independent of blocking: a blocked dealer must not reappear as an offline duplicate.
    const oldStand=previous?.[1].stand;
    if(oldStand&&oldStand!==stand&&!peers.some(([,a])=>a.stand===oldStand))
      for(const [sock] of peers)send(sock,{type:"stand-online",stand:oldStand,online:false});
    if(stand)for(const [sock] of peers)send(sock,{type:"stand-online",stand,online:true});
    for(const occupied of new Set(peers.map(([,a])=>a.stand).filter(Boolean)))send(server,{type:"stand-online",stand:occupied,online:true});
    for(const [ws,other] of peers)if(!blocked(p,other)){send(ws,publicPose(p));send(server,publicPose(other));}
    this.count();this.seatState();
    return new Response(null,{status:101,webSocket:client});
  }

  async webSocketMessage(ws, message) {
    if(typeof message!=="string"||message.length>1024)return;
    const p=ws.deserializeAttachment();
    if(!p||p.replaced)return;
    const now=Date.now();
    // Verbindung muss die App-Anmeldung spätestens nach 30 Minuten neu prüfen.
    if(now-p.joined>30*60_000){ws.close(1000,"Sitzung abgelaufen");return;}
    let data;
    try{data=JSON.parse(message);}catch{return;}
    if(!data||typeof data!=="object")return;
    if(data.type==="ping") return;
    if(data.type==="sit"&&p.visitor&&!p.seat&&now-(p.seatAt??0)>=500){
      const seat=seatById(data.seat),nav=walkable(p.stand);
      if(!seat||hall.distance(p.pose,seat.approach)*hall.metresPerUnit>1.65||
        !nav.clearLine(p.pose,seat.approach)||!nav.canStand(seat.approach.x,seat.approach.z)){
        send(ws,{type:"seat-error",reason:"distance"});return;
      }
      if(this.peers().some(([,other])=>other.seat===seat.id)){
        send(ws,{type:"seat-error",reason:"occupied"});this.seatState();return;
      }
      this.setSeat(ws,p,seat,now);return;
    }
    if(data.type==="stand-up"&&p.seat){this.setSeat(ws,p,null,now);return;}
    if(data.type==="pose"&&p.seat)return;
    if(data.type==="profile"&&(!p.awayAt||now-p.awayAt>20_000)){
      p.awayAt=now;ws.serializeAttachment(p);
      const expires=now+resumeTtl;
      await this.ctx.storage.put("weiter:"+p.user,{pose:p.pose,stand:p.stand,expires});
      const alarm=await this.ctx.storage.getAlarm();
      if(!alarm||expires<alarm)await this.ctx.storage.setAlarm(expires);
      send(ws,{type:"profile-saved"});
      return;
    }
    if(data.type==="pose" && now-p.poseAt>=65){
      const {x,z,heading}=data;
      const nav=walkable(p.stand);
      if(![x,z,heading].every(Number.isFinite)||Math.abs(heading)>Math.PI+.001||!nav.canStand(x,z)){send(ws,{type:"reset",...p.pose});return;}
      const dt=Math.min(.65,(now-p.poseAt)/1000);
      const walked=nav.movePoint(p.pose,x-p.pose.x,z-p.pose.z);
      if(hall.distance(p.pose,{x,z})*hall.metresPerUnit>dt*9+.55||hall.distance(walked,{x,z})>.06||!nav.clearLine(p.pose,{x,z})){
        send(ws,{type:"reset",...p.pose});p.poseAt=now;ws.serializeAttachment(p);return;
      }
      p.poseAt=now;p.pose={x,z,heading,moving:data.moving===true};
      if(!p.fixed && data.avatar && typeof data.avatar==="object")p.avatar=normalize(data.avatar);
      ws.serializeAttachment(p);
      for(const [sock,other] of this.peers())if(p.id!==other.id&&!blocked(p,other))send(sock,publicPose(p));
    }else if((data.type==="chat"||data.type==="table-chat"&&p.seat) && now-p.chatAt>=(p.visitor?1800:1150) && typeof data.text==="string"){
      const text=data.text.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g," ").trim().slice(0,180);
      if(!text)return;
      p.chatAt=now;
      const packet={type:"chat",mid:crypto.randomUUID(),id:p.id,name:p.name,text,...(data.type==="table-chat"?{table:tableOf(p)}:{})};
      for(const [sock,other] of this.peers()){
        if(blocked(p,other)||(data.type==="table-chat"?!sameTable(p,other):this.env.ROOM_CHAT!=="1"&&!near(p,other)))continue;
        if(sock===ws){send(sock,packet);continue;}
        other.last=[...other.last.filter(m=>m.time>now-10*60_000),{...packet,user:p.user,time:now}].slice(-12);
        sock.serializeAttachment(other);send(sock,packet);
      }
      ws.serializeAttachment(p);
    }else if(data.type==="block" && typeof data.id==="string" && p.blocks.length<32 && now-p.blockAt>=1000){
      const entry=this.peers().find(([,peer])=>peer.id===data.id&&peer.user!==p.user);
      if(!entry||p.blocks.includes(entry[1].user))return;
      const [other,who]=entry;
      p.blockAt=now;p.blocks=[...p.blocks,who.user];ws.serializeAttachment(p);
      await this.ctx.storage.put("block:"+p.user,{ users:p.blocks, expires:now+7*86_400_000 });
      if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(now+86_400_000);
      send(other,{type:"gone",id:p.id});this.count();send(ws,{type:"blocked",id:who.id});
    }else if(data.type==="report" && typeof data.mid==="string" && now-p.reportAt>=10000){
      const msg=p.last.find(m=>m.mid===data.mid&&now-m.time<10*60_000);
      if(!msg)return;
      p.reportAt=now;p.last=p.last.filter(m=>m.mid!==data.mid);ws.serializeAttachment(p);
      await this.ctx.storage.put("meldung:"+now+":"+msg.mid,{
        text:msg.text,name:msg.name,reported:msg.user,reporter:p.user,time:now,expires:now+7*86_400_000,
      });
      if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(now+86_400_000);
      send(ws,{type:"reported",mid:msg.mid});
    }
  }

  async alarm(){
    const now=Date.now();
    const notes=await this.ctx.storage.list({prefix:"meldung:"});
    for(const [key,value] of notes)if(value.expires<=now)await this.ctx.storage.delete(key);
    const blocks=await this.ctx.storage.list({prefix:"block:"});
    for(const [key,value] of blocks)if(value.expires<=now)await this.ctx.storage.delete(key);
    const resumes=await this.ctx.storage.list({prefix:"weiter:"});
    for(const [key,value] of resumes)if(value.expires<=now)await this.ctx.storage.delete(key);
    const next=[...notes.values(),...blocks.values(),...resumes.values()].reduce((min,v)=>v.expires>now?Math.min(min,v.expires):min,Infinity);
    if(Number.isFinite(next))await this.ctx.storage.setAlarm(next);
  }

  webSocketClose(ws) {
    const p=ws.deserializeAttachment();
    if(!p||p.replaced)return;
    ws.serializeAttachment({...p,replaced:true});
    this.resume.delete(p.user);
    if(this.resume.size>=256)this.resume.delete(this.resume.keys().next().value);
    this.resume.set(p.user,{pose:p.pose,stand:p.stand,time:Date.now()});
    const peers=this.peers().filter(([s])=>s!==ws);
    for(const [sock,other] of peers){
      if(p.stand&&!peers.some(([,a])=>a.stand===p.stand))send(sock,{type:"stand-online",stand:p.stand,online:false});
      send(sock,{type:"gone",id:p.id});
      send(sock,{type:"count",count:this.peers().filter(([s,peer])=>s!==ws&&!blocked(other,peer)).length});
    }
    this.seatState();
  }
  webSocketError(ws){try{ws.close(1011,"Verbindung getrennt");}catch{/* schon geschlossen */}}
}
