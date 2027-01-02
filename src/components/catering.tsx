"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "@/i18n/navigation";
import { AreaHeader } from "@/components/area-navigation";
import { CateringMenuPreview } from "@/components/catering-preview";
import type { MenuPreviewGroup } from "@/lib/catering-preview";
import { FLOOR_DEALERS, standLabel, standPath } from "@/lib/event-floor-plan";
import { createClient } from "@/lib/supabase/client";
import { prepareImage } from "@/lib/image";
import { CATERING_PHOTO_BUCKET, MAX_CATERING_PHOTO_BYTES, validCateringSource, validJpeg, cateringPhotoUrl } from "@/lib/catering-photo";

const NYCS = "c770cd6b-d38a-4269-ab29-d157e2c71f03";
const categories = ["drink", "food", "snack"] as const;
type Category = typeof categories[number];
type Item = { id: string; name: string; category: Category; price_cents: number; available: boolean; description?: string; photo_path?: string|null };
type Line = { id: string; name: string; qty: number; price_cents: number };
type Status = "requested"|"preparing"|"delivered"|"cancelled";
type Order = { id: string; stand_nr: number; items: Line[]; total_cents: number; status: Status; created_at: string };
type Data = { enabled: boolean; configured_enabled?: boolean; before_opening?: boolean; wait_minutes: number|null; photo_supported?: boolean; menu: Item[]; stands: number[]; orders: Order[] };
type Options = { staff: {id:string;name:string;allowed:boolean}[]; dealers:{id:string;name:string;stands:number[]}[] };
type EventChoice = {id:string;name:string};
type Props = {locale:string;staff:boolean;admin:boolean;preview?:MenuPreviewGroup[]};
const words = {
 de:{title:"Stand-Catering",none:"Keine freigegebene Messe vorhanden.",event:"Messe",refresh:"Aktualisieren",loading:"Wird geladen …",error:"Nicht gespeichert oder nicht erreichbar. Bitte erneut versuchen.",closed:"Catering ist zurzeit geschlossen. Die Speisekarte ist weiterhin sichtbar.",beforeOpen:"Die Speisekarte ist schon verfügbar. Bestellungen frühestens ab 03.01., 10:00 Uhr (nach Freigabe durch das Catering-Team).",waitUnknown:"Wartezeit wird vom Team bestätigt.",scheduleHint:"Die Freigabe kann jetzt gespeichert werden; neue Bestellungen sind frühestens ab 10:00 Uhr möglich.",waitOptional:"(optional)",wait:"Voraussichtliche Wartezeit",minutes:"Min.",stand:"Stand",noStand:"Deinem Konto ist noch kein Stand zugeordnet. Bitte wende dich ans Team.",menu:"Speisekarte",unavailable:"Nicht verfügbar",drink:"Getränke",food:"Speisen",snack:"Snacks",sum:"Gesamtpreis",request:"Bestellung anfragen",notice:"Anfrage zur Lieferung an deinen Stand. Keine Online-Zahlung. Das Team bestätigt die Bestellung durch den Status.",orders:"Bestellungen",mine:"Deine Bestellungen",requested:"Angefragt",preparing:"In Vorbereitung",delivered:"Übergeben",cancelled:"Abgesagt",prepare:"Vorbereiten",deliver:"Übergeben",cancel:"Absagen",map:"Im Hallenplan zeigen",empty:"Noch keine Bestellungen.",setup:"Catering einrichten",open:"Bestellungen annehmen",save:"Speichern",staff:"Catering-Team freigeben",add:"Neues Angebot",name:"Bezeichnung",price:"Preis (€)",category:"Kategorie",available:"Verfügbar",stands:"Standzuordnung korrigieren",standHint:"Standnummern auswählen (mehrere möglich).",priceChanged:"Das Angebot hat sich geändert. Kontrolliere bitte deine Auswahl und Preise.",tooMany:"Du hast bereits drei offene Anfragen.",saved:"Gespeichert",requestSent:"Anfrage gesendet.",qty:"Menge",addQty:"Hinzufügen",removeQty:"Entfernen",lastSync:"Letzte Aktualisierung",offline:"Verbindung unterbrochen. Angaben könnten veraltet sein.",noItems:"Noch keine Angebote verfügbar.",setupMissing:"Zum Öffnen zuerst verfügbare Angebote und Catering-Team einrichten (bei anderen Messen auch die Wartezeit).",all:"Alles",description:"Beschreibung (optional)",camera:"Foto aufnehmen",gallery:"Bild auswählen",removePhoto:"Foto entfernen",photoError:"Das Bild konnte nicht verarbeitet werden. Bitte JPEG, PNG oder WebP wählen (max. 20 MB).",photoPreparing:"Foto wird vorbereitet …",photoUpload:"Foto konnte nicht gespeichert werden. Deine Eingaben bleiben erhalten.",photoPreview:"Produktfoto-Vorschau",edit:"Bearbeiten",newItem:"Neues Produkt",photoUpgrade:"Fotos und Beschreibung sind nach der Datenbank-Aktualisierung verfügbar."},
 en:{title:"Stand catering",none:"No approved event available.",event:"Event",refresh:"Refresh",loading:"Loading …",error:"Could not save or connect. Please try again.",closed:"Catering is currently closed. The menu remains visible.",beforeOpen:"The menu is available now. Orders from 3 January at 10 am at the earliest, once the catering team opens requests.",waitUnknown:"The team will confirm the waiting time.",scheduleHint:"Save the approval now; new orders are possible from 10 am at the earliest.",waitOptional:"(optional)",wait:"Estimated wait",minutes:"min",stand:"Stand",noStand:"No stand is assigned to your account yet. Please contact the team.",menu:"Menu",unavailable:"Unavailable",drink:"Drinks",food:"Food",snack:"Snacks",sum:"Total",request:"Request order",notice:"Request delivery to your stand. No online payment. The team confirms the order through its status.",orders:"Orders",mine:"Your orders",requested:"Requested",preparing:"Preparing",delivered:"Delivered",cancelled:"Cancelled",prepare:"Prepare",deliver:"Delivered",cancel:"Cancel",map:"Show on floor plan",empty:"No orders yet.",setup:"Catering setup",open:"Accept orders",save:"Save",staff:"Authorize catering team",add:"New item",name:"Name",price:"Price (€)",category:"Category",available:"Available",stands:"Correct stand assignment",standHint:"Select stand numbers (multiple possible).",priceChanged:"The menu has changed. Please check your selection and prices.",tooMany:"You already have three open requests.",saved:"Saved",requestSent:"Request sent.",qty:"Quantity",addQty:"Add",removeQty:"Remove",lastSync:"Last update",offline:"Connection lost. Information may be outdated.",noItems:"No items available yet.",setupMissing:"Configure available items and catering staff before opening (plus a waiting time for other events).",all:"All",description:"Description (optional)",camera:"Take photo",gallery:"Choose picture",removePhoto:"Remove photo",photoError:"The picture could not be processed. Choose JPEG, PNG or WebP (max. 20 MB).",photoPreparing:"Preparing photo …",photoUpload:"The photo could not be saved. Your input is retained.",photoPreview:"Product photo preview",edit:"Edit",newItem:"New product",photoUpgrade:"Photos and descriptions will be available after the database update."}
};
type Copy = typeof words.de;
const standText = (event:string,nr:number) => event===NYCS?standLabel(nr):nr;
const money = (n:number,locale:string) => new Intl.NumberFormat(locale,{style:"currency",currency:"EUR"}).format(n/100);
export function Catering({locale,staff,admin,preview=[]}:Props) {
  const t = locale==="de"?words.de:words.en;
  const [events,setEvents]=useState<EventChoice[]|null>(null);
  const [event,setEvent]=useState("");
  const [data,setData]=useState<Data|null>(null);
  const [options,setOptions]=useState<Options|null>(null);
  const [filter,setFilter]=useState<Category|"all">("all");
  const [cart,setCart]=useState<Record<string,number>>({});
  const [stand,setStand]=useState<number|null>(null);
  const [notice,setNotice]=useState("");
  const [online,setOnline]=useState(true);
  const [last,setLast]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [uploading,setUploading]=useState(false);
  const uploadLock=useRef(false);
  const photoPaths=useRef(new WeakMap<Blob,string>());
  const [pending,setPending]=useState(false);
  const requestId=useRef<string|null>(null);
  const pendingRequest=useRef<{stand:number;items:{id:string;qty:number;price_cents:number}[];event:string}|null>(null);
  const generation=useRef(0);
  const inFlight=useRef<Promise<void>|null>(null);
  const db=useRef<ReturnType<typeof createClient>|null>(null);
  const api=useCallback(async<T,>(fn:string,args:Record<string,unknown>,timeout?:number)=> {
    db.current ??= createClient();
    const query=db.current.rpc(fn,args);
    const res=await (timeout?query.abortSignal(AbortSignal.timeout(timeout)):query);
    if(res.error) throw Error(res.error.message);
    return res.data as T;
  },[]);
  useEffect(()=>{
    let active=true;
    api<EventChoice[]>("catering_events",{p_staff:staff}).then(rows=>{
      if(!active)return;
      setEvents(rows); setEvent(rows[0]?.id??"");
    }).catch(()=>{if(active){setEvents([]);setNotice(t.error);}});
    return()=>{active=false;};
  },[api,staff,t.error]);
  const load=useCallback(async(force=false)=>{
    if(!event)return;
    const g=generation.current;
    while(inFlight.current){
      if(!force)return;
      await inFlight.current;
      if(g!==generation.current)return;
    }
    const current=(async()=>{
      try{
        const d=await api<Data>("catering_get",{p_event:event,p_staff:staff},8000);
        const o=admin?await api<Options>("catering_admin_get",{p_event:event},8000):null;
        if(g!==generation.current)return;
        setData(d);setOptions(o);setLast(Date.now());setOnline(true);
      }catch{if(g===generation.current)setOnline(false);}
    })();
    inFlight.current=current;
    try{await current;}finally{if(inFlight.current===current)inFlight.current=null;}
  },[event,staff,admin,api]);
  useEffect(()=>{
    const initial=setTimeout(()=>void load(true),0);
    const timer=setInterval(()=>{if(document.visibilityState==="visible")void load();},6000);
    return()=>{clearTimeout(initial);clearInterval(timer);};
  },[load]);
  const choose=(id:string)=>{
    generation.current++;setEvent(id);setData(null);setOptions(null);setFilter("all");setCart({});setStand(null);setNotice("");requestId.current=null;pendingRequest.current=null;setPending(false);
  };
  const act=async(fn:string,args:Record<string,unknown>,message=t.saved)=>{
    if(busy)return false;
    setBusy(true);setNotice("");
    try{const result=await api(fn,{p_event:event,...args});if(result===false)throw Error("conflict");
      await load(true);setNotice(message);return true;
    }catch(e){const error=String(e);await load(true);setNotice(error.includes("menu_changed")?t.priceChanged:error.includes("too_many_open")?t.tooMany:error.includes("setup_missing")?t.setupMissing:error.includes("closed")?(data?.before_opening?t.beforeOpen:t.closed):t.error);return false;
    }finally{setBusy(false);}
  };
  const saveItem=async(item:Item|undefined,args:Record<string,unknown>,photoAction:"keep"|"replace"|"remove",photo:Blob|null)=>{
    if(!data?.photo_supported)return act("catering_admin_item",args);
    if(uploadLock.current||busy)return false;
    uploadLock.current=true;setUploading(true);
    let path:string|null=null;
    try{
      if(photoAction==="replace"&&photo){
        path=photoPaths.current.get(photo)??`${event}/${crypto.randomUUID()}.jpg`;
        photoPaths.current.set(photo,path);
        const bucket=(db.current??=createClient()).storage.from(CATERING_PHOTO_BUCKET);
        const {error}=await bucket.upload(path,photo,{contentType:"image/jpeg",upsert:false});
        if(error&&!("code" in error && error.code==="ResourceAlreadyExists")&&!("statusCode" in error && error.statusCode==="409")&&!("statusCode" in error && error.statusCode==="Duplicate"))throw error;
      }
      const ok=await act("catering_admin_item_v2",{...args,p_photo_action:photoAction,p_photo_path:path});
      // Keep a possibly committed new upload until the response is confirmed; retry uses the same path.
      // Delete only the prior known object after successful replacement/removal. RLS protects any reference.
      const previous=item?.photo_path??data.menu.find(i=>i.id===args.p_create_id)?.photo_path;
      const obsolete=ok&&photoAction!=="keep"&&previous!==path?previous:null;
      if(obsolete)void (db.current??=createClient()).storage.from(CATERING_PHOTO_BUCKET).remove([obsolete]).catch(()=>{});
      return ok;
    }catch{
      setNotice(t.photoUpload);
      return false;
    }finally{uploadLock.current=false;setUploading(false);}
  };
  const selectedStand=stand!==null && data?.stands.includes(stand)?stand:data?.stands.length===1?data.stands[0]:null;
  const lines= data?.menu.filter(i=>i.available&&(cart[i.id]??0)>0).map(i=>({id:i.id,qty:cart[i.id],price_cents:i.price_cents}))??[];
  const total=lines.reduce((n,i)=>n+i.price_cents*i.qty,0);
  const qty=lines.reduce((n,i)=>n+i.qty,0);
  const selectedUnavailable=Object.keys(cart).some(id=>(cart[id]??0)>0&&!data?.menu.some(i=>i.id===id&&i.available));
  const order=async()=>{
    if(selectedStand===null||!lines.length||!data?.enabled||qty>50||selectedUnavailable||!online)return;
    if(!requestId.current){requestId.current=crypto.randomUUID();setPending(true);pendingRequest.current={stand:selectedStand,items:lines,event};}
    const p=pendingRequest.current!;
    const ok=await act("catering_request",{p_stand:p.stand,p_request:requestId.current,p_items:p.items},t.requestSent);
    if(ok){requestId.current=null;pendingRequest.current=null;setPending(false);setCart({});}
  };
  // On an uncertain send, a retry uses the same ID and exact snapshot. Cart changes require explicit fresh selection.
  const changeCart=(id:string,n:number)=>{if(busy)return;setCart(c=>({...c,[id]:Math.max(0,Math.min(50,(c[id]??0)+n))}));};
  return <div className="mx-auto max-w-3xl space-y-4 pb-20">
    <AreaHeader title={t.title}/>
    <div className="flex flex-wrap gap-2 items-end">
      <label className="grow min-w-0 text-sm font-bold">{t.event}
        <select className="input w-full mt-1" value={event} disabled={busy||uploading||pending||!events?.length} onChange={e=>choose(e.target.value)}>
          {events?.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </label>
      <button className="btn-ghost min-h-11" disabled={!event||busy} onClick={()=>void load()}>{t.refresh}</button>
    </div>
    {notice&&<p role="status" className="card font-semibold">{notice}</p>}
    {!events&&<p>{t.loading}</p>}
    {events?.length===0&&<p className="card">{t.none}</p>}
    {!staff&&events&&!events.some(e=>e.id===NYCS)&&<CateringMenuPreview locale={locale} groups={preview} account/>}
    {!online&&<p role="alert" className="card border-sun">{t.offline}</p>}
    {data&&<>
      <section className="card space-y-2">
        <p className="font-bold">{data.enabled ? (data.wait_minutes===null?t.waitUnknown:`${t.wait}: ${data.wait_minutes} ${t.minutes}`) : data.before_opening?t.beforeOpen:t.closed}</p>
        {last&&<p className="text-sm text-cream/75">{t.lastSync}: {new Date(last).toLocaleTimeString(locale,{hour:"2-digit",minute:"2-digit",second:"2-digit"})}</p>}
        {!staff&&(data.stands.length?<label className="block font-bold">{t.stand}<select className="input w-full mt-1" value={selectedStand??""} disabled={busy||pending} onChange={e=>setStand(e.target.value?Number(e.target.value):null)}><option value="" disabled>–</option>{data.stands.map(s=><option key={s} value={s}>{t.stand} {standText(event,s)}</option>)}</select></label>:<p>{t.noStand}</p>)}
      </section>
      {!staff&&<section aria-label={t.menu} className="space-y-3">
        {!data.menu.length&&<p className="card">{t.noItems}</p>}
        {data.menu.length>0&&<div className="flex flex-wrap gap-2" role="group" aria-label={t.category}>{(["all",...categories] as const).map(c=><button key={c} className={filter===c?"btn-primary":"btn-ghost"} aria-pressed={filter===c} onClick={()=>setFilter(c)}>{t[c]}</button>)}</div>}
        {categories.filter(c=>filter==="all"||filter===c).map(category=>{const items=data.menu.filter(i=>i.category===category);return items.length>0&&<section key={category} className="space-y-2"><h2 className="text-xl">{t[category]}</h2>{items.map(i=><div key={i.id} className="card flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex flex-1 basis-40 gap-2 items-start"><ProductImage url={cateringPhotoUrl(event,i.id,i.photo_path)} name={i.name}/><div className="min-w-0"><p className="font-bold break-words">{i.name}</p>{i.description&&<p className="text-sm break-words text-cream/75">{i.description}</p>}<p>{money(i.price_cents,locale)} {!i.available&&<span className="text-cream/70"> · {t.unavailable}</span>}</p></div></div>
          <div className="flex items-center gap-1 shrink-0">
            <button type="button" aria-label={`${i.name}: ${t.removeQty}`} className="btn-ghost min-h-11 min-w-11" disabled={busy||pending||!cart[i.id]} onClick={()=>changeCart(i.id,-1)}>−</button>
            <span aria-label={t.qty}>{cart[i.id]??0}</span>
            <button type="button" aria-label={`${i.name}: ${t.addQty}`} className="btn-ghost min-h-11 min-w-11" disabled={busy||pending||!i.available||!data.enabled||qty>=50} onClick={()=>changeCart(i.id,1)}>+</button>
          </div></div>)}</section>})}
        <div className={`card space-y-2 ${data.enabled&&qty>0?"sticky bottom-[var(--bottom-nav)] md:bottom-4":""}`}>
          <p className="font-bold text-lg">{t.sum}: {money(total,locale)}</p>
          <p className="text-sm">{t.notice}</p>
          <button className="btn-primary w-full min-h-12" disabled={!data.enabled||!online||busy||selectedStand===null||!lines.length||selectedUnavailable||qty>50} onClick={()=>void order()}>{t.request}</button>
          {pending&&<button className="btn-ghost w-full" disabled={busy||uploading||!online} onClick={()=>{requestId.current=null;pendingRequest.current=null;setPending(false);setCart({});void load();}}>{locale==="de"?"Auswahl zurücksetzen (Bestellungen prüfen)":"Reset selection (check orders)"}</button>}
        </div>
      </section>}
      <section className="space-y-2">
        <h2 className="text-xl">{staff?t.orders:t.mine}</h2>
        {!data.orders.length&&<p className="card">{t.empty}</p>}
        {data.orders.map(o=><article key={o.id} className="card space-y-2">
          <div className="flex flex-wrap justify-between items-center"><h3 className="text-lg font-bold">{t.stand} {standText(event,o.stand_nr)} · {t[o.status]}</h3><time dateTime={o.created_at}>{new Date(o.created_at).toLocaleTimeString(locale,{hour:"2-digit",minute:"2-digit"})}</time></div>
          <ul>{o.items.map(i=><li key={i.id}>{i.qty} × {i.name} · {money(i.price_cents*i.qty,locale)}</li>)}</ul>
          <p className="font-bold">{t.sum}: {money(o.total_cents,locale)}</p>
          {staff&&event===NYCS&&<Link className="btn-ghost block min-h-11 text-center" href={standPath(event,o.stand_nr)}>{t.map}</Link>}
          {staff&&(o.status==="requested"||o.status==="preparing")&&<div className="flex gap-2 flex-wrap">
            <button className="btn-primary grow min-h-11" disabled={busy||uploading||!online} onClick={()=>void act("catering_status",{p_id:o.id,p_status:o.status==="requested"?"preparing":"delivered"})}>{o.status==="requested"?t.prepare:t.deliver}</button>
            <button className="btn-ghost min-h-11" disabled={busy||uploading||!online} onClick={()=>void act("catering_status",{p_id:o.id,p_status:"cancelled"})}>{t.cancel}</button>
          </div>}
        </article>)}
      </section>
      {admin&&options&&<details className="card space-y-3"><summary className="cursor-pointer font-bold">{t.setup}</summary>
        <ConfigForm key={event+":"+(data.configured_enabled??data.enabled)+":"+data.wait_minutes} event={event} t={t} data={data} busy={busy||uploading||!online} save={(enabled,wait)=>void act("catering_admin_config",{p_enabled:enabled,p_wait:wait})}/>
        <h3 className="font-bold">{t.staff}</h3>
        {options.staff.map(u=><label key={u.id} className="flex items-center gap-2 min-h-11"><input type="checkbox" checked={u.allowed} disabled={busy||uploading||!online} onChange={e=>void act("catering_admin_staff",{p_user:u.id,p_allow:e.target.checked})}/>{u.name}</label>)}
        <h3 className="font-bold">{t.menu}</h3>
        {!data.photo_supported&&<p className="text-sm">{t.photoUpgrade}</p>}
        <ItemForm key={event+":new"} event={event} photoSupported={!!data.photo_supported} t={t} busy={busy||uploading||!online} save={(args,action,photo)=>saveItem(undefined,args,action,photo)}/>
        {data.menu.map(i=><details key={event+":"+i.id} className="border border-cream/20 rounded-lg p-2"><summary className="cursor-pointer min-h-11"><span className="inline-flex max-w-full items-center gap-2 align-middle"><ProductImage url={cateringPhotoUrl(event,i.id,i.photo_path)} name={i.name}/><span className="min-w-0 break-words">{i.name} · {money(i.price_cents,locale)} {!i.available&&" · "+t.unavailable}</span></span></summary><ItemForm key={JSON.stringify(i)} event={event} photoSupported={!!data.photo_supported} t={t} item={i} busy={busy||uploading||!online} save={(args,action,photo)=>saveItem(i,args,action,photo)}/></details>)}
        <h3 className="font-bold">{t.stands}</h3><p className="text-sm">{t.standHint}</p>
        {options.dealers.map(d=><StandForm key={d.id+JSON.stringify(d.stands)} t={t} event={event} dealer={d} busy={busy||uploading||!online} save={stands=>void act("catering_admin_stands",{p_user:d.id,p_stands:stands})}/>)}
      </details>}
    </>}
  </div>;
}
function ConfigForm({event,data,t,busy,save}:{event:string;data:Data;t:Copy;busy:boolean;save:(enabled:boolean,wait:number|null)=>void}){
  const [enabled,setEnabled]=useState(data.configured_enabled??data.enabled);const [wait,setWait]=useState(data.wait_minutes?.toString()??"");
  return <form className="space-y-2" onSubmit={e=>{e.preventDefault();save(enabled,wait?Number(wait):null);}}>
    <label className="flex gap-2 min-h-11 items-center"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>{t.open}</label>
    <label className="block">{t.wait} ({t.minutes}) {event===NYCS&&t.waitOptional}<input className="input w-full" type="number" min={1} max={240} required={enabled&&event!==NYCS} value={wait} onChange={e=>setWait(e.target.value)}/></label>
    {event===NYCS&&data.before_opening&&<p className="text-sm">{t.scheduleHint}</p>}
    <button className="btn-primary w-full" disabled={busy}>{t.save}</button>
  </form>;
}
function ProductImage({url,name}:{url?:string;name:string}){
  // Private API URLs and local object URLs cannot use the shared Next image cache.
  // eslint-disable-next-line @next/next/no-img-element
  return url?<img src={url} alt={name} width={64} height={64} className="h-16 w-16 shrink-0 rounded-lg object-cover bg-night-3" loading="lazy" decoding="async"/>:null;
}
function ItemForm({event,item,t,busy,photoSupported,save}:{event:string;item?:Item;t:Copy;busy:boolean;photoSupported:boolean;save:(a:Record<string,unknown>,action:"keep"|"replace"|"remove",photo:Blob|null)=>Promise<boolean>}){
  const [name,setName]=useState(item?.name??"");const [category,setCategory]=useState<Category>(item?.category??"drink");const [price,setPrice]=useState(item?(item.price_cents/100).toFixed(2):"");const [available,setAvailable]=useState(item?.available??false);
  const [description,setDescription]=useState(item?.description??"");
  const [photo,setPhoto]=useState<Blob|null>(null);
  const [preview,setPreview]=useState<string|undefined>();
  const [photoAction,setPhotoAction]=useState<"keep"|"replace"|"remove">("keep");
  const [processing,setProcessing]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  const createId=useRef<string|null>(null);
  useEffect(()=>{
    if(!photo)return;
    const url=URL.createObjectURL(photo);
    const timer=setTimeout(()=>setPreview(url),0);
    return()=>{clearTimeout(timer);URL.revokeObjectURL(url);};
  },[photo]);
  async function choosePhoto(file:File|undefined){
    if(!file||processing||saving||busy)return;
    setError("");setProcessing(true);
    try{
      if(!validCateringSource(file))throw Error("file");
      const {thumb}=await prepareImage(file);
      if(thumb.size>MAX_CATERING_PHOTO_BYTES||!validJpeg(new Uint8Array(await thumb.arrayBuffer())))throw Error("file");
      setPhoto(thumb);setPhotoAction("replace");
    }catch{setError(t.photoError);}
    finally{setProcessing(false);}
  }
  async function submit(e:FormEvent){
    e.preventDefault();if(!price.trim()||saving||processing)return;
    const p=Number(price);if(!Number.isFinite(p)||p<0||p>1000)return;
    setSaving(true);setError("");try{
      const args:Record<string,unknown>={p_id:item?.id??null,p_name:name,p_category:category,p_price:Math.round(p*100),p_available:available};
      if(photoSupported){
        args.p_description=description;
        if(!item&&!createId.current)createId.current=crypto.randomUUID();
        args.p_create_id=item?null:createId.current;
      }
      const ok=await save(args,photoAction,photo);
      if(ok&&!item){createId.current=null;setName("");setPrice("");setDescription("");setAvailable(false);setPhoto(null);setPreview(undefined);setPhotoAction("keep");}
    }finally{setSaving(false);}
  }
  const image=photoAction==="remove"?undefined:photoAction==="replace"?preview:cateringPhotoUrl(event,item?.id??"",item?.photo_path);
  const locked=busy||processing||saving;
  return <form onSubmit={e=>void submit(e)} className="space-y-2 border border-cream/20 rounded-lg p-2">
    {!item&&<h4 className="font-bold">{t.newItem}</h4>}
    {photoSupported&&<div className="space-y-2">
      {image&&<ProductImage url={image} name={t.photoPreview}/>}
      <div className="flex flex-wrap gap-2">
        <label className="btn-ghost cursor-pointer focus-within:ring-2 focus-within:ring-brand">{t.camera}<input aria-label={t.camera} type="file" accept="image/*" capture="environment" className="sr-only" disabled={locked} onChange={e=>{void choosePhoto(e.target.files?.[0]);e.target.value="";}}/></label>
        <label className="btn-ghost cursor-pointer focus-within:ring-2 focus-within:ring-brand">{t.gallery}<input aria-label={t.gallery} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif" className="sr-only" disabled={locked} onChange={e=>{void choosePhoto(e.target.files?.[0]);e.target.value="";}}/></label>
        {image&&<button type="button" className="btn-ghost" disabled={locked} onClick={()=>{setPhoto(null);setPreview(undefined);setPhotoAction("remove");}}>{t.removePhoto}</button>}
      </div>
      {processing&&<p role="status">{t.photoPreparing}</p>}
      {error&&<p role="alert" className="text-sm">{error}</p>}
    </div>}
    <label className="block">{t.name}<input className="input w-full" disabled={locked} required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
    {photoSupported&&<label className="block">{t.description}<textarea className="input w-full" disabled={locked} rows={2} maxLength={300} value={description} onChange={e=>setDescription(e.target.value)}/></label>}
    <label className="block">{t.category}<select className="input w-full" disabled={locked} value={category} onChange={e=>setCategory(e.target.value as Category)}>{categories.map(c=><option key={c} value={c}>{t[c]}</option>)}</select></label>
    <label className="block">{t.price}<input className="input w-full" type="number" min={0} step="0.01" max={1000} disabled={locked} required value={price} onChange={e=>setPrice(e.target.value)}/></label>
    <label className="flex items-center gap-2 min-h-11"><input type="checkbox" disabled={locked} checked={available} onChange={e=>setAvailable(e.target.checked)}/>{t.available}</label>
    <button className="btn-ghost w-full" disabled={locked}>{t.save}</button>
  </form>;
}
function StandForm({event,dealer,t,busy,save}:{event:string;dealer:Options["dealers"][number];t:Copy;busy:boolean;save:(s:number[])=>void}){
  const [values,setValues]=useState(dealer.stands);const [raw,setRaw]=useState(dealer.stands.join(","));
  return <details className="border border-cream/20 rounded-lg p-2">
    <summary className="cursor-pointer">{dealer.name} · {dealer.stands.map(n=>standText(event,n)).join(", ")||"–"}</summary>
    {event===NYCS?<div className="grid grid-cols-2 gap-1 max-h-60 overflow-auto">{FLOOR_DEALERS.map(d=><label key={d.nr} className="flex items-center gap-1 min-h-11"><input type="checkbox" checked={values.includes(d.nr)} onChange={e=>setValues(prev=>e.target.checked?[...prev,d.nr]:prev.filter(n=>n!==d.nr))}/>{standLabel(d.nr)} · {d.name}</label>)}</div>:<input className="input w-full" aria-label={t.stand} value={raw} onChange={e=>setRaw(e.target.value)}/>}
    <button className="btn-ghost w-full mt-2" disabled={busy} onClick={()=>save(event===NYCS?values:raw.split(",").map(n=>Number(n.trim())).filter(n=>Number.isInteger(n)&&n>0))}>{t.save}</button>
  </details>;
}
