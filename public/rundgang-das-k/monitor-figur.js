/* Freiwillig: die eigene Figur auf den Messe-Monitoren zeigen. Das Team gibt sie vorher frei. */
globalThis.TourMonitor=(()=>{
  const termin=new URLSearchParams(location.search).get("termin")??"";
  const endpoint="/api/monitorfigur?termin="+encodeURIComponent(termin);
  const byId=id=>document.getElementById(id);
  const words={pending:"Wartet auf die Freigabe durch das Team.",approved:"Freigegeben: Deine Figur läuft auf den Monitoren.",
    rejected:"Das Team hat diese Figur nicht freigegeben. Mit einer anderen Figur kannst du es noch einmal versuchen."};
  let ready=false, status=null, version=0;
  function paint(){
    byId("avatar-monitor").hidden=!ready;
    byId("avatar-monitor-on").checked=!!status;
    byId("avatar-monitor-status").textContent=words[status]??"";
  }
  // Nur für Angemeldete bei einem laufenden oder kommenden Termin sichtbar
  async function open(){
    const current=++version;ready=false;status=null;paint();
    if(!termin)return;
    try{
      const response=await fetch(endpoint,{cache:"no-store"});
      const answer=response.ok?await response.json():null;
      if(current!==version||!answer||answer.status==="closed")return;
      ready=true;status=answer.status;paint();
    }catch{/* ohne Verbindung bleibt das Häkchen verborgen */}
  }
  const asData=blob=>new Promise((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=reject;reader.readAsDataURL(blob);
  });
  async function picture(source,avatar){
    if(source?.startsWith("data:"))return source.split(",")[1];
    if(source){
      const response=await fetch(source);if(!response.ok)throw Error();
      return asData(await response.blob());
    }
    const canvas=TourAvatar.cutout(avatar);if(!canvas)throw Error();
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
    return (await TourPicture.draft(blob)).src.split(",")[1];
  }
  /** Nach „Weiter“: einreichen, erneuern oder löschen. Gibt eine Meldung zurück, wenn etwas nicht geklappt hat. */
  async function save(source,avatar){
    const on=byId("avatar-monitor-on").checked;
    if(!ready||(!on&&!status))return "";
    try{
      const response=await fetch(endpoint,on?{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({picture:await picture(source,avatar)}),signal:AbortSignal.timeout(15_000)}:{method:"DELETE",signal:AbortSignal.timeout(15_000)});
      if(!response.ok)throw Error();
      status=(await response.json()).status;return "";
    }catch{
      return on?"Deine Figur ist gespeichert, aber noch nicht für die Monitore angemeldet. Versuch es über „Figur ändern“ noch einmal.":
        "Deine Figur konnte nicht von den Monitoren genommen werden. Versuch es über „Figur ändern“ noch einmal.";
    }
  }
  /** Häkchen anders als der gespeicherte Stand? */
  const changed=()=>ready&&byId("avatar-monitor-on").checked!==!!status;
  return {open,save,changed};
})();
