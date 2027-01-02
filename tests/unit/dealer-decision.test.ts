import { beforeEach, expect, it, vi } from "vitest";
import { decideDealer } from "@/lib/actions/dealer-accounts";
const mocks=vi.hoisted(()=>({role:vi.fn(),rpc:vi.fn(),revalidate:vi.fn()}));
vi.mock("next/cache",()=>({revalidatePath:mocks.revalidate}));
vi.mock("next-intl/server",()=>({getLocale:async()=>"de"}));
vi.mock("@/i18n/navigation",()=>({redirect:vi.fn()}));
vi.mock("@/lib/auth",()=>({requireRole:mocks.role,requireProfile:vi.fn()}));
vi.mock("@/lib/events",()=>({getEvent:vi.fn()}));
vi.mock("@/lib/event-hall-plan",()=>({hasDasKHallPlan:vi.fn()}));
vi.mock("@/lib/marketplace",()=>({UUID_PATTERN:/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i}));
vi.mock("@/lib/supabase/server",()=>({createClient:async()=>({rpc:mocks.rpc})}));
const user="10000000-0000-4000-8000-000000000001";
const event="10000000-0000-4000-8000-000000000002";
const form=(action="1",id=user)=>{const fd=new FormData();fd.set("user",id);fd.set("event",event);fd.set("approve",action);return fd;};
beforeEach(()=>{vi.resetAllMocks();mocks.rpc.mockResolvedValue({data:"ok",error:null});});
it("requires team permissions and shows successful approval only after RPC",async()=>{
 expect(await decideDealer({},form())).toEqual({ok:true});
 expect(mocks.role).toHaveBeenCalledWith("team","admin");
 expect(mocks.rpc).toHaveBeenCalledWith("team_dealer_decide",{p_user:user,p_event:event,p_approve:true});
 expect(mocks.revalidate).toHaveBeenCalledTimes(3);
});
it("preserves explicit rejection and rejects missing decisions instead of silently rejecting",async()=>{
 expect(await decideDealer({},form("0"))).toEqual({ok:true});
 expect(mocks.rpc).toHaveBeenCalledWith("team_dealer_decide",{p_user:user,p_event:event,p_approve:false});
 mocks.rpc.mockClear();
 expect(await decideDealer({},form(""))).toEqual({error:"invalid"});
 expect(await decideDealer({},form("1","wrong"))).toEqual({error:"invalid"});
 expect(mocks.rpc).not.toHaveBeenCalled();
});
it("reports an unmatched account and does not invalidate pages",async()=>{
 mocks.rpc.mockResolvedValue({data:"invalid",error:null});
 expect(await decideDealer({},form())).toEqual({error:"invalid"});
 expect(mocks.revalidate).not.toHaveBeenCalled();
});
it("identifies denied permissions and network failures without false approval",async()=>{
 mocks.rpc.mockResolvedValueOnce({data:null,error:{code:"42501",message:"forbidden"}});
 expect(await decideDealer({},form())).toEqual({error:"forbidden"});
 mocks.rpc.mockRejectedValueOnce(Error("offline"));
 expect(await decideDealer({},form())).toEqual({error:"generic"});
 mocks.rpc.mockResolvedValueOnce({data:null,error:{code:"PGRST",message:"unavailable"}});
 expect(await decideDealer({},form())).toEqual({error:"generic"});
 expect(mocks.revalidate).not.toHaveBeenCalled();
});
it("does not bypass missing team authorization",async()=>{
 mocks.role.mockRejectedValueOnce(Error("forbidden"));
 await expect(decideDealer({},form())).rejects.toThrow("forbidden");
 expect(mocks.rpc).not.toHaveBeenCalled();
});
