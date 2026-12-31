import { getCloudflareContext } from '@opennextjs/cloudflare';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import type { RateLimiter } from '@/lib/rate-limit';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex'};
const schema=z.object({rehearsal:z.boolean(),code:z.string().regex(/^[A-F0-9]{24}$/).nullable()});
// Read-only POST: private claim code never appears in request URL or public cache. Does not spend the shared anonymous write quota.
export async function POST(request:Request,{params}:RouteContext<'/api/desk-wait/[id]'>){
 const {id}=await params;
 if(!z.uuid().safeParse(id).success)return Response.json({error:'invalid'},{status:400,headers});
 const ip=request.headers.get('cf-connecting-ip');const cf=(()=>{try{return getCloudflareContext()}catch{return null}})();
 const limiter=(cf?.env as {RL_IP_FLOOD?:RateLimiter}|undefined)?.RL_IP_FLOOD;
 if(limiter&&ip&&!(await limiter.limit({key:`desk-wait-read:${ip}`}).catch(()=>({success:true}))).success)return Response.json({error:'unavailable'},{status:429,headers});
 try{
  const body=await request.text();if(body.length>256)return Response.json({error:'invalid'},{status:400,headers});
  const p=schema.safeParse(JSON.parse(body));if(!p.success)return Response.json({error:'invalid'},{status:400,headers});
  const {data,error}=await (await createClient()).rpc('desk_wait_status',{p_event:id,p_rehearsal:p.data.rehearsal,p_code:p.data.code,p_action:'read'});
  return Response.json(error||!data?{error:'unavailable'}:data,{status:error||!data?503:200,headers});
 }catch{return Response.json({error:'unavailable'},{status:503,headers})}
}
