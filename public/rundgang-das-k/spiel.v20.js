(() => {
  const ui = Object.fromEntries([...document.querySelectorAll("[id]")].map(node=>[node.id,node]));
  const panel=ui.panel;
  const mapScene=ui.scene;
  const walkScene=ui["walk-input"];
  const mapStage=PaperStage.make(mapScene);
  const walkStage=DasKRundgang.make(ui["walk-gl"],walkScene);
  let scene=mapScene;
  const {stations,spawn,distance,regionAt,metresPerUnit}=DasK;
  const termin=new URLSearchParams(location.search).get("termin");
  const resumeKey=termin?"tracacon-tour-return:"+termin:null;
  const navigation=()=>ZusammenProbe.stand()?DasK.dealerNavigation:DasK;
  let restoredLocally=false;
  let rerouteAt=0;
  const soundKey="tracacon-das-k-ton-v1";
  const defaultLook={yaw:0,pitch:-.07};
  const normalizeAngle=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
  const limitPitch=pitch=>Math.max(-.82,Math.min(.98,pitch));
  const mouseLookMaxStep=120;
  const mouseLookYawSensitivity=.0024;
  const mouseLookPitchSensitivity=.0021;
  function applyMouseLookDelta(look,dx,dy){
    const mx=Math.max(-mouseLookMaxStep,Math.min(mouseLookMaxStep,Number(dx)||0));
    const my=Math.max(-mouseLookMaxStep,Math.min(mouseLookMaxStep,Number(dy)||0));
    return {
      yaw:normalizeAngle(look.yaw+mx*mouseLookYawSensitivity),
      pitch:limitPitch(look.pitch-my*mouseLookPitchSensitivity),
    };
  }
  window.DasKMouseLook={applyDelta:applyMouseLookDelta,limitPitch,maxStep:mouseLookMaxStep};
  const eventUrl="https://www.tracacon.de/event/new-year-cardshow-stuttgart-03-01-2027-9/register";

  function readStorage(key){
    try { return localStorage.getItem(key); }
    catch { return null; }
  }
  function writeStorage(key,value){
    try { localStorage.setItem(key,value); }
    catch { /* The game can run in a browser with storage disabled. */ }
  }
  const challengeKey="tracacon-das-k-haendler-legetrick-v1:"+termin;
  const collected=new Set((readStorage(challengeKey)??"").split(",").filter(id=>/^stand-\d+$/.test(id)));
  let challengeReady=false;
  const challengeCount=()=>Staende.challenge().filter(entry=>collected.has(entry.station.id)).length;
  function paintCollection(){
    const total=Staende.challenge().length, done=challengeCount();
    ui["challenge-count"].textContent=challengeReady?done+"/"+total:"";
    ui["challenge-button"].setAttribute("aria-label","Sammelpass im Rundgang, "+done+" von "+total+" Ständen");
  }
  Staende.ready.then(()=>{challengeReady=true;paintCollection();});
  function newGame(){
    return { position:{...spawn}, look:{...defaultLook} };
  }

  let game=newGame();
  let behind=false, behindTouched=false, beforeSeatCamera=null;
  ui["camera-mode"].addEventListener("click",()=>{
    if(!isWalking())return;
    behindTouched=true;
    behind=!behind;
    ui["camera-mode"].setAttribute("aria-pressed",String(behind));
    announce(behind?"Kamera hinter deiner Figur":"Ich-Perspektive");
  });
  let mode=null;
  let editing=false;
  let path=[];
  let arrival=null;
  let near=null;
  let overview=false;
  let facing=1;
  let moving=false;
  let animationId=0;
  let lastFrame=0;
  let toastTimer=0;
  let restoreFocus=null;
  let drag=null;
  let hasLooked=false;
  const canMouseLook=typeof walkScene?.requestPointerLock==="function"
    &&(!window.matchMedia||window.matchMedia("(pointer: fine)").matches);
  let pointerLockActive=false;
  let pointerLockExitedAt=-Infinity;
  const isMouseLocked=()=>typeof document.pointerLockElement!=="undefined"&&document.pointerLockElement===walkScene;
  function syncMouseLookUi(){
    const locked=isMouseLocked();
    if(pointerLockActive&&!locked)pointerLockExitedAt=performance.now();
    pointerLockActive=locked;
    if(ui["play-screen"])ui["play-screen"].dataset.mouselook=locked?"on":"off";
    if(ui["walk-crosshair"])ui["walk-crosshair"].hidden=!locked;
    if(ui["mouselook-button"]){
      ui["mouselook-button"].hidden=!canMouseLook||!isWalking();
      ui["mouselook-button"].setAttribute("aria-pressed",String(locked));
      ui["mouselook-button"].textContent=locked?"Maus-Blick · Esc":"Maus-Blick";
    }
  }
  function releaseMouseLook(){
    if(!isMouseLocked())return;
    try{document.exitPointerLock?.();}
    catch{ /* Pointer Lock exit may not be supported. */ }
  }
  function enterMouseLook(){
    if(!canMouseLook||!mode||!isWalking()||panel.open||editing)return;
    drag=null;
    clearCourse();
    walkScene.focus({preventScroll:true});
    try{
      const req=walkScene.requestPointerLock();
      if(req&&typeof req.catch==="function")req.catch(()=>{});
    }catch{ /* Pointer Lock can be declined by the browser. */ }
  }
  if(ui["mouselook-button"]){
    ui["mouselook-button"].addEventListener("click",()=>{
      if(isMouseLocked())releaseMouseLook();
      else enterMouseLook();
    });
  }
  if(canMouseLook&&ui["walk-hint"]){
    ui["walk-hint"].textContent="Doppelklick für Maus-Blick oder Ziehen";
  }
  const qualityKey="tracacon-das-k-grafik-v1";
  let quality=readStorage(qualityKey)==="light"?"light":"sharp";
  const figureKey="tracacon-das-k-legetrick-v1";
  let figures=readStorage(figureKey)!=="off";
  let sound=readStorage(soundKey)!=="off";
  let audioContext,audioBus,airBus,noiseBuffer,airSource;
  let stride=0, stepIndex=0;
  let audioReady=false;
  const soundButton=ui["sound-toggle"];
  const daniKey="tracacon-das-k-dani-v1";
  let daniMoving=readStorage(daniKey)!=="off";
  let daniClock=0, patrolClock=0;
  const pressed=new Set();
  const pointers=new Map();
  const fastKey="tracacon-das-k-fast-v1";
  const fastMultiplier=2.5;
  let fastMode=readStorage(fastKey)==="on";
  const actuallyFast=()=>fastMode||pressed.has("shift");
  function paintSpeed(){
    const fast=actuallyFast();
    ui["fast-button"].setAttribute("aria-pressed",String(fast));
    ui["fast-button"].title=fast?"Fast-Modus aktiv (2,5×)":"Fast-Modus einschalten oder Umschalt halten";
  }
  function toggleSpeed(){
    fastMode=!fastMode;
    writeStorage(fastKey,fastMode?"on":"off");
    paintSpeed();
    announce(fastMode?"Fast-Modus ein: 2,5-fache Geschwindigkeit.":"Fast-Modus aus.");
  }

  function node(tag,className,value){
    const el=document.createElement(tag);
    if(className)el.className=className;
    if(value)el.textContent=value;
    return el;
  }
  function button(text,action,style="primary"){
    const btn=node("button","button "+style,text);
    btn.type="button";
    btn.addEventListener("click",action);
    return btn;
  }
  function announce(message){
    ui["game-status"].textContent=message;
  }
  function toast(message,ms=2500){
    announce(message);
    ui.toast.textContent=message;
    ui.toast.hidden=false;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>ui.toast.hidden=true,ms);
  }
  function clearCourse(){
    path=[];
    arrival=null;
  }
  function clearInput(){
    pressed.clear();
    paintSpeed();
    pointers.clear();
    drag=null;
    moving=false;
  }

  function isWalking(){
    return !!walkStage?.isAvailable()&&!overview;
  }
  function updateView(){
    const walking=isWalking();
    if(!walking)releaseMouseLook();
    scene=walking?walkScene:mapScene;
    ui["walk-view"].hidden=!walking;
    ui["walk-hint"].hidden=!walking||hasLooked;
    ui["turn-hint"].hidden=!walking;
    mapScene.hidden=walking;
    ui["play-screen"].dataset.view=walking?"walk":"overview";
    ui["zoom-button"].setAttribute("aria-pressed",String(overview));
    ui["zoom-button"].lastElementChild.textContent=overview&&walkStage?.isAvailable()?"3D-Rundgang":"Übersicht";
    syncMouseLookUi();
  }
  function pointOfView(point){
    return Math.atan2(point.x-game.position.x,game.position.z-point.z);
  }
  function dismissLookHint(){
    if(hasLooked)return;
    hasLooked=true;
    ui["walk-hint"].hidden=true;
  }
  function lookToward(point,dt){
    if(distance(game.position,point)<.015)return;
    const weight=1-Math.exp(-dt*12);
    game.look.yaw=normalizeAngle(game.look.yaw+normalizeAngle(pointOfView(point)-game.look.yaw)*weight);
    game.look.pitch+= (defaultLook.pitch-game.look.pitch)*weight;
  }
  function faceStage(station){
    if(isWalking()&&(station?.id==="stage"||station?.dealer||station?.stand)){
      game.look.yaw=station.id==="stage"&&DasK.surfaceHeight(game.position.x,game.position.z)>1.35
        ?Math.PI+(DasK.stage.angle??0)*Math.PI/180:pointOfView(station.actor??station.tableSign??station.stand?.sign??DasK.stage);
      game.look.pitch=defaultLook.pitch;
    }
  }
  function paintSound(){
    soundButton.setAttribute("aria-label",sound&&audioReady?"Ton ausschalten":"Ton einschalten");
    soundButton.title=sound?(audioReady?"Ton an":"Ton einschalten"):"Ton aus";
    soundButton.setAttribute("aria-pressed",String(sound));
    soundButton.dataset.muted=String(!sound);
  }
  function updateMix(){
    LokalMusik.setAllowed(sound&&!!mode&&!document.hidden);
    if(!audioContext||!audioBus)return;
    const now=audioContext.currentTime;
    audioBus.gain.setTargetAtTime(sound&&mode&&!document.hidden ? .84 : 0,now,.055);
    const room=regionAt(game.position.x,game.position.z);
    const level=room?.tone==="festsaal"?.053:room?.tone==="plaza"?.054:.04;
    airBus?.gain.setTargetAtTime(level,now,.29);
  }
  function unlockAudio(){
    if(!sound)return;
    if(audioContext?.state==="running"&&audioReady){updateMix();return;}
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)return;
    try{
      if(!audioContext){
        audioContext=new Audio();
        audioBus=audioContext.createGain();
        audioBus.gain.value=0;
        audioBus.connect(audioContext.destination);
        const size=Math.round(audioContext.sampleRate*3);
        noiseBuffer=audioContext.createBuffer(1,size,audioContext.sampleRate);
        const data=noiseBuffer.getChannelData(0);
        let seed=38127;
        for(let i=0;i<size;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed/2147483648-1;}
        airSource=audioContext.createBufferSource();
        airSource.buffer=noiseBuffer;
        airSource.loop=true;
        const low=audioContext.createBiquadFilter();
        low.type="lowpass";low.frequency.value=555;
        const high=audioContext.createBiquadFilter();
        high.type="highpass";high.frequency.value=110;
        airBus=audioContext.createGain();
        airBus.gain.value=0;
        airSource.connect(low).connect(high).connect(airBus).connect(audioBus);
        airSource.start();
      }
      audioContext.resume().then(()=>{
        audioReady=true;
        paintSound();
        updateMix();
      }).catch(()=>{});
      updateMix();
    }catch{ /* The silent walkthrough remains available. */ }
  }
  function cue(style="stamp"){
    if(!sound||!audioBus)return;
    const notes=style==="stamp"?[440,554,659]:[330,440];
    for(const [i,hz] of notes.entries()){
      const oscillator=audioContext.createOscillator(), envelope=audioContext.createGain();
      const t=audioContext.currentTime+i*.065;
      oscillator.type="sine";
      oscillator.frequency.value=hz;
      envelope.gain.setValueAtTime(.0001,t);
      envelope.gain.exponentialRampToValueAtTime(.095,t+.014);
      envelope.gain.exponentialRampToValueAtTime(.0001,t+.25);
      oscillator.connect(envelope).connect(audioBus);
      oscillator.start(t);oscillator.stop(t+.26);
    }
  }
  function footstep(){
    if(!sound||!audioReady||!audioBus||overview||document.hidden)return;
    const room=regionAt(game.position.x,game.position.z);
    const height=DasK.surfaceHeight(game.position.x,game.position.z);
    const wood=room?.tone==="festsaal";
    const source=audioContext.createBufferSource(), low=audioContext.createBiquadFilter();
    const env=audioContext.createGain(), heel=audioContext.createOscillator(), tap=audioContext.createGain();
    const index=++stepIndex%11,t=audioContext.currentTime;
    source.buffer=noiseBuffer;
    low.type="lowpass";
    low.frequency.value=(wood?590:room?.tone==="plaza"?1500:840)+index*25;
    const dur=wood?.13:.10;
    env.gain.setValueAtTime(.001,t);
    env.gain.linearRampToValueAtTime(height>0?.25:.20,t+.012);
    env.gain.exponentialRampToValueAtTime(.001,t+dur);
    heel.type="sine";heel.frequency.setValueAtTime((height>0?110:130)+index*3,t);
    heel.frequency.exponentialRampToValueAtTime(58,t+.071);
    tap.gain.setValueAtTime(.001,t);tap.gain.linearRampToValueAtTime(wood?.047:.033,t+.008);
    tap.gain.exponentialRampToValueAtTime(.001,t+.082);
    source.connect(low).connect(env).connect(audioBus);
    heel.connect(tap).connect(audioBus);
    source.start(t,index*.21,dur+.02);heel.start(t);heel.stop(t+.09);
  }
  function enableSoundForMusic(){
    if(!sound){sound=true;writeStorage(soundKey,"on");}
    unlockAudio();
    updateMix();
    paintSound();
  }
  function toggleSound(){
    // A suspended browser context can be unlocked by an explicit tap without muting.
    sound=sound&&!audioReady?true:!sound;
    writeStorage(soundKey,sound?"on":"off");
    if(sound){unlockAudio();cue("welcome");}
    updateMix();
    paintSound();
    announce(sound?"Ton eingeschaltet.":"Ton ausgeschaltet.");
  }
  soundButton.addEventListener("click",toggleSound);
  paintSound();
  function start(saved,showAvatar=false){
    if(panel.open)panel.close();
    mode="explore";
    game=newGame();
    if(saved){
      game.position={x:saved.x,z:saved.z};game.look={yaw:saved.yaw,pitch:saved.pitch};
    }
    restoredLocally=Boolean(saved);
    clearCourse();
    clearInput();
    near=null;
    facing=1;
    overview=saved?.overview===true;
    behindTouched=false;
    behind=saved?.behind===true||showAvatar;ui["camera-mode"].setAttribute("aria-pressed",String(behind));
    updateView();
    ui.interact.hidden=true;
    ui.toolbar.hidden=false;
    ui["title-screen"].hidden=true;
    ui["play-screen"].hidden=false;
    ui.toast.hidden=true;
    scene.focus({preventScroll:true});
    lastFrame=0;
    if(!animationId)animationId=requestAnimationFrame(frame);
    announce("Rundgang gestartet.");
    stride=.33;
    unlockAudio();
    cue("welcome");
  }
  function goToTitle(){
    releaseMouseLook();
    ZusammenProbe.stop();
    if(panel.open)panel.close();
    clearInput();
    clearCourse();
    mode=null;
    updateMix();
    ui["title-screen"].hidden=false;
    ui["play-screen"].hidden=true;
    ui.toolbar.hidden=true;
    ui.explore.focus({preventScroll:true});
  }
  window.addEventListener("rundgang-zurueck",goToTitle);
  function openEditor(){
    if(!editorEnabled)return;
    releaseMouseLook();
    if(panel.open)closePanel();
    editing=true;
    clearCourse();
    clearInput();
    ui.toolbar.hidden=true;
    ui["title-screen"].hidden=true;
    ui["play-screen"].hidden=true;
    DasKEditor.open(mode?game.position:spawn,()=>{
      editing=false;
      ui.toolbar.hidden=!mode;
      ui["play-screen"].hidden=!mode;
      ui["title-screen"].hidden=!!mode;
      lastFrame=0;
      if(mode){
        scene.focus({preventScroll:true});
        if(!animationId)animationId=requestAnimationFrame(frame);
      }else ui["editor-open"].focus({preventScroll:true});
    });
  }
  function guideTo(target,interactWhenClose=false){
    if(ZusammenProbe.seat?.()||ZusammenProbe.seatPending?.())return;
    if(!ZusammenProbe.stand()&&DasK.restrictedAt(target.x,target.z)){
      clearCourse();
      toast("Dieser Bereich ist für Händler reserviert.");
      return;
    }
    if(distance(game.position,target)<.89&&target.id&&(!target.stand||navigation().clearLine(game.position,target))){
      clearCourse();
      faceStage(target);
      if(interactWhenClose)showStation(target);
      else toast("Du bist da. Drück E für Infos oder tippe auf die Markierung.");
      return;
    }
    const next=navigation().route(game.position,target);
    if(!next.length){
      toast("Dorthin führt von hier aus kein begehbarer Weg.");
      return;
    }
    path=next;
    arrival=target.id?{station:target,interactWhenClose}:null;
    if(target.id){
      let metres=0,last=game.position;
      for(const point of next){
        metres+=distance(last,point)*metresPerUnit;
        last=point;
      }
      toast("Weg zu "+target.name+" · "+Math.round(metres)+" m im Spiel");
    }
    scene.focus({preventScroll:true});
  }

  function openPanel(kicker,title,{text,wide=false}={}){
    releaseMouseLook();
    clearInput();
    panel.classList.toggle("wide",wide);
    ui["panel-kicker"].textContent=kicker;
    const header=node("div");
    const heading=node("h2",null,title);
    heading.id="panel-title";
    heading.tabIndex=-1;
    header.append(heading);
    if(text)header.append(node("p","panel-copy",text));
    ui["panel-body"].replaceChildren();
    ui["panel-body"].append(header);
    if(!panel.open){
      restoreFocus=document.activeElement;
      panel.showModal();
    }
    heading.focus();
  }
  function actions(...buttons){
    const bar=node("div","panel-actions");
    bar.append(...buttons);
    ui["panel-body"].append(bar);
  }
  window.addEventListener("rundgang-binder-ansehen",event=>{
    if(!ZusammenProbe.seat?.())return;
    const {href,title}=event.detail??{};
    if(typeof href!=="string"||!/^\/(de|en)\/u\/[^/]+\/binder\/[0-9a-f-]{36}$/i.test(href))return;
    openPanel("Virtueller Tauschtisch",String(title??"Binder").slice(0,100),{wide:true});
    const frame=document.createElement("iframe");frame.className="trade-binder-frame";
    frame.title="Geteilter Binder";frame.src=href+"?imRundgang=1";frame.referrerPolicy="same-origin";
    frame.setAttribute("sandbox","allow-scripts allow-same-origin allow-forms");
    ui["panel-body"].append(frame);
    actions(button("Zurück zum Tisch",closePanel));
  });
  function closePanel(){
    if(panel.open)panel.close();
  }
  panel.addEventListener("close",()=>{
    panel.querySelector?.(".trade-binder-frame")?.remove();
    if(!mode||panel.open)return;
    if(restoreFocus instanceof HTMLElement&&restoreFocus!==document.body&&restoreFocus.getClientRects().length){
      restoreFocus.focus({preventScroll:true});
    }else scene.focus({preventScroll:true});
    restoreFocus=null;
  });
  ui["panel-close"].addEventListener("click",closePanel);

  function showMap(){
    openPanel("DAS K · Kornwestheim","Wo möchtest du hin?",{
      text:"Wähle eine Station oder vergrößere und verschiebe den Ausschnitt.",wide:true,
    });
    const layout=node("div","map-layout");
    const mapWrap=node("div","map-canvas-wrap");
    const map=node("canvas");
    map.id="route-map";
    map.setAttribute("aria-hidden","true");
    const controls=node("div","map-controls");
    const viewport={zoom:1,x:DasK.extent.x/2,z:DasK.extent.z/2};
    let drawing,dragging=null;
    const redraw=()=>{
      drawing=PaperStage.drawMap(map,game.position,[],viewport,ZusammenProbe.visitors());
      Object.assign(viewport,drawing.center);
      map.classList.toggle("zoomed",viewport.zoom>1);
      smaller.disabled=viewport.zoom<=1;
      larger.disabled=viewport.zoom>=2.6;
      full.disabled=viewport.zoom<=1;
    };
    const zoom=factor=>{
      viewport.zoom=Math.min(2.6,Math.max(1,viewport.zoom*factor));
      redraw();
    };
    const smaller=button("−",()=>zoom(1/1.35),"quiet");
    smaller.setAttribute("aria-label","Karte verkleinern");
    const larger=button("+",()=>zoom(1.35),"quiet");
    larger.setAttribute("aria-label","Karte vergrößern");
    const full=button("Gesamtplan",()=>{
      viewport.zoom=1;
      viewport.x=game.position.x;
      viewport.z=game.position.z;
      redraw();
    },"quiet");
    controls.append(smaller,larger,full);
    mapWrap.append(map,controls);
    const list=node("div","map-list");
    const choose=station=>{
      ZusammenProbe.cancelSeatWalk?.();closePanel();
      guideTo(station,!!station.stand);
    };
    for(const s of stations.filter(s=>!s.stand)){
      const btn=node("button",null,s.mapLabel);
      btn.type="button";
      btn.addEventListener("click",()=>choose(s));
      list.append(btn);
    }
    if(Staende.stations.length){
      list.append(node("h3","map-list-heading","Händlerstände"));
      for(const s of Staende.stations){
        const mark=Staende.challengeStand(s.stand.number);
        const btn=node("button",mark?"stand-map-stop challenge-map-stop":"stand-map-stop",mark?"★ "+s.mapLabel:s.mapLabel);
        btn.type="button";
        btn.addEventListener("click",()=>choose(s));
        list.append(btn);
      }
    }
    layout.append(mapWrap,list);
    ui["panel-body"].append(layout);
    redraw();
    let seen=ZusammenProbe.mapVersion(), standsSeen=Staende.version();
    const update=setInterval(()=>{
      if(!panel.open||!map.isConnected){clearInterval(update);return;}
      const version=ZusammenProbe.mapVersion();
      const nextStands=Staende.version();
      if(version!==seen||nextStands!==standsSeen){seen=version;standsSeen=nextStands;redraw();}
    },200);

    map.addEventListener("pointerdown",event=>{
      if(event.button!==0||dragging)return;
      dragging={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};
      map.setPointerCapture(event.pointerId);
    });
    map.addEventListener("pointermove",event=>{
      if(dragging?.id!==event.pointerId||viewport.zoom<=1)return;
      const dx=event.clientX-dragging.x,dy=event.clientY-dragging.y;
      if(!dragging.moved&&Math.hypot(dx,dy)<5)return;
      const rect=map.getBoundingClientRect();
      viewport.x=Math.min(DasK.extent.x,Math.max(0,viewport.x-dx*map.width/rect.width/drawing.scale));
      viewport.z=Math.min(DasK.extent.z,Math.max(0,viewport.z-dy*map.height/rect.height/drawing.scale));
      dragging={id:event.pointerId,x:event.clientX,y:event.clientY,moved:true};
      redraw();
    });
    map.addEventListener("pointerup",event=>{
      if(dragging?.id!==event.pointerId)return;
      const moved=dragging.moved;
      dragging=null;
      if(moved)return;
      const rect=map.getBoundingClientRect();
      const mark=drawing.pick((event.clientX-rect.left)*map.width/rect.width,(event.clientY-rect.top)*map.height/rect.height);
      if(mark)choose(mark);
    });
    for(const event of ["pointercancel","lostpointercapture"]){
      map.addEventListener(event,e=>{if(dragging?.id===e.pointerId)dragging=null;});
    }
  }

  function toggleOverview(){
    overview=!overview;
    clearInput();
    updateView();
    if(!panel.open)scene.focus({preventScroll:true});
  }
  function showMenu(){
    openPanel("DAS K · Kornwestheim","Rundgang-Menü",{
      text:isWalking()
        ?(canMouseLook
          ?"Lauf mit WASD. Klick auf Maus-Blick oder mach einen Doppelklick ins Bild, um dich frei mit der Maus umzusehen (Esc für den Mauszeiger). Mit E öffnest du Infos zum Ort."
          :"Lauf mit WASD oder dem Steuerkreuz. Zieh im Bild, um dich umzusehen. Mit E öffnest du Infos zum Ort.")
        :"Lauf mit WASD oder den Pfeiltasten. Tippe einen Ort an oder drück E für Infos.",
    });
    const toggler=button(daniMoving?"Dani stehen lassen":"Dani weiterlaufen lassen",()=>{
      daniMoving=!daniMoving;
      writeStorage(daniKey,daniMoving?"on":"off");
      showMenu();
    },"quiet");
    const tickets=node("a","button quiet","Messeinfos & Tickets");
    tickets.href=eventUrl;
    tickets.target="_blank";
    tickets.rel="noopener noreferrer";
    const audio=button(sound&&audioReady?"Ton ausschalten":"Ton einschalten",()=>{
      toggleSound();showMenu();
    },"quiet");
    const overviewToggle=button(overview?"3D-Rundgang anzeigen":"2D-Übersicht anzeigen",()=>{
      toggleOverview();closePanel();
    },"quiet");
    const speed=button(fastMode?"Fast-Modus aus":"Fast-Modus an",()=>{toggleSpeed();showMenu();},"quiet");
    const graphics=button(quality==="sharp"?"Grafik: Scharf":"Grafik: Flüssig",()=>{
      quality=quality==="sharp"?"light":"sharp";
      writeStorage(qualityKey,quality);
      showMenu();
    },"quiet");
    graphics.title="Scharf für mehr Details. Flüssig für schwächere Geräte.";
    const group=(title,choices)=>{
      const section=node("section","rundgang-menu-group");
      const heading=node("h3",null,title);
      const grid=node("div","rundgang-menu-grid");
      grid.append(...choices);
      section.append(heading,grid);
      ui["panel-body"].append(section);
    };
    group("Entdecken",[button("Weiter erkunden",closePanel),button("Karte öffnen",showMap,"quiet"),
      button("Sammelpass öffnen",showChallenge,"quiet"),tickets]);
    const figureDisplay=button(figures?"Figuren ausblenden":"Figuren einblenden",()=>{
      figures=!figures;
      writeStorage(figureKey,figures?"on":"off");
      showMenu();
    },"quiet");
    const choices=[audio,speed,graphics,figureDisplay,...(figures?[toggler]:[])];
    if(walkStage?.isAvailable())choices.unshift(overviewToggle);
    group("Einstellungen",choices);
    ui["panel-body"].append(LokalMusik.controls(enableSoundForMusic));
    group("Rundgang",[button("Zum Startbild",goToTitle,"quiet"),
      ...(editorEnabled?[button("Grundriss bearbeiten",openEditor,"quiet")]:[])]);
  }

  function showChallenge(){
    const stops=Staende.challenge();
    const complete=stops.length>0&&challengeCount()===stops.length;
    openPanel("Sammelpass · Rundgang",complete?"Alle Stände besucht!":"Händler-Challenge",{
      text:!challengeReady?"Die Händlerstände werden geladen …":!stops.length?"Die teilnehmenden Stände sind gerade nicht verfügbar. Versuch es nach dem Neuladen noch einmal.":"Besuche die echten Händlerstände mit Legetrick-Figuren. Deinen Stempel holst du direkt am Stand. Dieser Sammelpass bleibt auf diesem Gerät. Vor Ort zählen nur die QR-Codes an den Ständen.",
    });
    if(!challengeReady){
      const loading=ui["panel-body"].firstElementChild;
      Staende.ready.then(()=>{if(panel.open&&ui["panel-body"].firstElementChild===loading)showChallenge();});
    }
    const grid=node("div","challenge-grid");
    for(const entry of stops){
      const {station,portraits}=entry;
      const done=collected.has(station.id);
      const card=node("button","challenge-card");
      card.type="button";
      const image=node("img");
      image.src=portraits[0].src;
      image.alt="";
      const copy=node("span");
      copy.append(node("strong",null,station.name),
        node("small",null,done?"✓ Gesammelt":"Weg zum Stand zeigen"));
      card.append(image,copy);
      card.addEventListener("click",()=>{closePanel();guideTo(station,true);});
      grid.append(card);
    }
    if(stops.length)ui["panel-body"].append(grid);
    actions(button("Weiter erkunden",closePanel));
  }

  function showStand(station){
    const arrived=distance(station,game.position)<=1.05&&navigation().clearLine(game.position,station);
    if(!arrived){guideTo(station,true);return;}
    faceStage(station);
    const stand=station.stand;
    const tables=Staende.tables(stand);
    openPanel("Händlerstand "+Staende.label(stand.number)+(tables?" · "+tables:""),stand.name??"Stand "+Staende.label(stand.number),{text:Staende.text(stand)});
    ui["panel-body"].append(Staende.pictures(stand));
    const options=[];
    if(Staende.challengeStand(stand.number)){
      if(collected.has(station.id)){
        ui["panel-body"].append(node("p","challenge-result","✓ Stempel schon im Sammelpass."));
        options.push(button("Zum Sammelpass",showChallenge,"quiet"));
      }else options.push(button("Stempel im Rundgang sammeln",()=>{
        if(distance(station,game.position)>1.05||!navigation().clearLine(game.position,station))return;
        collected.add(station.id);
        writeStorage(challengeKey,[...collected].join(","));
        paintCollection();
        showStand(station);
        announce("Stempel im Rundgang gesammelt.");
        cue();
      }));
    }
    const shop=Staende.shopLink(stand);
    if(!shop){actions(...options,button("Weiter erkunden",closePanel,"quiet"));return;}
    const link=node("a","button primary",shop.label);
    link.href=shop.href;
    // Der Rundgang läuft in einem Rahmen der App: Der Shop öffnet sich in der App selbst.
    link.target="_top";
    link.addEventListener("click",event=>{
      if(!resumeKey||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      event.preventDefault();
      try{
        sessionStorage.setItem(resumeKey,JSON.stringify({...game.position,...game.look,behind,overview,time:Date.now()}));
      }catch{ /* no storage: browser history may still retain the iframe */ }
      void ZusammenProbe.saveBeforeProfile().then(()=>{window.top.location.href=link.href;});
    });
    actions(...options,link,button("Weiter erkunden",closePanel,"quiet"));
  }

  function showStation(station){
    if(station.stand){showStand(station);return;}
    openPanel("DAS K · Rundgang",station.name,{text:station.info});
    actions(button("Weiter erkunden",closePanel));
  }

  window.addEventListener("rundgang-sitzweg",event=>guideTo(event.detail));
  window.addEventListener("rundgang-sitzweg-abbrechen",clearCourse);
  window.addEventListener("rundgang-sitzplatz",event=>{
    const {seat,pose}=event.detail??{};
    if(!seat&&panel.querySelector?.(".trade-binder-frame"))closePanel();
    clearCourse();pressed.clear();pointers.clear();moveVelX=moveVelZ=turnVel=0;
    if(pose&&navigation().canStand(pose.x,pose.z))game.position={x:pose.x,z:pose.z};
    if(ui["play-screen"])ui["play-screen"].dataset.seated=seat?"true":"false";
    if(seat){
      beforeSeatCamera=behind;behind=true;
      const others=DasK.tradeSeats?.filter(s=>s.table===seat.table&&s.id!==seat.id)??[];
      const next=others.sort((a,b)=>Math.abs(a.z-seat.z)-Math.abs(b.z-seat.z))[0];
      const side=next?Math.sign(next.z-seat.z):1;
      game.look.yaw=normalizeAngle(seat.heading+side*Math.sign(seat.heading)*.72);
      game.look.pitch=-.12;releaseMouseLook();
    }else if(beforeSeatCamera!==null){behind=beforeSeatCamera;beforeSeatCamera=null;}
    ui["camera-mode"].setAttribute("aria-pressed",String(behind));
    near=null;ui.interact.hidden=true;
  });
  window.addEventListener("rundgang-position-korrigieren",event=>{
    if(!mode||!event.detail||!navigation().canStand(event.detail.x,event.detail.z))return;
    if(restoredLocally&&event.detail.initial&&distance(event.detail,game.position)<.2){restoredLocally=false;return;}
    game.position={x:event.detail.x,z:event.detail.z};
    if(event.detail.initial&&!restoredLocally)game.look.yaw=event.detail.heading;
    restoredLocally=false;
    const destination=!event.detail.initial&&(arrival?.station??path.at(-1)), interactWhenClose=arrival?.interactWhenClose;
    clearCourse();
    if(destination&&Date.now()-rerouteAt>300){
      rerouteAt=Date.now();guideTo(destination,interactWhenClose);
    }
  });

  function move(dx,dz){
    const {x,z}=game.position;
    game.position=navigation().movePoint(game.position,dx,dz);
    moving=Math.hypot(game.position.x-x,game.position.z-z)>.0005;
    const [sx]=PaperStage.project(game.position.x-x,game.position.z-z);
    if(Math.abs(sx)>.005)facing=sx>0?-1:1;
  }

  function followRoute(speed){
    const target=path[0];
    const length=distance(target,game.position);
    if(length<=speed){
      game.position={x:target.x,z:target.z};
      path.shift();
      moving=length>.001;
      if(path.length===0){
        const destination=arrival;
        arrival=null;
        faceStage(destination?.station);
        if(destination?.interactWhenClose&&distance(destination.station,game.position)<1.12)showStation(destination.station);
      }
    }else move((target.x-game.position.x)*speed/length,(target.z-game.position.z)*speed/length);
  }

  let moveVelX=0, moveVelZ=0, turnVel=0;

  function frame(time){
    if(!mode||editing){
      animationId=0;
      moveVelX=0;moveVelZ=0;turnVel=0;
      return;
    }
    const dt=lastFrame?Math.min(.052,(time-lastFrame)/1000):.017;
    lastFrame=time;
    const seat=ZusammenProbe.seat?.();
    const state=!panel.open;
    const stepFrom=game.position;
    if(state){
      const speedFactor=actuallyFast()?fastMultiplier:1;
      if(scene===walkScene&&!walkStage.isAvailable())updateView();
      const walking=isWalking();
      const turn=walking?Number(pressed.has("arrowright"))-Number(pressed.has("arrowleft")):0;
      const turnLerp=1-Math.exp(-dt*18);
      turnVel+=(turn*2.05-turnVel)*turnLerp;
      if(Math.abs(turnVel)>.015){
        if(turn){ZusammenProbe.cancelSeatWalk?.();clearCourse();}
        game.look.yaw=normalizeAngle(game.look.yaw+turnVel*dt);
        if(turn)dismissLookHint();
      }else turnVel=0;
      const keys=[...pressed].filter(key=>!walking||key!=="arrowleft"&&key!=="arrowright");
      const directions=new Set([...keys.map(key=>keyDirection[key]),...pointers.values()]);
      const canMove=!seat&&!ZusammenProbe.seatPending?.();
      const dx=canMove?Number(directions.has("right"))-Number(directions.has("left")):0;
      const dy=canMove?Number(directions.has("down"))-Number(directions.has("up")):0;
      moving=false;
      if(!canMove){clearCourse();moveVelX=moveVelZ=0;}else if(dx||dy){
        ZusammenProbe.cancelSeatWalk?.();clearCourse();
        const yaw=game.look.yaw;
        const {x,z}=walking?{
          x:dx*Math.cos(yaw)-dy*Math.sin(yaw),
          z:dx*Math.sin(yaw)+dy*Math.cos(yaw),
        }:PaperStage.unproject(dx,dy);
        const n=Math.hypot(x,z)||1;
        const maxSpeed=2.05*speedFactor/metresPerUnit;
        const tx=x/n*maxSpeed, tz=z/n*maxSpeed;
        const accel=1-Math.exp(-dt*18);
        moveVelX+=(tx-moveVelX)*accel;
        moveVelZ+=(tz-moveVelZ)*accel;
        const before=game.position;
        move(moveVelX*dt,moveVelZ*dt);
        if(dt>1e-4){
          // Tatsächliche Gleitrichtung dämpft gestaute Wand-Komponenten sauber ab.
          moveVelX=(game.position.x-before.x)/dt;
          moveVelZ=(game.position.z-before.z)/dt;
        }
      }else if(path.length){
        moveVelX=0;moveVelZ=0;
        if(walking&&!drag?.moved)lookToward(path[0],dt);
        followRoute(dt*3.35*speedFactor/metresPerUnit);
      }else if(Math.hypot(moveVelX,moveVelZ)>.03){
        const damp=Math.exp(-dt*22);
        moveVelX*=damp;moveVelZ*=damp;
        if(Math.hypot(moveVelX,moveVelZ)>.03)move(moveVelX*dt,moveVelZ*dt);
        else{moveVelX=0;moveVelZ=0;}
      }else{
        moveVelX=0;moveVelZ=0;
      }
      const close=seat?undefined:(Staende.interactionStations??stations).filter(station=>distance(station,game.position)<=1.05&&(!station.stand||navigation().clearLine(game.position,station)))
        .sort((a,b)=>distance(a,game.position)-distance(b,game.position))[0];
      if(close!==near){
        near=close;
        ui.interact.hidden=!near;
        if(near)ui.interact.lastElementChild.textContent=near.name+" ansehen";
      }
      const region=regionAt(game.position.x,game.position.z);
      const location=DasK.surfaceHeight(game.position.x,game.position.z)>.22?"Bühne":
        close&&close.id==="tickets"?"Tageskasse":(region?.name??"DAS K");
      if(location!==ui.location.textContent){ui.location.textContent=location;updateMix();}
    }else{
      moveVelX=0;moveVelZ=0;turnVel=0;
    }
    if(moving){
      stride+=distance(stepFrom,game.position)*metresPerUnit;
      const span=actuallyFast()?.97:.65;
      if(stride>=span){footstep();stride%=span;}
    }
    if(figures&&!document.hidden){
      if(daniMoving)daniClock+=dt*1000;
      // Cat und Denny laufen getrennt von Danis Schalter. Reduzierte Bewegung bleibt respektiert.
      patrolClock+=dt*1000;
    }
    const renderer=isWalking()?walkStage:mapStage;
    renderer.render({
      position:seat?{x:seat.x,z:seat.z}:game.position,seated:!!seat,seatHeading:seat?.heading,targets:[],overview,facing,moving,path,near:near?.id,
      daniMoving,daniClock,look:game.look,quality,figures,
      visitors:[...ZusammenProbe.tick(game.position,game.look,moving),...(figures?Staende.actors(patrolClock):[])],
      behind, avatar:ZusammenProbe.avatar(), picture:ZusammenProbe.picture(), dealerAccess:!!ZusammenProbe.stand(),
    },time,dt);
    animationId=requestAnimationFrame(frame);
  }

  const keyDirection={
    arrowup:"up",w:"up",arrowleft:"left",a:"left",arrowdown:"down",s:"down",arrowright:"right",d:"right",
  };
  window.addEventListener("keydown",event=>{
    if(event.target instanceof HTMLElement&&event.target.closest("#probe-chat,#avatar-dialog,#trade-controls"))return;
    if(!mode||editing||panel.open||event.ctrlKey||event.metaKey||event.altKey)return;
    const key=event.key.toLowerCase();
    if(key==="shift"){
      pressed.add("shift");
      paintSpeed();
      return;
    }
    const dir=keyDirection[key];
    if(dir){
      event.preventDefault();
      pressed.add(key);
      return;
    }
    if(event.repeat)return;
    if(key==="e"||(key===" "&&document.activeElement===scene)){
      if(near){event.preventDefault();showStation(near);}
    }else if(key==="c")ui["camera-mode"].click();
    else if(key==="escape"){
      if(isMouseLocked()||performance.now()-pointerLockExitedAt<250)return;
      showMenu();
    }
    else if(key==="m")showMap();
  });
  window.addEventListener("keyup",event=>{
    const key=event.key.toLowerCase();
    pressed.delete(key);
    if(key==="shift")paintSpeed();
  });
  window.addEventListener("blur",()=>{
    releaseMouseLook();
    clearInput();
  });
  document.addEventListener("visibilitychange",()=>{
    if(document.hidden){
      releaseMouseLook();
      clearInput();
    }
    updateMix();
  });
  document.addEventListener("focusin",event=>{
    if(event.target instanceof HTMLElement&&event.target.closest("#probe-chat,#avatar-dialog,#trade-controls")){
      releaseMouseLook();
    }
  });
  document.addEventListener("pointerlockchange",()=>{
    const wasLocked=pointerLockActive;
    drag=null;
    syncMouseLookUi();
    if(!wasLocked&&pointerLockActive){
      dismissLookHint();
      toast("Maus-Blick aktiv · Esc für Mauszeiger",2200);
    }
  });
  document.addEventListener("pointerlockerror",()=>{
    drag=null;
    syncMouseLookUi();
  });
  document.addEventListener("mousemove",event=>{
    if(!isMouseLocked()||!mode||!isWalking()||panel.open||editing)return;
    const mx=event.movementX||0, my=event.movementY||0;
    if(!mx&&!my)return;
    game.look=applyMouseLookDelta(game.look,mx,my);
    clearCourse();
    dismissLookHint();
  });

  for(const control of ui["movement-pad"].querySelectorAll("[data-direction]")){
    control.addEventListener("pointerdown",event=>{
      if(!mode||panel.open)return;
      event.preventDefault();
      pointers.set(event.pointerId,control.dataset.direction);
      control.setPointerCapture(event.pointerId);
    });
    for(const event of ["pointerup","pointercancel","lostpointercapture"]){
      control.addEventListener(event,e=>pointers.delete(e.pointerId));
    }
  }
  function pickDestination(renderer,canvas,event){
    ZusammenProbe.cancelSeatWalk?.();
    const rect=canvas.getBoundingClientRect();
    const target=renderer.pick(event.clientX-rect.left,event.clientY-rect.top);
    if(target.station)guideTo(target.station,true);
    else if(target.point&&regionAt(target.point.x,target.point.z))guideTo(target.point);
  }
  mapScene.addEventListener("pointerup",event=>{
    if(mode&&!panel.open&&event.button===0)pickDestination(mapStage,mapScene,event);
  });
  function pickCrosshair(){
    if(ZusammenProbe.seat?.())return;
    if(near){showStation(near);return;}
    const target=walkStage.pick(walkScene.clientWidth/2,walkScene.clientHeight/2);
    if(target.station)guideTo(target.station,true);
    else if(target.point&&regionAt(target.point.x,target.point.z))guideTo(target.point);
  }
  walkScene.addEventListener("pointerdown",event=>{
    if(!mode||panel.open||event.button!==0)return;
    if(isMouseLocked()){
      event.preventDefault();
      pickCrosshair();
      return;
    }
    if(drag)return;
    drag={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};
    walkScene.setPointerCapture(event.pointerId);
  });
  walkScene.addEventListener("dblclick",event=>{
    if(!canMouseLook||!mode||!isWalking()||panel.open||editing||isMouseLocked())return;
    event.preventDefault();
    enterMouseLook();
  });
  walkScene.addEventListener("contextmenu",event=>{
    if(isMouseLocked())event.preventDefault();
  });
  walkScene.addEventListener("pointermove",event=>{
    if(!drag||drag.id!==event.pointerId)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.moved&&Math.hypot(dx,dy)<5)return;
    drag={id:drag.id,x:event.clientX,y:event.clientY,moved:true};
    game.look.yaw=normalizeAngle(game.look.yaw-dx*.0054);
    game.look.pitch=limitPitch(game.look.pitch+dy*.0048);
    dismissLookHint();
  });
  walkScene.addEventListener("pointerup",event=>{
    if(!drag||drag.id!==event.pointerId)return;
    const moved=drag.moved;
    drag=null;
    if(!mode||panel.open)return;
    if(!moved)pickDestination(walkStage,walkScene,event);
  });
  for(const name of ["pointercancel","lostpointercapture"]){
    walkScene.addEventListener(name,event=>{if(drag?.id===event.pointerId)drag=null;});
  }
  const params=new URLSearchParams(location.search);
  const sprache=params.get("sprache")==="en"?"en":"de";
  const editorEnabled=params.get("editor")==="1";
  ui["editor-open"].hidden=!editorEnabled;
  function findPublicStand(raw){
    if(typeof raw!=="string"||!/^[1-9]\d{0,2}$/.test(raw.trim()))return null;
    const publicNr=Number(raw.trim());
    const order=globalThis.StandNr?.order;
    if(!Array.isArray(order)||publicNr<1||publicNr>order.length)return null;
    const internalNr=order[publicNr-1];
    const station=Staende.stations.find(s=>s.stand?.number===internalNr);
    return station?{publicNr,station}:null;
  }
  const requestedStand=findPublicStand(params.get("stand"));
  if(requestedStand&&ui["stand-target-hint"]){
    ui["stand-target-hint"].textContent=sprache==="en"
      ?"Selected stand: Stand "+requestedStand.publicNr+" · Start the tour to be guided straight there."
      :"Ausgewählter Stand: Stand "+requestedStand.publicNr+" · Starte den Rundgang, um direkt dorthin geführt zu werden.";
    ui["stand-target-hint"].hidden=false;
  }
  function startTogether(showAvatar=false){
    if(mode)return;
    start(undefined,showAvatar);
    ZusammenProbe.join();
    if(requestedStand)guideTo(requestedStand.station,true);
  }
  ui.explore.addEventListener("click",()=>startTogether(!!ZusammenProbe.picture()));
  // Kam die gespeicherte Figur erst nach einem schnellen Klick an, zeigen wir sie jetzt von hinten.
  window.addEventListener("rundgang-figur-geladen",()=>{
    if(!mode||behindTouched||behind||!ZusammenProbe.picture())return;
    behind=true;ui["camera-mode"].setAttribute("aria-pressed","true");updateView();
  });
  window.addEventListener("rundgang-gemeinsam-starten",e=>{
    startTogether(e.detail?.showAvatar===true);
    if(e.detail?.fehler)setTimeout(()=>toast(e.detail.fehler,9000),400);
  });
  ui["challenge-launch"].addEventListener("click",()=>{startTogether(!!ZusammenProbe.picture());showChallenge();});
  ui["challenge-button"].addEventListener("click",showChallenge);
  if(resumeKey)try{
    const saved=JSON.parse(sessionStorage.getItem(resumeKey));
    sessionStorage.removeItem(resumeKey);
    if(saved&&Date.now()-saved.time<60*60_000&&[saved.x,saved.z,saved.yaw,saved.pitch].every(Number.isFinite)
      &&DasK.dealerNavigation.canStand(saved.x,saved.z)){
      start(saved);ZusammenProbe.join(true);
    }
    window.addEventListener("pageshow",e=>{if(e.persisted)sessionStorage.removeItem(resumeKey);});
  }catch{ /* No recoverable tour position. */ }
  paintCollection();
  ui["editor-open"].addEventListener("click",openEditor);
  paintSpeed();
  ui["fast-button"].addEventListener("click",toggleSpeed);
  ui["map-button"].addEventListener("click",showMap);
  ui["menu-button"].addEventListener("click",showMenu);
  ui["zoom-button"].addEventListener("click",toggleOverview);
  ui.interact.addEventListener("click",()=>{if(near)showStation(near);});
  ui.guide.addEventListener("click",showMap);
})();
