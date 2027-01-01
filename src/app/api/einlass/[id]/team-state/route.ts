import {getCloudflareContext} from "@opennextjs/cloudflare";
import {getMyProfile} from "@/lib/auth";
import {checkRateLimit,type Limiters} from "@/lib/rate-limit";
import {hallState,kasseState} from "@/lib/actions/kasse";
import {kasseAccessStatus} from "@/lib/actions/kasse-access";
import {deskWaitSummary} from "@/lib/actions/desk-wait";
import {entryWaitSummary} from "@/lib/actions/entry-wait";
import {staffStationStatus} from "@/lib/actions/staff-station";
import {z} from "zod";
const headers={"Cache-Control":"private, no-store","Vary":"Cookie","X-Robots-Tag":"noindex"};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers});
const input=z.object({event:z.uuid(),rehearsal:z.boolean(),kind:z.enum(["hall","kasse","desk_wait","entry_wait","access","staff"]),at:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable()});
/** Only existing authenticated read functions; no queue updates, ticket consumption or count action. */
export async function GET(request:Request,{params}:RouteContext<"/api/einlass/[id]/team-state">){
 try{
  const {id}=await params,u=new URL(request.url);const parsed=input.safeParse({event:id,rehearsal:u.searchParams.get("probe")==="1",kind:u.searchParams.get("kind"),at:u.searchParams.get("at")});
  if(!parsed.success)return reply({error:"invalid"},400);
  const p=await getMyProfile();if(p?.role!=="admin"&&p?.role!=="team")return reply({error:"forbidden"},403);
  const env=(()=>{try{return getCloudflareContext().env as unknown as Limiters;}catch{return {};}})();
  if(!await checkRateLimit(env,{method:"GET",userId:p.id,ip:request.headers.get("cf-connecting-ip")}))return reply({error:"unavailable"},429);
  const {event,rehearsal,kind,at}=parsed.data,s={event,rehearsal};
  const data=kind==="hall"?await hallState(s):kind==="kasse"?await kasseState({...s,at:rehearsal?at:null}):kind==="desk_wait"?await deskWaitSummary(s):kind==="entry_wait"?await entryWaitSummary(s):kind==="staff"?await staffStationStatus(s):await kasseAccessStatus(event);
  return reply(data,"error"in data&&data.error==="forbidden"?403:200);
 }catch{return reply({error:"unavailable"},503);}
}
