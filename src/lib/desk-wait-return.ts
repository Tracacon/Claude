import "server-only";
import { cookies } from "next/headers";
import { deskGuestPath } from "@/lib/desk-wait";
import { z } from "zod";
const KEY="tc_desk_wait_return";
export async function rememberDeskWait(event:string){
 if(!z.uuid().safeParse(event).success)return;
 (await cookies()).set(KEY,event,{path:'/',httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',maxAge:1800});
}
export async function takeDeskWait(){
 const jar=await cookies();const value=jar.get(KEY)?.value;
 if(!value)return null;jar.delete(KEY);
 return z.uuid().safeParse(value).success?deskGuestPath(value):null;
}
