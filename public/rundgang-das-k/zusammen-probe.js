window.ZusammenProbe=(()=>{
  let socket,self,last=0,access=null,config=null,lastUi=0,positionState=null;
  const peers=new Map(), muted=new Set();
  const byId=id=>document.getElementById(id);
  const starts=byId("explore"),join=byId("join-probe"), chat=byId("probe-chat"), form=byId("probe-form"), log=byId("probe-log");
  const input=byId("probe-message"), status=byId("probe-status"), connections=byId("probe-peer-list");
  const leave=byId("probe-leave"), comp=byId("probe-compact"),tools=byId("probe-tools");
  const reportBtn=byId("probe-reports"),review=byId("probe-report-list");
  const dialog=byId("avatar-dialog"), canvas=byId("avatar-preview"), angle=byId("avatar-angle");
  const note=byId("avatar-note"), photo=byId("avatar-photo"), photoWrap=byId("avatar-photo-controls"), gen=byId("avatar-generate");
  const asModel=TourAvatar.normalize;
  let avatar=asModel(null),draft=avatar, generation=0, storageKey="tc-avatar-test-v2:guest";
  function loadAvatar(){
    try { avatar=asModel(JSON.parse(localStorage.getItem(storageKey))); }
    catch { avatar=asModel(null); }
  }
  loadAvatar();
  const selects={};
  const choices={shirt:["Oberteil","violett","tuerkis","koralle","gelb","nacht","weiss"],hair:["Haarfarbe","braun","schwarz","blond","rot","grau"],
    style:["Frisur","kurz","lang","lockig","kappe"],skin:["Farbe der Figur","sand","hell","warm","tief"]};
  function paintAvatar(){TourAvatar.preview(canvas,draft,Number(angle.value)*Math.PI/180);}
  for(const [k,[label,...values]] of Object.entries(choices)){
    const row=document.createElement("label"), pick=document.createElement("select");
    row.append(label+" ",pick);
    for(const value of values){const item=document.createElement("option");item.value=value;item.textContent=value;pick.append(item);}
    selects[k]=pick;pick.onchange=()=>{draft=asModel({...draft,[k]:pick.value});paintAvatar();};
    byId("avatar-fields").append(row);
  }
  const glasses=document.createElement("input"), glLabel=document.createElement("label");
  glasses.type="checkbox";glLabel.append(glasses," Brille");
  glasses.onchange=()=>{draft=asModel({...draft,glasses:glasses.checked});paintAvatar();};
  byId("avatar-fields").append(glLabel);
  function paintFields(){
    for(const [k,sel] of Object.entries(selects))sel.value=draft[k];
    glasses.checked=draft.glasses;paintAvatar();
  }
  byId("avatar-open").onclick=()=>{draft=asModel(avatar);angle.value=0;note.textContent="";paintFields();dialog.showModal();};
  byId("avatar-confirm").onclick=()=>{
    avatar=asModel(draft);
    try{localStorage.setItem(storageKey,JSON.stringify(avatar));}catch{/* optional */}
    dialog.close();
  };
  byId("avatar-cancel").onclick=()=>dialog.close();
  dialog.addEventListener("close",()=>{generation++;photo.value="";gen.disabled=false;});
  angle.addEventListener("input",paintAvatar);
  let swipe;
  canvas.addEventListener("pointerdown",e=>{swipe=e.clientX;canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener("pointermove",e=>{if(swipe===undefined)return;angle.value=(Number(angle.value)+(e.clientX-swipe)*1.5+360)%360;swipe=e.clientX;paintAvatar();});
  for(const ev of ["pointerup","pointercancel"])canvas.addEventListener(ev,()=>{swipe=undefined;});
  async function shrink(file){
    if(file.size>15_000_000||!["image/jpeg","image/png","image/webp"].includes(file.type))throw Error();
    const pic=await createImageBitmap(file);
    try{
      const dim=Math.min(1,768/Math.max(pic.width,pic.height)), c=document.createElement("canvas");
      c.width=Math.max(1,Math.round(pic.width*dim));c.height=Math.max(1,Math.round(pic.height*dim));
      const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,c.width,c.height);g.drawImage(pic,0,0,c.width,c.height);
      return await new Promise((ok,no)=>c.toBlob(blob=>blob?ok(blob):no(Error()),"image/jpeg",.74));
    }finally{pic.close();}
  }
  gen.onclick=async()=>{
    if(!photo.files?.[0]){note.textContent="Wähle zuerst ein eigenes Ganzkörperfoto.";return;}
    const current=++generation;
    note.textContent="Die Figur wird vorbereitet …";gen.disabled=true;
    try{
      const body=await shrink(photo.files[0]);
      const r=await fetch("/api/rundgang/figur",{method:"POST",headers:{"Content-Type":"image/jpeg"},body});
      if(!r.ok)throw Error();
      const model=await r.json();
      if(current!==generation)return;
      draft=asModel({...model,skin:draft.skin});paintFields();
      note.textContent="Dreh die Figur, ändere Details oder probier ein anderes Foto.";
    }catch{if(current===generation)note.textContent="Kein Vorschlag verfügbar. Versuche ein anderes Foto oder gestalte die Figur selbst.";}
    finally{if(current===generation){photo.value="";gen.disabled=false;}}
  };

  function send(type,fields){if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify({type,...fields}));}
  comp.onclick=()=>{tools.hidden=!tools.hidden;comp.textContent=tools.hidden?"Öffnen":"Einklappen";comp.setAttribute("aria-expanded",String(!tools.hidden));};
  function button(label,action){
    const e=document.createElement("button");e.type="button";e.textContent=label;e.onclick=action;return e;
  }
  function hideSender(id){for(const row of log.children)if(row.dataset.sender===id)row.hidden=true;}
  function renderLine(p){
    if(muted.has(p.id))return;
    const li=document.createElement("li"),name=document.createElement("b");
    name.textContent=p.name+": ";
    li.append(name,document.createTextNode(p.text));
    if(p.id!==self){
      const quiet=button("Stumm",()=>{muted.add(p.id);hideSender(p.id);});
      quiet.setAttribute("aria-label",p.name+" stummschalten");
      const block=button("Blockieren",()=>send("block",{id:p.id}));
      const report=button("Melden",()=>send("report",{mid:p.mid}));
      li.append(" ",quiet," ",block," ",report);
    }
    li.dataset.sender=p.id;li.dataset.message=p.mid;log.append(li);
    while(log.children.length>24)log.firstElementChild.remove();
    log.scrollTop=log.scrollHeight;
  }
  function stop(){
    const old=socket;socket=null;self=null;peers.clear();muted.clear();
    chat.hidden=true;connections.replaceChildren();log.replaceChildren();review.hidden=true;review.replaceChildren();config=null;old?.close();
  }
  starts.addEventListener("click",stop);leave.onclick=stop;

  reportBtn.onclick=async()=>{
    if(!config||access?.role!=="admin")return;
    try{
      const response=await fetch("/api/rundgang/raum/"+config+"/meldungen",{cache:"no-store"});
      if(!response.ok)throw Error();
      const entries=await response.json();
      review.replaceChildren();
      for(const e of entries){const li=document.createElement("li");li.textContent=e.name+": "+e.text;review.append(li);}
      review.hidden=false;if(!entries.length){const li=document.createElement("li");li.textContent="Keine Meldungen";review.append(li);}
    }catch{status.textContent="Meldungen sind gerade nicht erreichbar.";}
  };
  fetch("/api/rundgang/zugang",{cache:"no-store"}).then(async response=>{
    if(!response.ok)return;
    const {id,role,photoEnabled}=await response.json();
    if(typeof id!=="string"||!["team","admin"].includes(role))return;
    storageKey="tc-avatar-test-v2:"+id;loadAvatar();
    access={role};join.hidden=false;photoWrap.hidden=!photoEnabled;
  }).catch(()=>{});
  join.onclick=()=>{
    if(!access||!window.WebSocket)return;
    const code="team-das-k";
    starts.click();config=code;chat.hidden=false;
    reportBtn.hidden=access.role!=="admin";
    const url=new URL("/api/rundgang/raum/"+code,location.href);
    url.protocol=location.protocol==="https:"?"wss:":"ws:";
    status.textContent="Verbinde …";input.disabled=true;
    const ws=new WebSocket(url);socket=ws;
    ws.addEventListener("close",e=>{
      if(ws!==socket)return;
      peers.clear();connections.replaceChildren();input.disabled=true;
      status.textContent=e.code===4001?"Teamraum in einem anderen Tab geöffnet. Hier bist du jetzt im Einzelmodus.":"Nicht verbunden · Einzelmodus. Du kannst den Teamraum erneut öffnen.";
      const retry=button("Teamraum erneut öffnen",()=>join.click());connections.append(retry);
    });
    ws.addEventListener("message",e=>{
      if(ws!==socket)return;
      const p=JSON.parse(e.data);
      if(p.type==="hello"){self=p.id;input.disabled=false;status.textContent="Verbunden · Teamraum";}
      if(p.type==="count")status.textContent="Verbunden · "+p.count+" im gemeinsamen Rundgang";
      if(p.type==="peer"){
        if(DasK.canStand(p.x,p.z)){
          const old=peers.get(p.id);
          peers.set(p.id,{...p,renderX:old?.renderX??p.x,renderZ:old?.renderZ??p.z});
        }else peers.delete(p.id);
      }
      if(p.type==="reset")window.dispatchEvent(new CustomEvent("rundgang-position-korrigieren",{detail:p}));
      if(p.type==="gone"||p.type==="blocked")peers.delete(p.id);
      if(p.type==="blocked"){muted.add(p.id);hideSender(p.id);status.textContent="Profil in diesem Raum blockiert.";}
      if(p.type==="chat")renderLine(p);
      if(p.type==="reported")status.textContent="Nachricht ans Team gemeldet.";
    });
  };
  form.addEventListener("submit",e=>{e.preventDefault();if(!input.value.trim())return;send("chat",{text:input.value});input.value="";});
  // Position exchange is scheduled independently of WebGL painting.
  setInterval(()=>{
    if(socket?.readyState===WebSocket.OPEN&&socket.bufferedAmount<2048&&positionState)send("pose",{...positionState,avatar});
  },110);
  function tick(position,look,moving){
    positionState={x:position.x,z:position.z,heading:look.yaw,moving};
    const now=performance.now();
    const weight=1-Math.exp(-Math.min(now-(last||now),120)/86);last=now;
    if(!chat.hidden&&now-lastUi>600){
      lastUi=now;
      const peersHere=[...peers.values()];
      const text=peersHere.map(peer=>{
        const area=DasK.regionAt(peer.x,peer.z)?.name??"DAS K";
        return peer.name+" · "+area+" · "+Math.round(DasK.distance(peer,position)*DasK.metresPerUnit)+" m";
      }).join(" / ");
      if(socket?.readyState===WebSocket.OPEN&&connections.textContent!==text)connections.textContent=text;
    }
    return [...peers.values()].map(p=>{
      p.renderX+=(p.x-p.renderX)*weight;p.renderZ+=(p.z-p.renderZ)*weight;
      return {...p,x:p.renderX,z:p.renderZ};
    });
  }
  return {tick,stop,avatar:()=>avatar};
})();
