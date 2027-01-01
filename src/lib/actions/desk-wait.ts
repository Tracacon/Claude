"use server";
import { z } from "zod";
import { rememberDeskWait } from "@/lib/desk-wait-return";
import { getMyProfile } from "@/lib/auth";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { type DeskWaitStatus, type DeskWaitSummary } from "@/lib/desk-wait";
import { pushDeskWait } from "@/lib/push";
import { readDeskWaitEnabled } from "@/lib/desk-wait-data";
const base={event:z.uuid(),rehearsal:z.boolean()};
const code=z.string().regex(/^[A-F0-9]{24}$/);
type Fail={error:string};
const controlRole=async (rehearsal:boolean)=>{const p=await getMyProfile();return p?.role==='admin'||rehearsal&&p?.role==='team';};
export async function deskWaitIssue(input: {event:string;rehearsal:boolean;request:string;code:string;persons:number}):Promise<{ok:true;number:number}|Fail>{
 const v=z.object({...base,request:z.uuid(),code,persons:z.number().int().min(1).max(50)}).safeParse(input);
 if(!v.success||!await controlRole(v.data.rehearsal))return {error:'forbidden'};
 const p=v.data;const db=await createClient();const args={p_event:p.event,p_rehearsal:p.rehearsal,p_request:p.request,p_handoff:p.code};
 let {data,error}=await db.rpc('monitor_remote_issue',{...args,p_lane:'desk',p_count:p.persons});
 if(error?.code==='PGRST202')({data,error}=await db.rpc('desk_wait_issue_handoff',{...args,p_persons:p.persons}));
 return error||!data?{error:error?.code==='PGRST202'?'missing':'unavailable'}:data;
}
export async function deskWaitRedeem(input:{event:string;rehearsal:boolean;handoff:string;privateCode:string}):Promise<{ok:true;number:number}|Fail>{
 const v=z.object({...base,handoff:code,privateCode:code}).safeParse(input);if(!v.success)return {error:"invalid"};
 const p=v.data;const {data,error}=await(await createClient()).rpc("desk_wait_redeem",{p_event:p.event,p_rehearsal:p.rehearsal,p_handoff:p.handoff,p_private:p.privateCode});return error||!data?{error:"unavailable"}:data;
}
export async function deskWaitSetEstimate(input:{event:string;rehearsal:boolean;minutes:number|null}):Promise<{ok:true}|Fail>{
 const v=z.object({...base,minutes:z.number().int().min(1).max(240).nullable()}).safeParse(input);if(!v.success||!await controlRole(v.data.rehearsal))return {error:"forbidden"};
 const p=v.data;const {data,error}=await(await createClient()).rpc("desk_wait_estimate_set",{p_event:p.event,p_rehearsal:p.rehearsal,p_minutes:p.minutes});return !error&&data===true?{ok:true}:{error:"unavailable"};
}
export async function deskWaitConfigure(event:string,enabled:boolean):Promise<{ok:true}|Fail>{
 if(!z.uuid().safeParse(event).success||typeof enabled!=='boolean'||!await controlRole(false))return {error:'forbidden'};
 const {data,error}=await (await createClient()).rpc('desk_wait_set_enabled',{p_event:event,p_enabled:enabled});
 return !error&&data===true?{ok:true}:{error:'unavailable'};
}
export async function deskWaitWarn(input:{event:string;rehearsal:boolean}):Promise<{ok:true;number:number}|Fail>{
 const v=z.object(base).safeParse(input);if(!v.success||!await controlRole(v.data.rehearsal))return {error:'forbidden'};
 const p=v.data;const {data,error}=await (await createClient()).rpc('desk_wait_warn',{p_event:p.event,p_rehearsal:p.rehearsal});
 if(error||!data)return {error:'unavailable'};
 if(data.ok&&!p.rehearsal)pushDeskWait(p.event);
 return data;
}
export async function deskWaitStatus(input:{event:string;rehearsal:boolean;code:string|null;action:'read'|'cancel'|'bind'|'mute'}):Promise<DeskWaitStatus|Fail>{
 const v=z.object({...base,code:code.nullable(),action:z.enum(['read','cancel','bind','mute'])}).safeParse(input);
 if(!v.success)return {error:'invalid'};
 const p=v.data;const {data,error}=await (await createClient()).rpc('desk_wait_status',{p_event:p.event,p_rehearsal:p.rehearsal,p_code:p.code,p_action:p.action});
 return error||!data?{error:'unavailable'}:data;
}
export async function deskWaitLogin(event:string){
 if(!z.uuid().safeParse(event).success||!await readDeskWaitEnabled(event,false))return;
 await rememberDeskWait(event);
 redirect({href:'/anmelden',locale:await getLocale()});
}

export async function deskWaitSummary(input:{event:string;rehearsal:boolean}):Promise<DeskWaitSummary|Fail>{
 const v=z.object(base).safeParse(input);if(!v.success||!await controlRole(v.data.rehearsal))return {error:'forbidden'};
 const {data,error}=await (await createClient()).rpc('desk_wait_summary',{p_event:v.data.event,p_rehearsal:v.data.rehearsal});
 return error||!data?{error:'unavailable'}:data;
}
