import { DurableObject } from "cloudflare:workers";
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
const publicPose = ({id,name,avatar,pose}) => ({type:"peer",id,name,avatar,...pose});
const quiet = n => new Response(null,{status:n,headers:{"Cache-Control":"private, no-store"}});
const near = (a,b) => a.pose && b.pose && hall.distance(a.pose,b.pose)*hall.metresPerUnit <= 5 && hall.clearLine(a.pose,b.pose);


export class RundgangRaum extends DurableObject {
  constructor(ctx,env) { super(ctx,env); }
  peers() { return this.ctx.getWebSockets().map(ws=>[ws,ws.deserializeAttachment()]).filter(([,p])=>p&&!p.replaced); }
  count() { const peers=this.peers(); for(const [ws,a] of peers)send(ws,{type:"count",count:peers.filter(([,b])=>a!==b&&!blocked(a,b)).length+1}); }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if(path==="/meldungen"){
      const records=await this.ctx.storage.list({prefix:"meldung:",reverse:true,limit:30});
      return Response.json([...records.values()].filter(r=>r.expires>Date.now()),{headers:{"Cache-Control":"private, no-store"}});
    }
    const user=request.headers.get("X-Tour-User");
    const name=request.headers.get("X-Tour-Name");
    if(path!=="/connect"||!user||!name||request.headers.get("Upgrade")!=="websocket")return quiet(400);
    const saved=await this.ctx.storage.get("block:"+user);
    const blocks=saved?.expires>Date.now()?saved.users:[];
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

    const pair = new WebSocketPair();
    const [client,server]=Object.values(pair);
    const pose={...hall.spawn,heading:0,moving:false};
    const p={id:crypto.randomUUID(),user,visitor,name:decodeURIComponent(name),pose,avatar:normalize(null),joined:Date.now(),poseAt:Date.now(),chatAt:0,reportAt:0,blockAt:0,blocks,last:[]};
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(p);
    send(server,{type:"hello",id:p.id,name:p.name,avatar:p.avatar});
    for(const [ws,other] of peers)if(!blocked(p,other)){send(ws,publicPose(p));send(server,publicPose(other));}
    this.count();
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
    if(data.type==="pose" && now-p.poseAt>=65){
      const {x,z,heading}=data;
      if(![x,z,heading].every(Number.isFinite)||Math.abs(heading)>Math.PI+.001||!hall.canStand(x,z))return;
      const dt=Math.min(.65,(now-p.poseAt)/1000);
      const walked=hall.movePoint(p.pose,x-p.pose.x,z-p.pose.z);
      if(hall.distance(p.pose,{x,z})*hall.metresPerUnit>dt*9+.55||hall.distance(walked,{x,z})>.06||!hall.clearLine(p.pose,{x,z})){
        send(ws,{type:"reset",...p.pose});p.poseAt=now;ws.serializeAttachment(p);return;
      }
      p.poseAt=now;p.pose={x,z,heading,moving:data.moving===true};
      if(data.avatar && typeof data.avatar==="object")p.avatar=normalize(data.avatar);
      ws.serializeAttachment(p);
      for(const [sock,other] of this.peers())if(p.id!==other.id&&!blocked(p,other))send(sock,publicPose(p));
    }else if(data.type==="chat" && now-p.chatAt>=(p.visitor?1800:1150) && typeof data.text==="string"){
      const text=data.text.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g," ").trim().slice(0,180);
      if(!text)return;
      p.chatAt=now;
      const packet={type:"chat",mid:crypto.randomUUID(),id:p.id,name:p.name,text};
      for(const [sock,other] of this.peers()){
        if(blocked(p,other)||this.env.ROOM_CHAT!=="1"&&!near(p,other))continue;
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
    if ([...notes.values(),...blocks.values()].some(value=>value.expires>now))await this.ctx.storage.setAlarm(now+86_400_000);
  }

  webSocketClose(ws) {
    const p=ws.deserializeAttachment();
    if(!p||p.replaced)return;
    for(const [sock,other] of this.peers())if(sock!==ws){
      send(sock,{type:"gone",id:p.id});
      send(sock,{type:"count",count:this.peers().filter(([s,peer])=>s!==ws&&!blocked(other,peer)).length});
    }
  }
  webSocketError(ws){try{ws.close(1011,"Verbindung getrennt");}catch{/* schon geschlossen */}}
}
