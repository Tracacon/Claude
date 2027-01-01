import {beforeEach,expect,it,vi} from "vitest";
import {POST} from "@/app/api/event-wifi/[id]/route";
const {rpc,createClient}=vi.hoisted(()=>({rpc:vi.fn(),createClient:vi.fn()}));
vi.mock("@/lib/supabase/server",()=>({createClient}));
const id="c770cd6b-d38a-4269-ab29-d157e2c71f03";
const context={params:Promise.resolve({id})};
const origin="https://app.example.test";
const request=(data:unknown,from=origin)=>new Request(`${origin}/api/event-wifi/${id}`,{method:"POST",headers:{origin:from,"content-type":"application/json"},body:JSON.stringify(data)});
beforeEach(()=>{rpc.mockReset().mockResolvedValue({data:[],error:null});createClient.mockReset().mockResolvedValue({rpc});});
it("only body requests are forwarded, and private response never cacheable",async()=>{
  const response=await POST(request({action:"read"}),context);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(response.headers.get("Vary")).toBe("Cookie");
  expect(rpc).toHaveBeenCalledExactlyOnceWith("event_wifi_read",{p_event:id,p_credentials:true});
});
it("rejects cross-origin, overridden event/audience in read, oversize body and invalid IDs",async()=>{
  for(const payload of [{action:"read",audience:"team"},{action:"admin",event:"other"},{action:"save",password:"x".repeat(4096)}]){
    expect((await POST(request(payload),context)).status).toBe(400);
  }
  expect((await POST(request({action:"admin"},"https://other.invalid"),context)).status).toBe(400);
  expect((await POST(request({action:"read"}),{params:Promise.resolve({id:"oops"})})).status).toBe(400);
  expect(rpc).not.toHaveBeenCalled();
});
it("admin RPC provides authoritative denial and no sensitive diagnostics",async()=>{
  rpc.mockResolvedValue({data:null,error:{code:"42501",message:"test-secret"}});
  const response=await POST(request({action:"admin"}),context);
  expect(response.status).toBe(403);
  expect(await response.json()).toEqual({error:"unavailable"});
  expect(rpc).toHaveBeenCalledExactlyOnceWith("event_wifi_admin_read",{p_event:id});
});
it("saves only exact fields with scoped event, no password in response",async()=>{
  rpc.mockResolvedValue({data:true,error:null});
  const data={action:"save",audience:"team",ssid:"test",password:"test-password",enabled:true,public_approved:false,available_from:"2027-01-03T05:00:00.000Z",available_until:"2027-01-03T18:00:00.000Z"};
  const response=await POST(request(data),context);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({data:true});
  expect(rpc).toHaveBeenCalledExactlyOnceWith("event_wifi_admin_save",{p_event:id,p_audience:"team",p_ssid:"test",p_password:"test-password",p_enabled:true,p_public_approved:false,p_from:data.available_from,p_until:data.available_until});
});
