import "server-only";
import { cookies } from "next/headers";
import { deskGuestPath } from "@/lib/desk-wait";
import { z } from "zod";
const KEY="tc_desk_wait_return";
export async function rememberDeskWait(event:string,desk=true){
 if(!z.uuid().safeParse(event).success)return;
 (await cookies()).set(KEY,desk?event:`entry:${event}`,{path:'/',httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',maxAge:1800});
}
export async function takeDeskWait(){
 const jar=await cookies();const value=jar.get(KEY)?.value;
 if(!value)return null;jar.delete(KEY);
 if(value.startsWith("entry:")){const event=value.slice(6);return z.uuid().safeParse(event).success?`/einlass/${event}`:null;}
 return z.uuid().safeParse(value).success?deskGuestPath(value):null;
}
