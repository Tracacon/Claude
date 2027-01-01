import {getCloudflareContext} from "@opennextjs/cloudflare";
import {z} from "zod";
import {getMyProfile} from "@/lib/auth";
import {readRemoteMonitor,setRemoteMonitor} from "@/lib/actions/monitor-remote";
import {checkRateLimit,type Limiters} from "@/lib/rate-limit";

const headers={"Cache-Control":"private, no-store","Vary":"Cookie","X-Robots-Tag":"noindex"};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers});
const route=z.object({event:z.uuid(),lane:z.enum(["desk","entry"]),rehearsal:z.boolean()});
const heartbeat=z.object({full:z.boolean(),offline:z.boolean(),sound:z.boolean().optional(),volume:z.number().int().min(0).max(100).optional()});
const post=z.discriminatedUnion("op",[z.object({op:z.literal("heartbeat"),heartbeat}),z.object({op:z.literal("change"),action:z.enum(["notice","sound","volume","clear"]),value:z.number().int().min(0).max(100).optional(),number:z.number().int().positive().optional()})]);

async function scope(request:Request,id:string,method:"GET"|"POST"){
 const url=new URL(request.url);
 const r=route.safeParse({event:id,lane:url.searchParams.get("lane"),rehearsal:url.searchParams.get("probe")==="1"});
 if(!r.success)return reply({error:"unavailable",code:"INVALID_SCOPE"},400);
 const p=await getMyProfile();
 if(p?.role!=="admin"&&p?.role!=="team")return reply({error:"forbidden",code:"ROLE"},403);
 const env=(()=>{try{return getCloudflareContext().env as unknown as Limiters;}catch{return {};}})();
 // Only authenticated, scoped status/heartbeat traffic uses the read quota. Actual setting changes retain the exact normal write quota.
 if(!await checkRateLimit(env,{method,userId:p.id,ip:request.headers.get("cf-connecting-ip")}))return reply({error:"busy",code:"RATE_LIMIT"},429);
 return r.data;
}
function result(r:{error?:string;code?:string}|object){
 return reply(r,"error"in r?r.error==="missing"?503:r.error==="forbidden"?403:503:200);
}
export async function GET(request:Request,{params}:RouteContext<"/api/einlass/[id]/monitor">){
 try{const {id}=await params;const v=await scope(request,id,"GET");if(v instanceof Response)return v;return result(await readRemoteMonitor(v));}
 catch{return reply({error:"unavailable",code:"SERVER"},503);}
}
export async function POST(request:Request,{params}:RouteContext<"/api/einlass/[id]/monitor">){
 // Unlike public status, monitor settings and heartbeats are authenticated and can change server state.
 if(request.headers.get("origin")!==new URL(request.url).origin)return reply({error:"forbidden",code:"ORIGIN"},403);
 try{
  const {id}=await params,r=post.safeParse(await request.json());if(!r.success)return reply({error:"unavailable",code:"INVALID_INPUT"},400);
  const v=await scope(request,id,r.data.op==="heartbeat"?"GET":"POST");if(v instanceof Response)return v;
  if(r.data.op==="heartbeat")return result(await readRemoteMonitor({...v,heartbeat:r.data.heartbeat}));
  return result(await setRemoteMonitor({...v,action:r.data.action,value:r.data.value,number:r.data.number}));
 }catch{return reply({error:"unavailable",code:"SERVER"},503);}
}
