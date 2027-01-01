"use server";

import { randomBytes, createHash } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { getMyProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { hasServiceKey, serviceClient, serviceKey } from "@/lib/service";
import { HALL_GUEST_COOKIE, hallPlaces, isSelectableHallPlace, type HallGuestState, type HallGuestEntry, type HallGuestFailure } from "@/lib/hall-guest";

import { issueHallGuestToken, verifyHallGuestToken } from "@/lib/hall-guest-token";

const token = z.string().regex(/^[a-f0-9]{64}$/);
const base = z.object({event:z.uuid(),rehearsal:z.boolean()});
const hash = (s:string) => createHash("sha256").update(s).digest("hex");
async function team() { const p=await getMyProfile(); return p?.role==="team" || p?.role==="admin"; }
function result<T>(data:unknown,error:{code?:string}|null):T|HallGuestFailure {
  if(error || !data) return {error:error?.code==="PGRST202"?"missing":"unavailable"};
  if(typeof (data as HallGuestFailure).error==="string") return {error:(data as HallGuestFailure).error};
  return data as T;
}

export async function makeHallGuestInvite(input:z.input<typeof base>):Promise<{id:string;code:string;until:string}|HallGuestFailure> {
  const x=base.safeParse(input);
  if(!x.success || !(await team())) return {error:"forbidden"};
  if(!hasServiceKey()) return {error:"unavailable"};
  const code=randomBytes(32).toString("hex");
  const {data,error}=await (await createClient()).rpc("entry_hall_guest_invite",{p_event:x.data.event,p_rehearsal:x.data.rehearsal,p_hash:hash(code)});
  const res=result<{id:string;until:string}>(data,error);
  return "error" in res?res:{...res,code};
}

export async function hallGuestList(input:z.input<typeof base>):Promise<HallGuestEntry[]|HallGuestFailure> {
  const x=base.safeParse(input);
  if(!x.success || !(await team())) return {error:"forbidden"};
  const {data,error}=await (await createClient()).rpc("entry_hall_guest_list",{p_event:x.data.event,p_rehearsal:x.data.rehearsal});
  return result<HallGuestEntry[]>(data,error);
}
const revokeSchema=base.extend({id:z.uuid()});
export async function revokeHallGuest(input:z.input<typeof revokeSchema>):Promise<{ok:true}|HallGuestFailure> {
  const x=revokeSchema.safeParse(input);
  if(!x.success || !(await team())) return {error:"forbidden"};
  const {data,error}=await (await createClient()).rpc("entry_hall_guest_revoke",{p_event:x.data.event,p_rehearsal:x.data.rehearsal,p_id:x.data.id});
  return result<{ok:true}>(data,error);
}
const redeemSchema=z.object({event:z.uuid(),code:token});
export async function redeemHallGuest(input:z.input<typeof redeemSchema>):Promise<HallGuestState|HallGuestFailure> {
  const x=redeemSchema.safeParse(input);
  if(!x.success || !hasServiceKey()) return {error:"invalid"};
  const secret=randomBytes(32).toString("hex");
  const {data,error}=await serviceClient().rpc("entry_hall_guest_redeem",{p_event:x.data.event,p_invite:hash(x.data.code),p_session:hash(secret)});
  const r=result<HallGuestState>(data,error);
  if("error" in r) return r;
  const jar=await cookies();
  jar.set(HALL_GUEST_COOKIE,issueHallGuestToken(x.data.event,secret,Date.parse(r.expires),serviceKey()),{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",path:"/",expires:new Date(r.expires)});
  return r;
}
const stepSchema=z.object({event:z.uuid(),action:z.enum(["status","choose","tick","leave"]),place:z.enum(hallPlaces).nullable().default(null),delta:z.union([z.literal(-1),z.literal(1),z.literal(5)]).nullable().default(null),op:z.uuid().nullable().default(null)});
export async function stepHallGuest(input:z.input<typeof stepSchema>):Promise<HallGuestState|{closed:true}|HallGuestFailure> {
  const x=stepSchema.safeParse(input);
  if(!x.success || !hasServiceKey()) return {error:"invalid"};
  if(x.data.action==="choose" && (!x.data.place || !isSelectableHallPlace(x.data.event,x.data.place))) return {error:"invalid"};
  const jar=await cookies();
  const s=verifyHallGuestToken(jar.get(HALL_GUEST_COOKIE)?.value,serviceKey());
  if(!s || s.event!==x.data.event) return {error:"expired"};
  const {data,error}=await serviceClient().rpc("entry_hall_guest_step",{p_event:x.data.event,p_session:hash(s.secret),p_action:x.data.action,p_place:x.data.place,p_delta:x.data.delta,p_op:x.data.op});
  const r=result<HallGuestState|{closed:true}>(data,error);
  if("closed" in r) jar.delete(HALL_GUEST_COOKIE);
  return r;
}


const guestBatchSchema=z.object({event:z.uuid(),guest:z.uuid(),place:z.enum(hallPlaces),ops:z.array(z.object({op:z.uuid(),delta:z.union([z.literal(-1),z.literal(1),z.literal(5)])})).min(1).max(100)});
export async function tickHallGuestMany(input:z.input<typeof guestBatchSchema>):Promise<HallGuestState|HallGuestFailure> {
  const x=guestBatchSchema.safeParse(input);
  if(!x.success || !hasServiceKey() || !isSelectableHallPlace(x.data.event,x.data.place)) return {error:"invalid"};
  const jar=await cookies(),s=verifyHallGuestToken(jar.get(HALL_GUEST_COOKIE)?.value,serviceKey());
  if(!s || s.event!==x.data.event) return {error:"expired"};
  const {event,guest,place,ops}=x.data;
  const {data,error}=await serviceClient().rpc("entry_hall_guest_tick_many",{p_event:event,p_session:hash(s.secret),p_guest:guest,p_place:place,p_ops:ops});
  const r=result<HallGuestState>(data,error);
  if("error" in r)return r.error==="missing"?{error:"batch_missing"}:r;
  return r.id===guest&&r.place===place&&Number.isInteger(r.count)?r:{error:"unavailable"};
}
