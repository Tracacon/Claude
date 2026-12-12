window.ZusammenProbe=(()=>{
  let socket,self,last=0,isAdmin=false,lastUi=0,positionState=null, attempt=0, lastPose="", lastPacket=0, sendAt=0, mapVersion=0;
  const peers=new Map(), muted=new Set();
  const byId=id=>document.getElementById(id);
  const chat=byId("probe-chat"), form=byId("probe-form"), log=byId("probe-log");
  const input=byId("probe-message"), status=byId("probe-status"), connections=byId("probe-peer-list");
  const retryBox=byId("probe-retry"), ownName=byId("probe-own-name"), feedback=byId("probe-feedback");
  const leave=byId("probe-leave"), comp=byId("probe-compact"),tools=byId("probe-tools");
  const reportBtn=byId("probe-reports"),review=byId("probe-report-list");
  const dialog=byId("avatar-dialog"), canvas=byId("avatar-preview"), angle=byId("avatar-angle");
  const asModel=TourAvatar.normalize;
  let avatar=asModel(null),draft=avatar, storageKey="tc-das-k-figur-v1";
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
  byId("avatar-open").onclick=()=>{draft=asModel(avatar);angle.value=0;paintFields();dialog.showModal();};
  byId("avatar-confirm").onclick=()=>{
    avatar=asModel(draft);
    try{localStorage.setItem(storageKey,JSON.stringify(avatar));}catch{/* optional */}
    dialog.close();
  };
  byId("avatar-cancel").onclick=()=>dialog.close();
  angle.addEventListener("input",paintAvatar);
  let swipe;
  canvas.addEventListener("pointerdown",e=>{swipe=e.clientX;canvas.setPointerCapture(e.pointerId);});
  canvas.addEventListener("pointermove",e=>{if(swipe===undefined)return;angle.value=(Number(angle.value)+(e.clientX-swipe)*1.5+360)%360;swipe=e.clientX;paintAvatar();});
  for(const ev of ["pointerup","pointercancel"])canvas.addEventListener(ev,()=>{swipe=undefined;});
  function send(type,fields){if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify({type,...fields}));}
  // Der Chat liegt wie bei einem Stream durchsichtig rechts über dem Bild und lässt Berührungen durch.
  // Erst „Chat“ öffnet das Feld zum Schreiben, die Gästeliste und Stumm/Blockieren/Melden.
  document.querySelector("#play-screen .board")?.append(chat);
  function setOpen(open){
    tools.hidden=!open;chat.classList.toggle("open",open);
    comp.textContent=open?"Schließen":"Schreiben";comp.setAttribute("aria-expanded",String(open));
    if(open)log.scrollTop=log.scrollHeight;
  }
  comp.onclick=()=>setOpen(tools.hidden);
  // „Chat“ blendet den ganzen Chat ein oder aus; die Wahl bleibt auf diesem Gerät gespeichert.
  const toggle=byId("probe-toggle"), onlineBox=byId("online-count"), onlineText=byId("online-text");
  function setShown(shown){
    if(!shown)setOpen(false);
    chat.classList.toggle("off",!shown);toggle.setAttribute("aria-pressed",String(shown));
    toggle.textContent=shown?"Chat":"Chat aus";
    try{localStorage.setItem("tc-das-k-chat",shown?"1":"0");}catch{/* optional */}
  }
  toggle.onclick=()=>setShown(chat.classList.contains("off"));
  let chatShown=true;
  try{chatShown=localStorage.getItem("tc-das-k-chat")!=="0";}catch{/* optional */}
  setShown(chatShown);
  function online(count){
    onlineBox.hidden=count===null;
    if(count!==null)onlineText.textContent=count+" im Rundgang";
  }
  // Jeder Gast bekommt aus seiner Kennung eine feste, gut lesbare Schriftfarbe.
  function nameColor(id){
    let hash=0;
    for(const ch of String(id))hash=(hash*31+ch.charCodeAt(0))>>>0;
    return "hsl("+hash%360+" 90% 72%)";
  }
  function button(label,action){
    const e=document.createElement("button");e.type="button";e.textContent=label;e.onclick=action;return e;
  }
  function hideSender(id){for(const row of log.children)if(row.dataset.sender===id)row.hidden=true;}
  function renderLine(p){
    if(muted.has(p.id))return;
    const li=document.createElement("li"),name=document.createElement("b");
    name.textContent=p.name+": ";name.style.color=nameColor(p.id);
    li.append(name,document.createTextNode(p.text));
    setTimeout(()=>li.classList.add("probe-old"),45_000);
    if(p.id!==self){
      const quiet=button("Stumm",()=>{muted.add(p.id);hideSender(p.id);});
      quiet.setAttribute("aria-label",p.name+" stummschalten");
      const block=button("Blockieren",()=>send("block",{id:p.id}));
      const report=button("Melden",()=>send("report",{mid:p.mid}));
      const actions=document.createElement("span");actions.className="probe-mod";
      actions.append(quiet," ",block," ",report);li.append(" ",actions);
    }
    li.dataset.sender=p.id;li.dataset.message=p.mid;log.append(li);
    while(log.children.length>24)log.firstElementChild.remove();
    log.scrollTop=log.scrollHeight;
  }
  function stop(){
    ++attempt;
    roster="";const old=socket;socket=null;self=null;peers.clear();mapVersion++;muted.clear();
    chat.hidden=true;online(null);connections.replaceChildren();retryBox.replaceChildren();log.replaceChildren();
    review.hidden=true;review.replaceChildren();old?.close();
  }
  leave.onclick=()=>window.dispatchEvent(new Event("rundgang-zurueck"));

  reportBtn.onclick=async()=>{
    if(!isAdmin)return;
    try{
      const response=await fetch("/api/rundgang/raum/besucher-das-k/meldungen",{cache:"no-store"});
      if(!response.ok)throw Error();
      const entries=await response.json();
      review.replaceChildren();
      for(const e of entries){const li=document.createElement("li");li.textContent=e.name+": "+e.text;review.append(li);}
      review.hidden=false;if(!entries.length){const li=document.createElement("li");li.textContent="Keine Meldungen";review.append(li);}
    }catch{status.textContent="Meldungen sind gerade nicht erreichbar.";}
  };
  fetch("/api/rundgang/zugang",{cache:"no-store"}).then(async response=>{
    if(response.ok)isAdmin=(await response.json()).role==="admin";
    reportBtn.hidden=!isAdmin;
  }).catch(()=>{});
  function offline(message){
    peers.clear();mapVersion++;connections.replaceChildren();input.disabled=true;online(null);
    status.textContent=message;
    retryBox.replaceChildren(button("Erneut verbinden",join));
  }
  async function join(){
    stop();
    const current=attempt;chat.hidden=false;ownName.textContent="";feedback.textContent="";
    status.textContent="Verbinde …";input.disabled=true;
    setOpen(false);
    try{
      const guest=await fetch("/api/rundgang/gast",{method:"POST",cache:"no-store"});
      if(current!==attempt)return;
      if(guest.status===429){offline("Viele Leute starten gerade. Versuche es in einem Moment erneut.");return;}
      if(!guest.ok)throw Error();
      const url=new URL("/api/rundgang/raum/besucher-das-k",location.href);
      url.protocol=location.protocol==="https:"?"wss:":"ws:";
      lastPose="";lastPacket=0;sendAt=0;
      const ws=new WebSocket(url);socket=ws;
      ws.addEventListener("close",e=>{
        if(ws!==socket)return;
        offline(e.code===4001?"Der Rundgang ist in einem anderen Tab geöffnet.":"Nicht verbunden. Du kannst weiterlaufen und es erneut versuchen.");
      });
      ws.addEventListener("message",e=>{
        if(ws!==socket)return;
        const p=JSON.parse(e.data);
        if(p.type==="hello"){
          self=p.id; input.disabled=false;
          ownName.textContent="Du bist "+p.name;
        }
        if(p.type==="count"){status.textContent="";online(p.count);}
        if(p.type==="peer"){
          mapVersion++;
          if(DasK.canStand(p.x,p.z)){
            const old=peers.get(p.id);
            peers.set(p.id,{...p,renderX:old?.renderX??p.x,renderZ:old?.renderZ??p.z});
          }else peers.delete(p.id);
        }
        if(p.type==="reset"){
          window.dispatchEvent(new CustomEvent("rundgang-position-korrigieren",{detail:p}));
          lastPose="";
        }
        if(p.type==="gone"||p.type==="blocked"){peers.delete(p.id);mapVersion++;}
        if(p.type==="blocked"){muted.add(p.id);hideSender(p.id);feedback.textContent="Gast blockiert.";}
        if(p.type==="chat")renderLine(p);
        if(p.type==="reported")feedback.textContent="Nachricht ans Team gemeldet.";
      });
    }catch{if(current===attempt)offline("Rundgang gerade nicht online erreichbar.");}
  }
  form.addEventListener("submit",e=>{
    e.preventDefault();
    if(input.disabled||!input.value.trim())return;
    if(Date.now()-sendAt<1900){feedback.textContent="Warte kurz, bevor du die nächste Nachricht sendest.";return;}
    feedback.textContent="";
    send("chat",{text:input.value});sendAt=Date.now();input.value="";
  });
  setInterval(()=>{
    if(socket?.readyState!==WebSocket.OPEN||socket.bufferedAmount>=2048||!positionState)return;
    const packet=JSON.stringify({...positionState,avatar});
    const now=Date.now();
    if(packet!==lastPose){
      socket.send('{"type":"pose",'+packet.slice(1));lastPose=packet;lastPacket=now;
    }else if(now-lastPacket>20_000){send("ping",{});lastPacket=now;}
  },110);
  let roster="";
  function tick(position,look,moving){
    positionState={x:position.x,z:position.z,heading:look.yaw,moving};
    const now=performance.now();
    const weight=1-Math.exp(-Math.min(now-(last||now),120)/86);last=now;
    if(!chat.hidden&&now-lastUi>600){
      lastUi=now;
      const peersHere=[...peers.values()];
      const next=JSON.stringify(peersHere.map(peer=>{
        const area=DasK.regionAt(peer.x,peer.z)?.name??"DAS K";
        return [peer.id,peer.name,area,Math.round(DasK.distance(peer,position)*DasK.metresPerUnit)];
      }));
      if(socket?.readyState===WebSocket.OPEN&&next!==roster&&!connections.contains(document.activeElement)){
        roster=next;
        const rows=JSON.parse(next).map(([id,name,area,metres])=>{
          const row=document.createElement("div");
          const mention=button(name,()=>{input.value="@"+name+" ";input.focus();});
          mention.style.color=nameColor(id);
          mention.setAttribute("aria-label",name+" im Raumchat ansprechen");
          const block=button("Blockieren",()=>send("block",{id}));
          block.setAttribute("aria-label",name+" blockieren");
          row.append(mention,document.createTextNode(" "+area+" · "+metres+" m "),block);
          return row;
        });
        connections.replaceChildren(...rows);
      }
    }
    return [...peers.values()].map(p=>{
      p.renderX+=(p.x-p.renderX)*weight;p.renderZ+=(p.z-p.renderZ)*weight;
      return {...p,x:p.renderX,z:p.renderZ};
    });
  }
  return {tick,stop,join,mapVersion:()=>mapVersion,visitors:()=>[...peers.values()],avatar:()=>avatar};
})();
