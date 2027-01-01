import {beforeEach,afterEach,expect,it,vi} from "vitest";
import {GET as status} from "@/app/api/einlass/[id]/route";
import {GET as times} from "@/app/api/einlass/[id]/zeiten/route";
const {readEntry,readEntryTicket,readParkTimes,limit}=vi.hoisted(()=>({readEntry:vi.fn(),readEntryTicket:vi.fn(),readParkTimes:vi.fn(),limit:vi.fn()}));
vi.mock("@/lib/entry-data",()=>({readEntry,readEntryTicket,readParkTimes}));
vi.mock("@opennextjs/cloudflare",()=>({getCloudflareContext:()=>({env:{RL_IP_FLOOD:{limit}},ctx:{waitUntil:()=>{}}})}));
const id="c770cd6b-d38a-4269-ab29-d157e2c71f03",params={params:Promise.resolve({id})};
const request=(suffix="")=>new Request(`https://app.example.test/api/einlass/${id}${suffix}`,{headers:{"cf-connecting-ip":"192.0.2.1"}});
beforeEach(()=>{
 const cache=new Map<string,Response>();
 vi.stubGlobal("caches",{default:{match:async(k:Request)=>cache.get(k.url)?.clone(),put:async(k:Request,r:Response)=>{cache.set(k.url,r.clone());}}});
 readEntry.mockReset().mockResolvedValue({serverNow:new Date().toISOString(),calledThrough:12,closed:false});
 readParkTimes.mockReset().mockResolvedValue({early:"10:00",regular:"11:00",late:"14:00",ends:"18:00"});
 readEntryTicket.mockReset().mockResolvedValue(true);limit.mockReset().mockResolvedValue({success:true});
});
afterEach(()=>vi.unstubAllGlobals());
it("500 simultaneous visitors behind the same Wi-Fi get shared public status and times even if uncached IP budget is exhausted",async()=>{
 expect((await status(request(),params)).status).toBe(200);expect((await times(request("/zeiten"),params)).status).toBe(200);
 limit.mockResolvedValue({success:false});
 const replies=await Promise.all(Array.from({length:500},()=>status(request(),params)));
 expect(replies.every(r=>r.status===200&&r.headers.get("Cache-Control")==="no-store")).toBe(true);
 expect((await replies[499].json()).state).toMatchObject({calledThrough:12});
 const timeReplies=await Promise.all(Array.from({length:500},()=>times(request("/zeiten"),params)));
 expect(timeReplies.every(r=>r.status===200)).toBe(true);
 expect(readEntry).toHaveBeenCalledTimes(1);expect(readParkTimes).toHaveBeenCalledTimes(1);
 expect((await status(request("?nummer=5"),params)).status).toBe(429);expect(readEntryTicket).not.toHaveBeenCalled();
 expect((await status(request("?tageskasse=1"),params)).status).toBe(429);
});
