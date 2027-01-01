"use server";
import { z } from "zod";
import { getMyProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type {StaffStationStatus} from "@/lib/staff-station";
type Fail={error:string};
const base={event:z.uuid(),rehearsal:z.boolean()};
async function team(){const u=await getMyProfile();return u?.role==="team"||u?.role==="admin";}
export async function staffStationStatus(input:{event:string;rehearsal:boolean}):Promise<StaffStationStatus|Fail>{
 const p=z.object(base).safeParse(input);if(!p.success||!await team())return {error:"forbidden"};
 const {data,error}=await(await createClient()).rpc("entry_staff_status",{p_event:p.data.event,p_rehearsal:p.data.rehearsal});
 return error||!data?{error:error?.code==="PGRST202"?"missing":"unavailable"}:data;
}
export async function staffDeskIssue(input:{event:string;rehearsal:boolean;request:string;code:string;persons:number}):Promise<{ok:true;number:number}|Fail>{
 const p=z.object({...base,request:z.uuid(),code:z.string().regex(/^[A-F0-9]{24}$/),persons:z.number().int().min(1).max(50)}).safeParse(input);
 if(!p.success||!await team())return {error:"forbidden"};
 const v=p.data;const {data,error}=await(await createClient()).rpc("desk_staff_issue",{p_event:v.event,p_rehearsal:v.rehearsal,p_request:v.request,p_handoff:v.code,p_count:v.persons});
 return error||!data?{error:error?.code==="PGRST202"?"missing":error?.code==="42501"?"forbidden":"unavailable"}:data;
}
