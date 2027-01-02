window.ZusammenProbe=(()=>{
  let socket,self,last=0,isAdmin=false,lastUi=0,positionState=null, attempt=0, lastPose="", lastPacket=0, sendAt=0, mapVersion=0;
  const peers=new Map(), muted=new Set(), onlineStands=new Set();
  const termin=new URLSearchParams(location.search).get("termin")??"";
  const eventQuery="?termin="+encodeURIComponent(termin);
  const avatarEndpoint="/api/rundgang/figur-konto"+eventQuery;
  let joinedStand=null, signedIn=false, chatAllowed=false, picture=null, draftPicture=null, pictureAction=null;
  // Sicherung auf diesem Gerät: Scheitert das Speichern im Konto, bleibt die Figur trotzdem erhalten
  // und wird beim nächsten Öffnen automatisch ins Konto nachgeladen.
  const localKey="tc-das-k-figur-bild-v1";
  // Die Sicherung gehört zu genau einem Konto (Nutzer-ID) und wird erst benutzt, wenn der Server dasselbe Konto meldet.
  let localPicture=null, accountId=null, storedLocal=null;
  const dropStored=()=>{try{localStorage.removeItem(localKey);}catch{/* optional */}};
  try{
    const raw=localStorage.getItem(localKey);
    if(raw){
      try{
        const record=JSON.parse(raw);
        storedLocal=record&&typeof record.user==="string"&&TourPicture.local(record.picture)?{user:record.user,picture:record.picture}:null;
      }catch{storedLocal=null;}
      if(!storedLocal)dropStored();
    }
  }catch{/* optional */}
  const storeLocal=value=>{
    localPicture=TourPicture.local(value);
    storedLocal=localPicture&&accountId?{user:accountId,picture:localPicture}:null;
    try{storedLocal?localStorage.setItem(localKey,JSON.stringify(storedLocal)):dropStored();}catch{/* optional */}
  };
  // Konto bekannt (oder abgemeldet): passende Sicherung freigeben, fremde löschen.
  const bindAccount=id=>{
    accountId=typeof id==="string"&&id?id:null;
    if(storedLocal&&accountId&&storedLocal.user===accountId)localPicture=storedLocal.picture;
    else{localPicture=null;if(storedLocal||!accountId){storedLocal=null;dropStored();}}
  };
  const byId=id=>document.getElementById(id);
  const en=new URLSearchParams(location.search).get("sprache")==="en", say=(de,english)=>en?english:de;
  // Die eigene Figur steht auf der Map-Auswahl neben „Figur ändern“ und auf der Karte der Halle.
  const paintOpenLabel=()=>{
    const source=localPicture??picture;
    for(const slot of document.querySelectorAll("[data-eigene-figur]")){
      let art=null;
      if(source){art=new Image();art.src=source;}
      else try{art=TourAvatar.cutout(avatar);}catch{/* ohne WebGL bleibt der Platz leer */}
      if(art instanceof Image)art.alt="";
      slot.replaceChildren(...(art?[art]:[]));
    }
  };
  const chat=byId("probe-chat"), form=byId("probe-form"), log=byId("probe-log");
  const input=byId("probe-message"), status=byId("probe-status"), connections=byId("probe-peer-list");
  const retryBox=byId("probe-retry"), ownName=byId("probe-own-name"), feedback=byId("probe-feedback");
  const leave=byId("probe-leave"), comp=byId("probe-compact"),tools=byId("probe-tools");
  const reportBtn=byId("probe-reports"),review=byId("probe-report-list");
  const dialog=byId("avatar-dialog"), canvas=byId("avatar-preview"), angle=byId("avatar-angle");
  const confirm=byId("avatar-confirm"), cancel=byId("avatar-cancel");
  const shareHint=byId("avatar-share-hint"), saveStatus=byId("avatar-save-status");
  let saving=false, accountRevision=0;
  const asModel=TourAvatar.normalize;
  let avatar=asModel(null),draft=avatar, storageKey="tc-das-k-figur-v1";
  function loadAvatar(){
    try { avatar=asModel(JSON.parse(localStorage.getItem(storageKey))); }
    catch { avatar=asModel(null); }
  }
  loadAvatar();
  // touched: Es wurde schon etwas gewählt. Das Konto darf diese Auswahl dann nicht mehr überschreiben.
  let touched=false, accountHas=false, accountKnown=false, waiting=false, shelved=null;
  const photoPreview=document.createElement("figure");
  photoPreview.id="avatar-image-preview";photoPreview.hidden=true;
  const previewCaption=document.createElement("figcaption");
  photoPreview.append(previewCaption);canvas.after(photoPreview);
  let draftImage=null, previewVersion=0, photoGenerating=false;
  function paintAvatar(){
    canvas.hidden=photoGenerating||!photoPreview.hidden;
    if(!canvas.hidden)TourAvatar.preview(canvas,draft,Number(angle.value)*Math.PI/180,false,true);
  }
  const calm=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Kurzes Federn bei jeder Änderung, eine Drehung beim Würfeln.
  function pop(){
    if(calm()||canvas.hidden)return;
    canvas.classList.remove("figur-pop");void canvas.offsetWidth;canvas.classList.add("figur-pop");
  }
  let spinning=0;
  function spin(){
    const run=++spinning;
    if(calm())return;
    const begin=performance.now(), from=Number(angle.value);
    const step=now=>{
      if(run!==spinning||!dialog.open)return;
      const t=Math.min(1,(now-begin)/650);
      angle.value=(from*(1-t)+360*(1-(1-t)**3))%360;paintAvatar();
      if(t<1)requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function showPicture(src,loaded=null,isNew=false){
    const version=++previewVersion;
    // Eine Bildfigur lässt sich nicht umbauen: Dann bleibt nur der Foto-Bereich offen.
    const before=dialog.classList.contains("mit-bild");
    dialog.classList.toggle("mit-bild",!!src);
    if(src)builder.show("foto");else if(before)builder.show("look");
    restorePicture.hidden=!!src||!shelved;
    if(src&&loaded){
      // A decoded photo result is a real image, independent of the WebGL avatar renderer.
      loaded.alt=isNew?"Neu erstellter Entwurf aus deinem Foto":"Deine gespeicherte Legetrick-Figur";
      draftImage?.remove();draftImage=loaded;photoPreview.prepend(loaded);
      previewCaption.textContent=isNew?say("Neu","New"):"";
      photoPreview.hidden=photoGenerating;angle.closest("label").hidden=true;
      paintAvatar();return;
    }
    draftImage?.remove();draftImage=null;photoPreview.hidden=true;angle.closest("label").hidden=photoGenerating;
    if(src){
      const image=new Image();image.src=src;
      image.decode().then(()=>{
        if(previewVersion===version)showPicture(src,image,isNew);
      }).catch(()=>{
        if(previewVersion===version)photoNote("Das Figurenbild konnte nicht angezeigt werden. Die Standardfigur bleibt sichtbar.",true);
      });
    }
    paintAvatar();
  }
  function showPendingPhoto(pending){
    photoGenerating=pending;
    photoPreview.hidden=pending||!draftImage;
    angle.closest("label").hidden=pending||!!draftImage;
    paintAvatar();
  }
  const reuse=document.createElement("input");reuse.type="file";reuse.accept="image/png,image/webp,image/jpeg";reuse.hidden=true;
  const reuseButton=button(say("Fertige Figur hochladen","Upload a finished figure"),()=>reuse.click());reuseButton.hidden=true;
  const removePicture=button(say("Selbst bauen","Build my own"),()=>{
    if(saving||photoBusy)return;
    touched=true;shelved={src:draftPicture,action:pictureAction};
    pictureAction=null;draftPicture=null;removePicture.hidden=true;shareHint.hidden=true;photoNote("");showPicture(null);
  });
  // Versehentlich gewechselt? Die Fotofigur ist erst nach dem Übernehmen weg.
  const restorePicture=button(say("Foto-Figur zurückholen","Bring back photo figure"),()=>{
    if(!shelved||saving||photoBusy)return;
    const {src,action}=shelved;shelved=null;
    draftPicture=src;pictureAction=action;removePicture.hidden=false;shareHint.hidden=action==="keep";showPicture(src);
  });
  removePicture.hidden=restorePicture.hidden=true;
  const notice=document.createElement("p");notice.setAttribute("role","status");
  const artOptions=document.createElement("div");artOptions.className="avatar-art-options";
  artOptions.append(removePicture,restorePicture,reuseButton,reuse,notice);
  function setDraftPicture(src,loaded){
    touched=true;shelved=null;
    draftPicture=src;pictureAction=src.split(",")[1];removePicture.hidden=false;shareHint.hidden=false;
    saveStatus.textContent="";showPicture(src,loaded,true);
  }
  reuse.onchange=async()=>{
    const file=reuse.files?.[0];reuse.value="";
    if(!file||!signedIn||photoBusy)return;
    const generation=photoSession;
    photoBusy=true;enablePhotos();
    try{
      const {src,transparent}=await TourPicture.draft(file);
      const image=new Image();image.src=src;await image.decode();
      if(generation!==photoSession||!dialog.open)return;
      setDraftPicture(src,image);dialog.scrollTop=0;
      notice.textContent=transparent?"":
        "Das Bild hat einen Hintergrund und erscheint im Spiel als Rechteck. Besser: ein freigestelltes PNG oder WebP.";
    }catch{if(generation===photoSession)notice.textContent="Bild nicht lesbar. Wähle eine PNG-, WebP- oder JPEG-Datei.";}
    finally{if(generation===photoSession){photoBusy=false;enablePhotos();}}
  };
  const photoPanel=document.createElement("div");photoPanel.className="avatar-photo-panel";
  const builder=TourBuilder.mount(byId("avatar-fields"),{
    getDraft:()=>draft,
    onChange:next=>{touched=true;draft=asModel(next);paintFields();pop();},
    photo:photoPanel,
  });
  byId("avatar-random").onclick=()=>{
    if(saving||photoBusy)return;
    if(draftPicture)removePicture.click();
    builder.random();spin();
  };
  byId("avatar-photo-open").onclick=()=>builder.show("foto");
  function paintFields(){builder.sync();paintAvatar();}
  // An den Mehrspielerraum geht nur die bestätigte Figur, nie das Originalfoto.
  const photoBox=document.createElement("section"), photoInfo=document.createElement("p"), photoStatus=document.createElement("p");
  const photoConsent=document.createElement("input"), consentLabel=document.createElement("label");
  photoInfo.className="avatar-photo-info";
  photoConsent.type="checkbox";
  consentLabel.className="avatar-photo-consent";
  const consentText=document.createElement("span");
  consentText.textContent=say("Ich erlaube die Auswertung meines Fotos durch Google (Gemini). Tracacon speichert das Originalfoto nicht.","I allow Google (Gemini) to process my photo. Tracacon does not store the original photo.");
  consentLabel.append(photoConsent,consentText);
  photoStatus.id="avatar-photo-status";
  photoStatus.setAttribute("role","status");
  photoPreview.after(photoStatus);
  photoStatus.setAttribute("aria-live","polite");
  const photoPicker=document.createElement("input");
  photoPicker.type="file";photoPicker.accept="image/*,.heic,.heif,image/heic,image/heif";photoPicker.hidden=true;
  const fromFile=button(say("Foto auswählen","Choose photo"),()=>photoPicker.click());
  // Eingebaute Kamera-App (iPhone/Android): braucht keine Website-Kamerafreigabe.
  const cameraPicker=document.createElement("input");
  cameraPicker.type="file";cameraPicker.accept="image/*";cameraPicker.setAttribute("capture","user");cameraPicker.hidden=true;
  cameraPicker.onchange=()=>{const file=cameraPicker.files?.[0];cameraPicker.value="";void createPhotoDraft(file);};
  const fromCamera=button(say("Foto machen","Take photo"),startCamera);
  const cameraBox=document.createElement("div"), cameraView=document.createElement("video");
  cameraBox.className="avatar-camera";
  cameraBox.hidden=true;
  cameraView.setAttribute("aria-label","Live-Vorschau deiner Kamera");
  cameraView.muted=true;cameraView.playsInline=true;cameraView.autoplay=true;
  const shutter=button("Aufnehmen und Figur erstellen",cameraPhoto);
  const cancelCamera=button("Kamera schließen",()=>{
    stopCamera();photoStatus.textContent="Kamera geschlossen. Es wurde kein Foto gesendet.";
  });
  cameraBox.append(cameraView,shutter,cancelCamera);
  let photoAvailable=false, photoBusy=false, photoRequest=null, photoSession=0;
  let photoSupport=0, cameraVersion=0, cameraStream=null, cameraPending=false;
  let firstPoseAt=0, confirmProfile=null;
  function enablePhotos(){
    const cameraOpen=cameraPending||!!cameraStream;
    photoBox.hidden=!photoAvailable;
    photoInfo.hidden=photoAvailable||!photoInfo.hasChildNodes();
    consentLabel.hidden=!photoAvailable;photoChoices.hidden=!photoAvailable;
    photoConsent.disabled=!photoAvailable;
    fromFile.disabled=fromCamera.disabled=!photoAvailable||!photoConsent.checked||photoBusy||cameraOpen;
    confirm.disabled=photoBusy||cameraOpen||waiting;
    confirm.classList.toggle("laedt",saving||waiting);
    cancel.disabled=saving;
    reuseButton.disabled=removePicture.disabled=restorePicture.disabled=photoBusy||cameraOpen;
    byId("avatar-fields").inert=saving||waiting;
  }
  function stopCamera(){
    ++cameraVersion;
    cameraPending=false;
    const stream=cameraStream;cameraStream=null;
    stream?.getTracks().forEach(track=>track.stop());
    cameraView.srcObject=null;cameraBox.hidden=true;shutter.disabled=true;
    enablePhotos();
  }
  function photoNote(message,returnToPreview=false,state=""){
    photoStatus.textContent=message;
    if(state)photoStatus.dataset.state=state;
    else delete photoStatus.dataset.state;
    if(returnToPreview){
      dialog.scrollTop=0;
      photoStatus.scrollIntoView({block:"nearest"});
    }
  }
  async function startCamera(){
    if(!photoAvailable||!photoConsent.checked||photoBusy||cameraPending||cameraStream||!dialog.open)return;
    if(!navigator.mediaDevices?.getUserMedia){cameraPicker.click();return;
      photoNote("Dieser Browser kann keine Kamera öffnen. Du kannst stattdessen ein Foto auswählen.",false,"error");return;
    }
    // iPhone/iPad: direkt die Kamera-App des Geräts, die Live-Vorschau im Browser verlangt dort eine extra Freigabe.
    if(/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1)){cameraPicker.click();return;}
    const version=++cameraVersion;
    cameraPending=true;cameraBox.hidden=false;shutter.disabled=true;enablePhotos();
    photoNote("Erlaube den Kamerazugriff, wenn dein Browser danach fragt.",false,"busy");
    try{
      const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"user"},width:{ideal:1280},height:{ideal:960}},audio:false});
      if(version!==cameraVersion||!dialog.open||!photoConsent.checked){
        stream.getTracks().forEach(track=>track.stop());return;
      }
      cameraStream=stream;cameraPending=false;
      for(const track of stream.getVideoTracks())track.addEventListener("ended",()=>{
        if(cameraStream!==stream)return;
        stopCamera();photoNote("Die Kamera wurde getrennt. Du kannst sie neu öffnen oder ein Foto auswählen.",true,"error");
      },{once:true});
      const ready=()=>{if(cameraStream===stream&&cameraView.videoWidth>0)shutter.disabled=false;};
      cameraView.onloadedmetadata=ready;cameraView.onloadeddata=ready;cameraView.onplaying=ready;cameraView.onresize=ready;cameraView.srcObject=stream;
      await cameraView.play();ready();
      if(cameraStream!==stream)return;
      photoNote("Kamera bereit. Erst mit „Aufnehmen und Figur erstellen“ wird ein Foto gesendet.");
      cameraBox.scrollIntoView({block:"nearest"});
    }catch(error){
      if(version!==cameraVersion||!dialog.open)return;
      stopCamera();
      const reason=error?.name;
      if(reason==="NotAllowedError"||reason==="SecurityError"||reason==="AbortError"){
        // Ohne Website-Freigabe: die Kamera-App des Geräts nutzen, dafür sind keine Einstellungen nötig.
        // Manche Browser erlauben das nach der Ablehnung nicht mehr, deshalb kein „wird geöffnet“ stehen lassen.
        photoNote("Die Kamera ist für diese Seite nicht freigegeben. Öffnet sich keine Kamera-App, wähle ein Foto aus.",false,"error");
        cameraPicker.click();return;
      }
      photoNote(
        reason==="NotFoundError"?"Keine Kamera gefunden. Du kannst stattdessen ein Foto auswählen.":
        "Die Kamera konnte nicht starten. Schließe andere Kamera-Apps oder wähle ein Foto aus.",true,"error");
    }
  }
  async function cameraPhoto(){
    if(!cameraStream||!cameraView.videoWidth||!photoConsent.checked||!dialog.open||photoBusy||shutter.disabled)return;
    shutter.disabled=true;
    const version=cameraVersion;
    const frame=document.createElement("canvas");
    frame.width=cameraView.videoWidth;frame.height=cameraView.videoHeight;
    const draw=frame.getContext("2d",{alpha:false});
    if(!draw){stopCamera();photoNote("Das Kamerabild konnte nicht aufgenommen werden.",true,"error");return;}
    draw.drawImage(cameraView,0,0);
    const file=await new Promise(resolve=>frame.toBlob(resolve,"image/jpeg",.9));
    if(version!==cameraVersion||!dialog.open||!photoConsent.checked)return;
    stopCamera();
    if(file)void createPhotoDraft(file);
    else photoNote("Das Kamerabild konnte nicht gespeichert werden. Versuch es noch einmal.",true,"error");
  }
  photoConsent.onchange=()=>{
    if(!photoConsent.checked){
      const inFlight=!!photoRequest;
      photoRequest?.abort();stopCamera();
      if(inFlight)photoNote("Foto-Auswertung abgebrochen. Deine bisherige Figur bleibt.",true);
    }
    enablePhotos();
  };
  window.addEventListener("pagehide",stopCamera);
  const photoChoices=document.createElement("div");
  photoChoices.className="avatar-photo-choices";
  photoChoices.append(fromCamera,fromFile);
  photoBox.append(consentLabel,photoChoices,photoPicker,cameraPicker,cameraBox);
  photoBox.className="avatar-photo";
  photoPanel.append(photoInfo,photoBox,artOptions);

  async function createPhotoDraft(file){
    if(!file||!photoAvailable||!photoConsent.checked||photoBusy||!dialog.open)return;
    const generation=photoSession, request=new AbortController();
    photoRequest=request;photoBusy=true;enablePhotos();
    showPendingPhoto(true);
    photoNote("Foto wird vorbereitet …",true,"busy");
    let expired=false;
    const timeout=setTimeout(()=>{
      if(photoRequest!==request||generation!==photoSession)return;
      expired=true;request.abort();
      showPendingPhoto(false);photoRequest=null;photoBusy=false;enablePhotos();
      photoNote("Die Foto-KI antwortet nicht rechtzeitig. Deine bisherige Figur bleibt. Versuch es später erneut. (FOTO-ZEIT)",true,"error");
    },60_000);
    let phase="photo";
    try{
      const image=await TourPhoto.resizedJpeg(file,request.signal);
      if(request.signal.aborted||generation!==photoSession)return;
      phase="service";
      photoNote("Foto wird gesendet. Die KI zeichnet deine Figur …",true,"busy");
      const response=await fetch("/api/rundgang/figur?bild=1",{method:"POST",headers:{"Content-Type":"image/jpeg"},body:image,cache:"no-store",signal:request.signal});
      if(!response.ok){
        const code=(await response.json().catch(()=>null))?.code;
        const serviceErrors={
          source_invalid:"Die App konnte das Foto nicht verarbeiten. Wähle bitte ein JPEG oder PNG. (FOTO-DATEI)",
          daily_limit:"Das Tageslimit für Foto-Figuren ist erreicht. Versuch es morgen erneut. (FOTO-LIMIT)",
          quota_unavailable:"Die App konnte das Kontingent gerade nicht prüfen. Versuch es später. (FOTO-KONTINGENT)",
          ai_empty:"Die KI hat kein verwendbares Bild geliefert. Versuch es mit einem anderen Foto. (FOTO-ANTWORT)",
          ai_unavailable:"Die KI hat die Anfrage nicht abgeschlossen. Versuch es später. (FOTO-DIENST)",
        };
        const statusErrors={401:"Für ein KI-Selfie brauchst du ein kostenloses App-Konto ab 16.",403:"Der Fotozugriff wurde verweigert. Nur ein vollständiges App-Konto ab 16 kann KI-Selfies erstellen.",422:"Das Foto war nicht eindeutig. Versuch ein Foto, auf dem du allein zu sehen bist.",429:"Gerade wurden viele Figuren erstellt. Versuch es später. (FOTO-LIMIT)"};
        throw Error(Object.hasOwn(serviceErrors,code)?serviceErrors[code]:statusErrors[response.status]||
          "Die Foto-KI konnte nicht antworten. Versuch es später. (FOTO-DIENST)");
      }
      const result=await response.json();
      if(request.signal.aborted||generation!==photoSession||!dialog.open)return;
      phase="preview";
      if(typeof result?.image!=="string"||!result.image)throw Error("Keine Bildfigur zurückgegeben. Deine bisherige Figur bleibt. (FOTO-ANTWORT)");
      photoNote("Die KI hat ein Bild geliefert. Vorschau wird vorbereitet …",true,"busy");
      const art=Uint8Array.from(atob(result.image),c=>c.charCodeAt(0));
      const {src}=await TourPicture.draft(new Blob([art]),true);
      const preview=new Image();preview.src=src;await preview.decode();
      if(request.signal.aborted||generation!==photoSession||!dialog.open)return;
      showPendingPhoto(false);
      setDraftPicture(src,preview);
      photoNote(say("Fertig! Passt sie?","Done! Do you like it?"),true,"ok");
    }catch(error){
      if(expired||request.signal.aborted||generation!==photoSession)return;
      let message;
      if(phase==="photo")message=error.message==="heic"?
        "Das iPhone-Foto konnte hier nicht geöffnet werden. Exportiere es als JPEG und wähle es erneut. (FOTO-HEIC)":
        error.message==="size"?"Das Originalfoto ist größer als 18 MB. Wähle ein kleineres Bild. (FOTO-DATEI)":
        "Das Foto lässt sich nicht öffnen. Wähle ein JPEG, PNG oder HEIC. (FOTO-DATEI)";
      else if(error.message==="Nicht freistellbar")message="Die KI hat ein Bild geliefert, aber die App konnte es nicht freistellen. Deine bisherige Figur bleibt. (FOTO-FREISTELLUNG)";
      else if(error.message?.includes("(FOTO-")||!([TypeError,SyntaxError].some(kind=>error instanceof kind)||error instanceof DOMException))message=error.message;
      else message=phase==="preview"?"Die App konnte das KI-Bild nicht anzeigen. Deine bisherige Figur bleibt. (FOTO-VORSCHAU)":
        "Die Auswertung ist gerade nicht erreichbar. Deine bisherige Figur bleibt. (FOTO-NETZ)";
      photoNote(message,true,"error");
    }finally{
      clearTimeout(timeout);
      if(photoRequest===request){photoRequest=null;photoBusy=false;showPendingPhoto(false);enablePhotos();}
    }
  };
  photoPicker.onchange=()=>{
    const file=photoPicker.files?.[0];photoPicker.value="";void createPhotoDraft(file);
  };
  function photoOffer(text,login=false){
    photoInfo.replaceChildren(text);
    if(!login)return;
    const link=document.createElement("a");
    link.href="/"+(en?"en":"de")+"/anmelden";link.target="_top";link.textContent=say("Anmelden","Log in");
    photoInfo.append(link);
  }
  /** Figurenstudio öffnen. first: erster Schritt beim Betreten, playing: aus dem laufenden Rundgang. */
  function openFigure({first=false,playing:inGame=false}={}){
    if(dialog.open)return;
    ++photoSession;photoGenerating=false;touched=false;shelved=null;
    draft=asModel(avatar);angle.value=0;paintFields();
    draftPicture=localPicture??picture;pictureAction=localPicture?localPicture.split(",")[1]:picture?"keep":null;
    dialog.classList.remove("mit-bild");builder.show("look");showPicture(draftPicture);
    notice.textContent="";reuseButton.hidden=!signedIn;removePicture.hidden=!draftPicture;
    shareHint.hidden=true;saveStatus.textContent="";cancel.hidden=first;
    confirm.textContent=inGame?say("Fertig","Done"):document.documentElement.dataset.welt?say("Weiter","Next"):say("Los geht’s","Let’s go");
    photoAvailable=false;photoConsent.checked=false;photoInfo.replaceChildren();photoNote("");enablePhotos();
    dialog.showModal();builder.show(builder.current());void TourMonitor.open();
    const current=++photoSupport;
    fetch("/api/rundgang/figur",{cache:"no-store"}).then(async response=>{
      if(current!==photoSupport||!dialog.open)return;
      const info=response.ok?await response.json().catch(()=>null):null;
      if(current!==photoSupport||!dialog.open)return;
      photoAvailable=response.ok&&info?.artEnabled!==false;
      if(!photoAvailable){
        if(response.status===401)photoOffer(say("Mach ein Selfie zu deiner Figur. Kostenlos mit App-Konto ab 16.","Turn a selfie into your figure. Free with an app account from age 16."),true);
        else if(response.status===403)photoOffer(say("Foto-Figuren gibt es mit vollständigem App-Konto ab 16.","Photo figures need a complete app account from age 16."));
        else photoOffer(say("Foto-Figuren sind gerade nicht verfügbar.","Photo figures are unavailable right now."));
      }
      enablePhotos();
    }).catch(()=>{
      if(current===photoSupport&&dialog.open){photoOffer(say("Foto-Figuren sind gerade nicht erreichbar.","Photo figures cannot be reached right now."));enablePhotos();}
    });
  }
  byId("avatar-open").onclick=()=>openFigure();
  dialog.addEventListener("close",()=>{
    if(dialog.open)return;
    ++photoSession;++photoSupport;++previewVersion;photoRequest?.abort();photoRequest=null;photoBusy=false;showPendingPhoto(false);stopCamera();
  });
  // Eine nur auf dem Gerät gesicherte Figur still ins Konto nachladen.
  const syncLocal=async()=>{
    const mine=localPicture;
    if(!mine||saving)return;
    try{
      const response=await fetch(avatarEndpoint,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({avatar,picture:mine.split(",")[1],user:accountId}),cache:"no-store"});
      if(response.status===409){bindAccount(null);paintOpenLabel();return;}
      if(!response.ok)return;
      const saved=await response.json(), path=TourPicture.path(saved.picture);
      if(path&&localPicture===mine&&!saving){
        // Steht genau diese Figur gerade im offenen Studio, liegt sie jetzt schon im Konto.
        if(draftPicture===mine&&pictureAction===mine.split(",")[1]){draftPicture=path;pictureAction="keep";accountHas=true;}
        picture=path;storeLocal(null);paintOpenLabel();window.dispatchEvent(new CustomEvent("rundgang-figur-geladen"));}
    }catch{/* beim nächsten Öffnen erneut */}
  };
  const loadAccount=()=>{
    const revision=accountRevision;
    return fetch(avatarEndpoint,{cache:"no-store"}).then(async response=>{
      if(response.status===401||response.status===403){signedIn=false;picture=null;reuseButton.hidden=true;bindAccount(null);paintOpenLabel();return;}
      if(!response.ok)return;
      const saved=await response.json();
      if(revision===accountRevision)accountHas=!!saved.avatar;
      if(revision!==accountRevision||saving)return;
      bindAccount(saved.user);
      signedIn=true;reuseButton.hidden=false;
      if(saved.avatar)avatar=asModel(saved.avatar);
      picture=TourPicture.path(saved.picture);
      paintOpenLabel();
      window.dispatchEvent(new CustomEvent("rundgang-figur-geladen"));
      if(localPicture)void syncLocal();
      // Eine schon begonnene Auswahl bleibt. Nur eine gespeicherte Fotofigur geht vor, damit sie nicht verloren geht.
      if(dialog.open&&!photoBusy&&!pictureAction&&!shelved&&(!touched||picture||localPicture)){
        touched=false;
        draft=asModel(avatar);paintFields();draftPicture=localPicture??picture;
        pictureAction=localPicture?localPicture.split(",")[1]:picture?"keep":null;
        removePicture.hidden=!draftPicture;showPicture(draftPicture);
      }
    }).catch(()=>{});
  };
  paintOpenLabel();
  const accountReady=(termin?loadAccount():Promise.resolve()).then(()=>{accountKnown=true;});
  confirm.onclick=async()=>{
    if(confirm.disabled||!dialog.open)return;
    if(!accountKnown){
      // Erst wissen, ob ein Konto da ist: Sonst würde die Figur nur auf dem Gerät landen.
      waiting=true;enablePhotos();
      await Promise.race([accountReady,new Promise(resolve=>setTimeout(resolve,4000))]);
      waiting=false;enablePhotos();
      if(!dialog.open)return;
    }
    // Nichts geändert: sofort weiter, ohne erneutes Speichern.
    if(signedIn&&accountHas&&!touched&&(pictureAction===null||pictureAction==="keep")&&!TourMonitor.changed()){
      dialog.close();
      window.dispatchEvent(new CustomEvent("rundgang-gemeinsam-starten",{detail:{showAvatar:!!draftPicture,fehler:"",changed:false}}));
      return;
    }
    const newArt=typeof pictureAction==="string"&&pictureAction!=="keep";
    const showAvatar=!!draftPicture;
    let failCode="", fehler="", monitorFehler=false;
    if(signedIn||newArt){
      ++accountRevision;
      saving=photoBusy=true;enablePhotos();
      saveStatus.textContent="";
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),15_000);
      try{
        const response=await fetch(avatarEndpoint,{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({avatar:draft,picture:pictureAction,...(accountId?{user:accountId}:{})}),cache:"no-store",signal:controller.signal});
        failCode=response.status;
        if(response.status===401||response.status===403){signedIn=false;picture=null;bindAccount(null);throw Error("Bitte melde dich erneut in der App an, um deine Figur zu speichern.");}
        if(response.status===409){bindAccount(null);throw Error("Dein Konto hat sich geändert. Lade die Seite neu und versuche es noch einmal.");}
        if(response.status===429)throw Error("Zu viele Speicherversuche. Warte kurz und versuch es dann noch einmal.");
        if(!response.ok)throw Error();
        const saved=await response.json(), savedPicture=TourPicture.path(saved.picture);
        if(!saved.avatar||(showAvatar&&!savedPicture)){failCode="antwort";throw Error();}
        signedIn=accountHas=true;avatar=asModel(saved.avatar);picture=savedPicture;storeLocal(null);
      }catch(error){
        // Auch wenn das Speichern scheitert: nicht festhängen, sondern trotzdem in den Rundgang.
        failCode=failCode||(error?.name==="AbortError"?"zeit":"netz");
        fehler=(error instanceof Error&&error.name==="Error"&&error.message?error.message:
          "Figur nicht gespeichert. Versuch es über „Figur ändern“ noch einmal.")+" (FOTO-SPEICHERN "+failCode+")";
        saveStatus.textContent=fehler;avatar=asModel(draft);
        if(draftPicture&&draftPicture.startsWith("data:"))storeLocal(draftPicture);
      }finally{
        clearTimeout(timeout);saving=photoBusy=false;enablePhotos();
      }
    }else{
      avatar=asModel(draft);
      storeLocal(draftPicture&&draftPicture.startsWith("data:")?draftPicture:null);
    }
    try{localStorage.setItem(storageKey,JSON.stringify(avatar));}catch{/* optional */}
    paintOpenLabel();
    if(signedIn&&!fehler){
      saving=photoBusy=true;enablePhotos();
      try{fehler=await TourMonitor.save(showAvatar?draftPicture:null,avatar);}finally{saving=photoBusy=false;enablePhotos();}
      monitorFehler=!!fehler;
    }
    dialog.close();
    window.dispatchEvent(new CustomEvent("rundgang-gemeinsam-starten",{detail:{showAvatar:showAvatar&&(!fehler||monitorFehler||!!localPicture),fehler,changed:signedIn}}));
  };
  dialog.addEventListener("cancel",e=>{if(saving)e.preventDefault();else stopCamera();});
  cancel.onclick=()=>{if(!saving){stopCamera();dialog.close();}};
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
    open=Boolean(open&&chatAllowed);
    tools.hidden=!open;chat.classList.toggle("open",open);
    comp.textContent=open?"Schließen":"Schreiben";comp.setAttribute("aria-expanded",String(open));
    if(open)log.scrollTop=log.scrollHeight;
  }
  comp.onclick=()=>setOpen(tools.hidden);
  // „Chat“ blendet den ganzen Chat ein oder aus; die Wahl bleibt auf diesem Gerät gespeichert.
  const toggle=byId("probe-toggle"), onlineBox=byId("online-count"), onlineText=byId("online-text");
  function setShown(shown){
    chatShown=shown;
    if(!shown)setOpen(false);
    chat.classList.toggle("off",!shown);toggle.setAttribute("aria-pressed",String(shown));
    toggle.textContent=shown?"Chat":"Chat aus";
    try{localStorage.setItem("tc-das-k-chat",shown?"1":"0");}catch{/* optional */}
  }
  toggle.onclick=()=>{if(chatAllowed)setShown(chat.classList.contains("off"));};
  let chatShown=true;
  try{chatShown=localStorage.getItem("tc-das-k-chat")!=="0";}catch{/* optional */}
  setShown(chatShown);
  function setChatAccess(allowed){
    chatAllowed=allowed===true;chat.classList.toggle("guest-mode",!chatAllowed);
    chat.setAttribute("aria-label",chatAllowed?"Raumchat":"Rundgang-Verbindung");
    input.disabled=!chatAllowed;
    if(chatAllowed){chat.classList.toggle("off",!chatShown);}
    else{setOpen(false);chat.classList.remove("off");log.replaceChildren();connections.replaceChildren();input.value="";}
  }
  setChatAccess(false);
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
    if(!chatAllowed||muted.has(p.id))return;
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
  function stop(keepStand=false){
    ++attempt;
    roster="";const old=socket;socket=null;self=null;peers.clear();onlineStands.clear();if(!keepStand)joinedStand=null;mapVersion++;muted.clear();
    setChatAccess(false);chat.hidden=true;online(null);connections.replaceChildren();retryBox.replaceChildren();log.replaceChildren();
    review.hidden=true;review.replaceChildren();old?.close();
  }
  leave.onclick=()=>window.dispatchEvent(new Event("rundgang-zurueck"));

  reportBtn.onclick=async()=>{
    if(!isAdmin||!chatAllowed)return;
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
    setChatAccess(false);peers.clear();onlineStands.clear();mapVersion++;connections.replaceChildren();input.disabled=true;online(null);
    status.textContent=message;
    retryBox.replaceChildren(button("Erneut verbinden",()=>join(true)));
  }
  async function join(resume=false){
    stop(resume);
    const current=attempt;chat.hidden=false;ownName.textContent="";feedback.textContent="";
    status.textContent="Verbinde …";input.disabled=true;
    setOpen(false);
    try{
      const guest=await fetch("/api/rundgang/gast",{method:"POST",cache:"no-store"});
      if(current!==attempt)return;
      if(guest.status===429){offline("Viele Leute starten gerade. Versuche es in einem Moment erneut.");return;}
      if(!guest.ok)throw Error();
      const url=new URL("/api/rundgang/raum/besucher-das-k",location.href);
      if(termin)url.searchParams.set("termin",termin);
      if(resume)url.searchParams.set("weiter","1");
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
          self=p.id; joinedStand=Number.isInteger(p.stand)?p.stand:null;
          if(p.saved||joinedStand){avatar=asModel(p.avatar);picture=TourPicture.path(p.picture);}
          if(joinedStand)onlineStands.add(joinedStand);
          if([p.x,p.z,p.heading].every(Number.isFinite))
            window.dispatchEvent(new CustomEvent("rundgang-position-korrigieren",{detail:{...p,initial:true}}));
          firstPoseAt=Date.now()+80; setChatAccess(p.chatAllowed===true);
          ownName.textContent="Du bist "+p.name;
        }
        if(p.type==="stand-online"){
          if(p.online)onlineStands.add(p.stand);else onlineStands.delete(p.stand);
          mapVersion++;
        }
        if(p.type==="profile-saved")confirmProfile?.();
        if(p.type==="count"){status.textContent="";online(p.count);}
        if(p.type==="peer"){
          mapVersion++;
          if((p.stand?DasK.dealerNavigation:DasK).canStand(p.x,p.z)){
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
        if(p.type==="chat"&&chatAllowed)renderLine(p);
        if(p.type==="reported")feedback.textContent="Nachricht ans Team gemeldet.";
      });
    }catch{if(current===attempt)offline("Rundgang gerade nicht online erreichbar.");}
  }
  form.addEventListener("submit",e=>{
    e.preventDefault();
    if(!chatAllowed||input.disabled||!input.value.trim())return;
    if(Date.now()-sendAt<1900){feedback.textContent="Warte kurz, bevor du die nächste Nachricht sendest.";return;}
    feedback.textContent="";
    send("chat",{text:input.value});sendAt=Date.now();input.value="";
  });
  setInterval(()=>{
    if(socket?.readyState!==WebSocket.OPEN||socket.bufferedAmount>=2048||!positionState||!self||Date.now()<firstPoseAt)return;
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
    if(chatAllowed&&!chat.hidden&&now-lastUi>600){
      lastUi=now;
      const peersHere=[...peers.values()];
      const next=JSON.stringify(peersHere.map(peer=>{
        const area=DasK.regionAt(peer.x,peer.z)?.name??"DAS K";
        return [peer.id,peer.name,area,Math.round(DasK.distance(peer,position)*DasK.metresPerUnit),peer.chatAllowed===true];
      }));
      if(socket?.readyState===WebSocket.OPEN&&next!==roster&&!connections.contains(document.activeElement)){
        roster=next;
        const rows=JSON.parse(next).map(([id,name,area,metres,mayChat])=>{
          const row=document.createElement("div");
          const mention=mayChat?button(name,()=>{input.value="@"+name+" ";input.focus();}):document.createElement("span");
          if(!mayChat)mention.textContent=name;
          mention.style.color=nameColor(id);
          if(mayChat)mention.setAttribute("aria-label",name+" im Raumchat ansprechen");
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
  function saveBeforeProfile(){
    if(socket?.readyState!==WebSocket.OPEN)return Promise.resolve();
    confirmProfile?.();
    return new Promise(resolve=>{
      const done=()=>{clearTimeout(timer);confirmProfile=null;resolve();};
      const timer=setTimeout(done,280);confirmProfile=done;send("profile",{});
    });
  }
  return {tick,stop,join,openFigure, saveBeforeProfile, stand:()=>joinedStand, picture:()=>localPicture??picture, standOnline:n=>onlineStands.has(n), mapVersion:()=>mapVersion,visitors:()=>[...peers.values()],avatar:()=>avatar};
})();
