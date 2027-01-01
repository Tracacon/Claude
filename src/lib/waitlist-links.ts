import { deskGuestPath, validDeskCode } from "./desk-wait";

export type WaitlistLink = { event: string; rehearsal: boolean; lane: "desk" | "entry"; paid: boolean };
type Saved = WaitlistLink & { at: number; terminal?: boolean };
const META = "tc.waitlist.links";
export const WAITLIST_CHANGED = "tracacon:waitlist";
const EVENT = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CREDENTIAL_KEY = /^tc\.(entry|desk)\.wait\.([0-9a-f-]{36})\.(true|false)$/i;
const MAX_AGE = 36 * 3600_000;
const id = (v: WaitlistLink) => `${v.event}:${v.rehearsal}:${v.lane}`;
function valid(v: unknown): v is Saved {
  if (!v || typeof v !== "object") return false;
  const x = v as Saved;
  return typeof x.event === "string" && EVENT.test(x.event) && typeof x.rehearsal === "boolean" &&
    (x.lane === "desk" || x.lane === "entry") && typeof x.paid === "boolean" && Number.isFinite(x.at);
}
function stored(storage: Storage): Saved[] {
  try {
    const raw: unknown = JSON.parse(storage.getItem(META) ?? "[]");
    return Array.isArray(raw) ? raw.filter(valid) : [];
  } catch { return []; }
}

/** Auch vor dem Update eingelöste Codes bleiben erreichbar. Geheimnisse bleiben ausschließlich im alten lokalen Speicher. */
export function waitlistLinks(storage: Storage, now=Date.now()): WaitlistLink[] {
  const saved = stored(storage);
  const known = new Map(saved.map(v => [id(v), v]));
  const candidates = saved.filter(v => !v.terminal && now-v.at < MAX_AGE);
  for (let i=0; i<storage.length; i++) {
    const key = storage.key(i);
    const match = key?.match(CREDENTIAL_KEY);
    if (!match || !EVENT.test(match[2]) || !validDeskCode(storage.getItem(key!) ?? "")) continue;
    const link: Saved = {event:match[2], rehearsal:match[3]==="true", lane:match[1] as WaitlistLink["lane"], paid:false, at:now};
    if (!known.has(id(link))) candidates.push(link);
  }
  return candidates.sort((a,b)=>Number(a.rehearsal)-Number(b.rehearsal) || Number(b.paid)-Number(a.paid) || b.at-a.at)
    .map(({event,rehearsal,lane,paid})=>({event,rehearsal,lane,paid}));
}
export function waitlistHref(v: WaitlistLink) {
  if(v.lane==="desk"&&!v.paid) return deskGuestPath(v.event,v.rehearsal);
  const params=[v.rehearsal?"probe=1":"",v.lane==="desk"?"vonKasse=1":""].filter(Boolean).join("&");
  return `/einlass/${v.event}${params?"?"+params:""}`;
}
/** Kein Code, keine Nummer und keine Kontodaten im Link oder in der Navigations-Metadatei. */
export function rememberWaitlist(v: WaitlistLink, terminal=false, fresh=false) {
  if (!EVENT.test(v.event)) return;
  try {
    const list=stored(localStorage), previous=list.find(x=>id(x)===id(v));
    if(!fresh && previous?.paid && !v.paid && !terminal) return; // K-Poll darf einen bereits übernommenen E-Platz nicht zurückstufen.
    if(!fresh && previous && previous.paid===v.paid && !!previous.terminal===terminal && Date.now()-previous.at<300_000)return;
    localStorage.setItem(META,JSON.stringify([...list.filter(x=>id(x)!==id(v)),{...v,terminal,at:Date.now()}].slice(-30)));
    window.dispatchEvent(new Event(WAITLIST_CHANGED));
  }catch{/* Speicher gesperrt: Statusseite bleibt nutzbar. */}
}
export function subscribeWaitlists(update:()=>void){
  window.addEventListener(WAITLIST_CHANGED,update);window.addEventListener("storage",update);window.addEventListener("pageshow",update);
  return()=>{window.removeEventListener(WAITLIST_CHANGED,update);window.removeEventListener("storage",update);window.removeEventListener("pageshow",update);};
}
