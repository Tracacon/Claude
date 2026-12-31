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
  const challengeEnabled=Staende.challengeEnabled();
  ui["challenge-button"].hidden=!challengeEnabled;
  ui["challenge-button"].style.display=challengeEnabled?"":"none";
  const resumeKey=termin?"tracacon-tour-return:"+termin:null;
  const navigation=()=>ZusammenProbe.stand()?DasK.dealerNavigation:DasK;
  let restoredLocally=false;
  // Menü oder Figurenstudio offen: Das Spiel nimmt dann keine Eingaben an.
  const busy=()=>panel.open||!!ui["avatar-dialog"]?.open;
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
  const collected=new Set(((challengeEnabled?readStorage(challengeKey):null)??"").split(",").filter(id=>/^stand-\d+$/.test(id)));
  let challengeReady=false;
  const challengeCount=()=>Staende.challenge().filter(entry=>collected.has(entry.station.id)).length;
  function paintCollection(){
    if(!challengeEnabled)return;
    const total=Staende.challenge().length, done=challengeCount();
    ui["challenge-count"].textContent=challengeReady?done+"/"+total:"";
    ui["challenge-button"].setAttribute("aria-label","Sammelpass im Rundgang, "+done+" von "+total+" Ständen");
  }
  Staende.ready.then(()=>{challengeReady=true;paintCollection();});
  function newGame(){
    return { position:{...spawn}, look:{...defaultLook} };
  }

  let game=newGame();
  let behind=false, behindTouched=false;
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
    }
  }
  function releaseMouseLook(){
    if(!isMouseLocked())return;
    try{document.exitPointerLock?.();}
    catch{ /* Pointer Lock exit may not be supported. */ }
  }
  function enterMouseLook(){
    if(!canMouseLook||!mode||!isWalking()||busy()||editing)return;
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
    mapScene.hidden=walking;
    ui["play-screen"].dataset.view=walking?"walk":"overview";
    ui["zoom-button"].setAttribute("aria-pressed",String(overview));
    ui["zoom-button"].lastElementChild.textContent=ui["zoom-button"].title=overview&&walkStage?.isAvailable()?"3D-Rundgang":"Übersicht";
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
    showStartNote("");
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
  function closePanel(){
    if(panel.open)panel.close();
  }
  panel.addEventListener("close",()=>{
    if(!mode||panel.open)return;
    if(restoreFocus instanceof HTMLElement&&restoreFocus!==document.body&&restoreFocus.getClientRects().length){
      restoreFocus.focus({preventScroll:true});
    }else scene.focus({preventScroll:true});
    restoreFocus=null;
  });
  ui["panel-close"].addEventListener("click",closePanel);

  function showMap(){
    openPanel("DAS K · Kornwestheim","Wo möchtest du hin?",{
      wide:true,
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
      closePanel();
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
  const icons={
    weiter:"M7 4l12 8-12 8z",karte:"M9 4L3 6.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20",
    pass:"M12 3l2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6-4.3-4.2 6-.9z",
    figur:"M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2",
    welt:"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
    ticket:"M4 7h16v3.5a1.5 1.5 0 0 0 0 3V17H4v-3.5a1.5 1.5 0 0 0 0-3zM14 7v10",
  };
  function showMenu(){
    openPanel("DAS K · Kornwestheim","Menü");
    const body=ui["panel-body"];
    const tiles=node("div","menu-kacheln");
    const tile=(text,icon,action)=>{
      const btn=node(typeof action==="string"?"a":"button","menu-kachel");
      btn.append(TourBuilder.icon(icons[icon]),node("span",null,text));
      if(typeof action==="string"){btn.href=action;btn.target="_blank";btn.rel="noopener noreferrer";}
      else{btn.type="button";btn.addEventListener("click",action);}
      tiles.append(btn);
    };
    tile("Karte","karte",showMap);
    if(challengeEnabled)tile("Sammelpass","pass",showChallenge);
    tile("Figur ändern","figur",()=>{closePanel();ZusammenProbe.openFigure({playing:true});});
    tile(worldMode?"Map wechseln":"Zum Start","welt",goToTitle);
    tile("Tickets","ticket",eventUrl);
    tile("Weiterspielen","weiter",closePanel);
    // Schalter statt Knöpfe: Man sieht sofort, was an ist.
    const switches=node("div","menu-schalter");
    const toggle=(text,on,action)=>{
      const row=node("button","menu-zeile");
      row.type="button";row.setAttribute("role","switch");row.setAttribute("aria-checked",String(!!on()));
      row.append(node("span",null,text),node("i"));
      row.addEventListener("click",()=>{action();row.setAttribute("aria-checked",String(!!on()));});
      switches.append(row);
    };
    toggle("Ton",()=>sound&&audioReady,toggleSound);
    toggle("Schnell laufen",()=>fastMode,toggleSpeed);
    if(walkStage?.isAvailable())toggle("Von oben",()=>overview,toggleOverview);
    toggle("Scharfe Grafik",()=>quality==="sharp",()=>{
      quality=quality==="sharp"?"light":"sharp";writeStorage(qualityKey,quality);
    });
    toggle("Figuren",()=>figures,()=>{
      figures=!figures;writeStorage(figureKey,figures?"on":"off");
    });
    toggle("Dani läuft herum",()=>daniMoving,()=>{
      daniMoving=!daniMoving;writeStorage(daniKey,daniMoving?"on":"off");
    });
    body.append(tiles,switches);
    const more=(title,content)=>{
      const box=node("details","menu-mehr");
      box.append(node("summary",null,title),content);body.append(box);
    };
    more("Eigene Musik",LokalMusik.controls(enableSoundForMusic));
    more("Steuerung",node("p","menu-hilfe",canMouseLook
      ?"Laufen: W A S D oder Pfeiltasten · Umsehen: ziehen oder Doppelklick · Infos: E · Karte: M · Schnell: Umschalt"
      :"Laufen: Pfeile unten links oder einen Ort antippen · Umsehen: im Bild wischen · Infos: auf die Markierung tippen"));
    if(editorEnabled)actions(button("Grundriss bearbeiten",openEditor,"quiet"));
  }

  function showChallenge(){
    if(!challengeEnabled)return;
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
    const state=!busy();
    const stepFrom=game.position;
    if(state){
      const speedFactor=actuallyFast()?fastMultiplier:1;
      if(scene===walkScene&&!walkStage.isAvailable())updateView();
      const walking=isWalking();
      const turn=walking?Number(pressed.has("arrowright"))-Number(pressed.has("arrowleft")):0;
      const turnLerp=1-Math.exp(-dt*18);
      turnVel+=(turn*2.05-turnVel)*turnLerp;
      if(Math.abs(turnVel)>.015){
        if(turn)clearCourse();
        game.look.yaw=normalizeAngle(game.look.yaw+turnVel*dt);
        if(turn)dismissLookHint();
      }else turnVel=0;
      const keys=[...pressed].filter(key=>!walking||key!=="arrowleft"&&key!=="arrowright");
      const directions=new Set([...keys.map(key=>keyDirection[key]),...pointers.values()]);
      const dx=Number(directions.has("right"))-Number(directions.has("left"));
      const dy=Number(directions.has("down"))-Number(directions.has("up"));
      moving=false;
      if(dx||dy){
        clearCourse();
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
      const close=(Staende.interactionStations??stations).filter(station=>distance(station,game.position)<=1.05&&(!station.stand||navigation().clearLine(game.position,station)))
        .sort((a,b)=>distance(a,game.position)-distance(b,game.position))[0];
      if(close!==near){
        near=close;
        ui.interact.hidden=!near;
      }
      // Der Händlername kann erst nach der Rückkehr an den Stand geladen sein.
      if(near&&ui.interact.lastElementChild.textContent!==near.name+" ansehen")ui.interact.lastElementChild.textContent=near.name+" ansehen";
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
      position:game.position,targets:[],overview,facing,moving,path,near:near?.id,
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
    if(event.target instanceof HTMLElement&&event.target.closest("#probe-chat,#avatar-dialog"))return;
    if(!mode||editing||busy()||event.ctrlKey||event.metaKey||event.altKey)return;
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
    if(event.target instanceof HTMLElement&&event.target.closest("#probe-chat,#avatar-dialog")){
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
    if(!isMouseLocked()||!mode||!isWalking()||busy()||editing)return;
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
    const rect=canvas.getBoundingClientRect();
    const target=renderer.pick(event.clientX-rect.left,event.clientY-rect.top);
    if(target.station)guideTo(target.station,true);
    else if(target.point&&regionAt(target.point.x,target.point.z))guideTo(target.point);
  }
  mapScene.addEventListener("pointerup",event=>{
    if(mode&&!panel.open&&event.button===0)pickDestination(mapStage,mapScene,event);
  });
  function pickCrosshair(){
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
    if(!canMouseLook||!mode||!isWalking()||busy()||editing||isMouseLocked())return;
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
  const worldMode=params.get("welt")==="1";
  const en=sprache==="en", say=(de,english)=>en?english:de;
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
  if(requestedStand)for(const hint of [ui["stand-target-hint"],ui["avatar-target"]])if(hint){
    hint.textContent=say("Ziel: Stand ","Going to: Stand ")+requestedStand.publicNr;
    hint.hidden=false;
  }
  function showStartNote(text){
    const note=ui["start-note"];
    if(note){note.textContent=text;note.hidden=!text;}
  }
  if(en&&ui["start-note"]){
    document.documentElement.lang="en";
    for(const [id,text] of Object.entries({title:"Where to?","avatar-open-text":"Change figure","explore-los":"Let’s go","avatar-title":"Your figure","avatar-cancel":"Cancel",
      "avatar-share-hint":"Others will see your figure. Vendor figures stay at their stand even when offline.",
      "avatar-monitor-hint":"All guests see your figure and nickname. The team checks them first. Switching off deletes it again."}))ui[id].textContent=text;
    ui["avatar-photo-open"].lastElementChild.textContent="Selfie";ui["avatar-random"].lastElementChild.textContent="Random";
    ui["map-button"].lastElementChild.textContent="Map";ui["menu-button"].lastElementChild.textContent="Menu";
    ui["avatar-monitor-on"].previousElementSibling.textContent="Show on the event screens";
  }
  // TRACACON WORLD: alle freigegebenen und geplanten Maps. Ohne Antwort bleibt das DAS K wählbar.
  function worldCard(map){
    const open=map.status==="available", card=node("a","welt-karte "+(open?"welt-offen":"welt-bald"));
    card.href=open?map.spiel:map.termin;card.target="_top";
    if(map.bild){const image=node("img");image.src=map.bild;image.alt="";card.append(image);}
    const info=node("span","welt-info");
    info.append(node("strong",null,map.name),node("small",null,map.ort+(open?" · ":"\n")+map.datum));
    card.append(info,node("span",open?"welt-los":"welt-marke",open?say("Los geht’s","Let’s go"):map.status==="archive"?say("Rückblick","Review"):say("Bald","Soon")));
    return card;
  }
  async function loadWorld(){
    try{
      const response=await fetch("/api/rundgang/welten?sprache="+sprache);
      if(!response.ok)return;
      for(const map of (await response.json()).maps){
        if(map.id===termin)ui["explore-info"].textContent=map.ort+" · "+map.datum;
        else ui["welt-karten"].append(worldCard(map));
      }
    }catch{/* Ohne Verbindung bleibt nur die eigene Map */}
  }
  if(worldMode){document.documentElement.dataset.welt="1";void loadWorld();}
  if(window.top!==window.self)document.documentElement.dataset.rahmen="1";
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
  // „Weiter“ im Figurenstudio: aus dem Spiel zurück ins Spiel, in TRACACON WORLD zur Map-Auswahl, sonst direkt in die Halle.
  window.addEventListener("rundgang-gemeinsam-starten",e=>{
    const fehler=e.detail?.fehler;
    if(mode){
      if(fehler)toast(fehler,9000);
      if(e.detail?.showAvatar&&!behind)ui["camera-mode"].click();
      // Eine neue Bildfigur liegt im Konto. Der Raum liest sie beim erneuten Verbinden an derselben Stelle.
      if(e.detail?.changed)void ZusammenProbe.saveBeforeProfile().then(()=>{if(mode)ZusammenProbe.join(true);});
      scene.focus({preventScroll:true});
      return;
    }
    if(worldMode){
      showStartNote(fehler??"");
      ui.explore.focus({preventScroll:true});
      return;
    }
    startTogether(e.detail?.showAvatar===true);
    if(fehler)setTimeout(()=>toast(fehler,9000),400);
  });
  if(challengeEnabled)ui["challenge-button"].addEventListener("click",showChallenge);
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
  // Erster Schritt beim Betreten ist immer die eigene Figur.
  if(!mode&&!editorEnabled)ZusammenProbe.openFigure?.({first:true});
})();
