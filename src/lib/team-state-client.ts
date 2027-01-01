import type {KasseHall,KasseState} from "@/lib/kasse";
import type {KasseAccess} from "@/lib/kasse-access";
import type {DeskWaitSummary} from "@/lib/desk-wait";
import type {StaffStationStatus} from "@/lib/staff-station";
import type {EntryWaitView} from "@/lib/entry-wait";
type Scope={event:string;rehearsal:boolean;at?:string|null};
type Fail={error:string};
async function read<T>({event,rehearsal,at}:Scope,kind:string):Promise<T|Fail>{
 const q=new URLSearchParams({kind});if(rehearsal)q.set("probe","1");if(rehearsal&&at)q.set("at",at);
 try{const r=await fetch(`/api/einlass/${event}/team-state?${q}`,{cache:"no-store",credentials:"same-origin",signal:AbortSignal.timeout(8000)});
  if(r.status===429)return {error:"unavailable"};
  return await r.json() as T|Fail;
 }catch{return {error:"unavailable"};}
}
export const readKasseState=(s:Scope)=>read<KasseState>(s,"kasse");
export const readHallState=(s:Scope)=>read<KasseHall>(s,"hall");
export const readDeskWaitSummary=(s:Scope)=>read<DeskWaitSummary>(s,"desk_wait");
export const readEntryWaitSummary=(s:Scope)=>read<EntryWaitView[]>(s,"entry_wait");
export const readKasseAccessStatus=(event:string)=>read<KasseAccess>({event,rehearsal:false},"access");

export const readStaffStation=(s:Scope)=>read<StaffStationStatus>(s,"staff");
