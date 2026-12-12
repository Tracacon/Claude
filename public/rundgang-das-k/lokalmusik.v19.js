// Files are never sent, indexed, persisted, or added to the Site build.
window.LokalMusik=(()=>{
  const media=document.createElement("audio");
  media.preload="none";
  const Audio=window.AudioContext||window.webkitAudioContext;
  const volume=.085;
  const audioFile=/\.(mp3|wav|m4a|aac|ogg|opus|flac|aif|aiff|webm|mp4)$/i;
  let context,bus,currentUrl,queue=[],index=-1,active=false,allowed=false,failed=0,note="";
  const events=new EventTarget();
  const update=()=>events.dispatchEvent(new Event("update"));
  function prepare(){
    if(!Audio)return false;
    try{
      if(!context){
        context=new Audio();
        bus=context.createGain();
        bus.gain.value=0;
        context.createMediaElementSource(media).connect(bus).connect(context.destination);
      }
      context.resume().catch(()=>{});
      return true;
    }catch{context=null;bus=null;return false;}
  }
  function release(){
    media.pause();
    media.removeAttribute("src");
    media.load();
    if(currentUrl)URL.revokeObjectURL(currentUrl);
    currentUrl=null;
  }
  function setTrack(i){
    release();
    index=i;
    if(!queue.length||!prepare())return;
    currentUrl=URL.createObjectURL(queue[i]);
    media.src=currentUrl;
    media.load();
    sync();
  }
  function sync(){
    if(!bus)return;
    const run=active&&allowed&&!!currentUrl;
    bus.gain.setTargetAtTime(run?volume:0,context.currentTime,.065);
    if(run){
      context.resume().catch(()=>{});
      if(media.paused)media.play().catch(error=>{
        if(!active||!allowed||error.name==="AbortError"||media.error)return;
        if(error.name==="NotAllowedError"){
          note="Tippe auf „Musik starten“, um die Wiedergabe freizugeben.";
          active=false;
          update();
        }
      });
    }else if(!media.paused)media.pause();
  }
  function select(files){
    const choices=Array.from(files).filter(f=>!f.name.startsWith(".")&&f.size>0&&audioFile.test(f.name));
    if(!choices.length){note="In der Auswahl sind keine abspielbaren Audiodateien.";update();return;}
    if(!prepare()){note="Dieser Browser kann keine lokale Musik leise abspielen.";update();return;}
    // Shuffle in memory. All titles stay on the original device.
    for(let i=choices.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [choices[i],choices[j]]=[choices[j],choices[i]];
    }
    queue=choices;
    failed=0;
    active=true;
    note="";
    setTrack(0);
    update();
  }
  function advance(){
    if(queue.length&&active)setTrack((index+1)%queue.length);
    update();
  }
  function toggle(){
    if(!queue.length)return;
    active=!active;
    note="";
    failed=0;
    if(active&&(!currentUrl||media.error))setTrack(Math.max(0,index));
    else if(active)prepare();
    sync();
    update();
  }
  function clear(){
    active=false;queue=[];index=-1;note="";release();sync();update();
  }
  function setAllowed(value){
    const next=!!value;
    if(allowed===next)return;
    allowed=next;
    sync();update();
  }
  media.addEventListener("ended",advance);
  media.addEventListener("playing",()=>{failed=0;update();});
  media.addEventListener("error",()=>{
    if(!currentUrl||!active)return;
    if(++failed<queue.length)advance();
    else{
      active=false;
      note="Keiner der ausgewählten Titel ließ sich abspielen.";
      sync();update();
    }
  });
  window.addEventListener("pagehide",()=>{
    allowed=false;
    sync();
  });

  function controls(enableSound){
    const section=document.createElement("section");
    section.className="rundgang-menu-group";
    const title=document.createElement("h3");title.textContent="Hintergrundmusik";
    const info=document.createElement("p");info.className="music-status";
    info.setAttribute("role","status");
    const grid=document.createElement("div");grid.className="rundgang-menu-grid";
    const button=(text,action)=>{
      const b=document.createElement("button");
      b.type="button";b.className="button quiet";b.textContent=text;
      b.addEventListener("click",action);
      return b;
    };
    const picker=(folder)=>{
      const input=document.createElement("input");
      input.type="file";input.hidden=true;input.multiple=true;
      if(folder)input.webkitdirectory=true;
      else input.accept="audio/*,.mp3,.m4a,.flac,.wav,.ogg,.opus";
      const choice=button(folder?"Musikordner auswählen":"Audiodateien auswählen",()=>{
        if(!prepare()){note="Dieser Browser unterstützt keine lokale Musik.";update();return;}
        input.click();
      });
      input.addEventListener("change",()=>{
        if(input.files?.length){select(input.files);if(active)enableSound();}
        input.value="";
      });
      grid.append(choice,input);
    };
    if("webkitdirectory" in HTMLInputElement.prototype)picker(true);
    picker(false);
    const play=button("Musik starten",()=>{if(!active)enableSound();toggle();});
    const next=button("Nächster Titel",advance);
    const remove=button("Auswahl entfernen",clear);
    grid.append(play,next,remove);
    const paint=()=>{
      if(!section.isConnected){events.removeEventListener("update",paint);return;}
      play.hidden=remove.hidden=queue.length===0;
      next.hidden=queue.length<2||!active;
      play.textContent=active?"Musik pausieren":"Musik starten";
      info.textContent=note||(queue.length
        ?queue.length+" lokale "+(queue.length===1?"Datei":"Dateien")+" · "+(active?(allowed?"leise Wiedergabe":"Ton ist aus"):"pausiert")
        :"Spielt leise aus deinen Dateien. Kein Upload. Nur für diese Sitzung.");
    };
    play.hidden=remove.hidden=queue.length===0;
    next.hidden=queue.length<2||!active;
    info.textContent=note||(queue.length?queue.length+" lokale "+(queue.length===1?"Datei":"Dateien")+" ausgewählt."
      :"Spielt leise aus deinen Dateien. Kein Upload. Nur für diese Sitzung.");
    if(active)play.textContent="Musik pausieren";
    section.append(title,info,grid);
    events.addEventListener("update",paint);
    return section;
  }
  return {controls,setAllowed};
})();
