import {beforeEach,expect,it,vi} from "vitest";
import {GET as getMonitor,POST as postMonitor} from "@/app/api/einlass/[id]/monitor/route";
import {GET as getTeamState} from "@/app/api/einlass/[id]/team-state/route";
const mocks=vi.hoisted(()=>({getMyProfile:vi.fn(),read:vi.fn(),change:vi.fn(),hall:vi.fn(),kasse:vi.fn(),access:vi.fn(),desk:vi.fn(),entry:vi.fn(),staff:vi.fn(),readBudget:vi.fn(),writeBudget:vi.fn(),ipBudget:vi.fn()}));
vi.mock("@/lib/auth",()=>({getMyProfile:mocks.getMyProfile}));
vi.mock("@/lib/actions/monitor-remote",()=>({readRemoteMonitor:mocks.read,setRemoteMonitor:mocks.change}));
vi.mock("@/lib/actions/kasse",()=>({hallState:mocks.hall,kasseState:mocks.kasse}));
vi.mock("@/lib/actions/kasse-access",()=>({kasseAccessStatus:mocks.access}));
vi.mock("@/lib/actions/desk-wait",()=>({deskWaitSummary:mocks.desk}));
vi.mock("@/lib/actions/entry-wait",()=>({entryWaitSummary:mocks.entry}));
vi.mock("@/lib/actions/staff-station",()=>({staffStationStatus:mocks.staff}));
vi.mock("@opennextjs/cloudflare",()=>({getCloudflareContext:()=>({env:{RL_USER_READ:{limit:mocks.readBudget},RL_USER_WRITE:{limit:mocks.writeBudget},RL_IP_FLOOD:{limit:mocks.ipBudget}}})}));
const id="c770cd6b-d38a-4269-ab29-d157e2c71f03",params={params:Promise.resolve({id})},root="https://app.test";
let writes=0,reads=0;
function monitor(lane="entry",body?:object,origin=root){
 return new Request(`${root}/api/einlass/${id}/monitor?probe=1&lane=${lane}`,{headers:{"cf-connecting-ip":"192.0.2.1",...(body?{"Content-Type":"application/json","Origin":origin}:{})},method:body?"POST":"GET",...(body?{body:JSON.stringify(body)}:{})});
}
const team=(kind:string)=>new Request(`${root}/api/einlass/${id}/team-state?probe=1&kind=${kind}`,{headers:{"cf-connecting-ip":"192.0.2.1"}});
beforeEach(()=>{
 vi.clearAllMocks();writes=0;reads=0;mocks.getMyProfile.mockResolvedValue({role:"admin",id:"admin"});
 mocks.ipBudget.mockResolvedValue({success:true});mocks.readBudget.mockImplementation(async()=>({success:++reads<=1200}));mocks.writeBudget.mockImplementation(async()=>({success:++writes<=60}));
 mocks.read.mockResolvedValue({handoff:null,notice:false,sound:false,volume:45,connected:true,full:false,offline:false});mocks.change.mockResolvedValue({ok:true});
 for(const k of ["hall","kasse","access","desk","entry","staff"] as const)mocks[k].mockResolvedValue({ok:true});
});
it("three devices and two screens poll independently without burning the 60/minute control quota",async()=>{
 // More than the old write limit: monitor polls, both heartbeat screens, and both control screens' read-only queries.
 const polls=await Promise.all(Array.from({length:60},()=>Promise.all([getMonitor(monitor(),params),getMonitor(monitor("desk"),params),postMonitor(monitor("entry",{op:"heartbeat",heartbeat:{full:true,offline:false}}),params),postMonitor(monitor("desk",{op:"heartbeat",heartbeat:{full:true,offline:false}}),params),getTeamState(team("kasse"),params),getTeamState(team("hall"),params),getTeamState(team("desk_wait"),params),getTeamState(team("entry_wait"),params),getTeamState(team("staff"),params)])));
 expect(polls.flat().every(r=>r.status===200&&r.headers.get("Cache-Control")==="private, no-store")).toBe(true);
 expect(writes).toBe(0);expect(reads).toBe(540);
 const sound=await postMonitor(monitor("entry",{op:"change",action:"sound",value:1}),params);
 expect(sound.status).toBe(200);expect(await sound.json()).toEqual({ok:true});expect(writes).toBe(1);
 expect(mocks.change).toHaveBeenLastCalledWith({event:id,rehearsal:true,lane:"entry",action:"sound",value:1,number:undefined});
});
it("actual control writes are still limited, and foreign origins, guests and invalid routes are rejected",async()=>{
 for(let i=0;i<60;i++)expect((await postMonitor(monitor("entry",{op:"change",action:"volume",value:35}),params)).status).toBe(200);
 expect((await postMonitor(monitor("entry",{op:"change",action:"sound",value:1}),params)).status).toBe(429);expect(mocks.change).toHaveBeenCalledTimes(60);
 expect((await postMonitor(monitor("entry",{op:"change",action:"sound",value:1},"https://other.test"),params)).status).toBe(403);
 expect((await getMonitor(monitor("unknown"),params)).status).toBe(400);
 mocks.getMyProfile.mockResolvedValue({role:"member",id:"visitor"});
 expect((await getMonitor(monitor(),params)).status).toBe(403);
 expect((await getTeamState(team("kasse"),params)).status).toBe(403);
 expect((await postMonitor(monitor("entry",{op:"heartbeat",heartbeat:{full:true,offline:false}}),params)).status).toBe(403);
});
it("diagnostic SQL error is shown without raw database text",async()=>{
 mocks.change.mockResolvedValue({error:"forbidden",code:"42501"});
 const r=await postMonitor(monitor("entry",{op:"change",action:"sound",value:1}),params);
 expect(r.status).toBe(403);expect(await r.json()).toEqual({error:"forbidden",code:"42501"});
});
