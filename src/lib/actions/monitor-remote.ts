"use server";
import { z } from "zod";
import { getMyProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { RemoteMonitorState } from "@/lib/monitor-remote";
const base = {event:z.uuid(),rehearsal:z.boolean(),lane:z.enum(["desk","entry"])};
export async function readRemoteMonitor(input:{event:string;rehearsal:boolean;lane:"desk"|"entry";heartbeat?:{full:boolean;offline:boolean;sound?:boolean;volume?:number}}):Promise<RemoteMonitorState | {error:"missing"|"forbidden"|"unavailable"}>{
 const r=z.object({...base,heartbeat:z.object({full:z.boolean(),offline:z.boolean(),sound:z.boolean().optional(),volume:z.number().int().min(0).max(100).optional()}).optional()}).safeParse(input);
 if(!r.success)return {error:"forbidden"};
 const p=await getMyProfile();if(p?.role!=="admin"&&p?.role!=="team")return {error:"forbidden"};
 const v=r.data;const {data,error}=await(await createClient()).rpc("monitor_remote_get",{p_event:v.event,p_rehearsal:v.rehearsal,p_lane:v.lane,p_full:v.heartbeat?.full??null,p_offline:v.heartbeat?.offline??null,p_default_sound:v.heartbeat?.sound??null,p_default_volume:v.heartbeat?.volume??null});
 return error||!data?{error:error?.code==="PGRST202"?"missing":"unavailable"}:data;
}
export async function setRemoteMonitor(input:{event:string;rehearsal:boolean;lane:"desk"|"entry";action:"notice"|"sound"|"volume"|"clear";value?:number;number?:number}):Promise<{ok:true}|{error:"missing"|"forbidden"|"unavailable"}>{
 const r=z.object({...base,action:z.enum(["notice","sound","volume","clear"]),value:z.number().int().min(0).max(100).optional(),number:z.number().int().positive().optional()}).safeParse(input);
 if(!r.success)return {error:"forbidden"};
 const v=r.data,p=await getMyProfile();if(p?.role!=="admin"&&!(p?.role==="team"&&v.rehearsal&&v.lane==="desk"))return {error:"forbidden"};
 const {data,error}=await(await createClient()).rpc("monitor_remote_set",{p_event:v.event,p_rehearsal:v.rehearsal,p_lane:v.lane,p_action:v.action,p_value:v.value??null,p_number:v.number??null});
 return error||data!==true?{error:error?.code==="PGRST202"?"missing":"unavailable"}:{ok:true};
}
