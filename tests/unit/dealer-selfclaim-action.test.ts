import { beforeEach,expect,it,vi,afterEach } from "vitest";
import {claimNycsBooking} from "@/lib/actions/dealer-selfclaim";
const mocked=vi.hoisted(()=>({profile:vi.fn(),mode:vi.fn(),rpc:vi.fn(),revalidate:vi.fn()}));
vi.mock("@/lib/auth",()=>({requireProfile:mocked.profile}));
vi.mock("@/lib/dealer-portal",()=>({portalMode:mocked.mode}));
vi.mock("@/lib/supabase/server",()=>({createClient:async()=>({rpc:mocked.rpc})}));
vi.mock("next/cache",()=>({revalidatePath:mocked.revalidate}));
beforeEach(()=>{vi.resetAllMocks();mocked.profile.mockResolvedValue({role:"member"});mocked.mode.mockReturnValue("off");mocked.rpc.mockResolvedValue({data:"ok",error:null});vi.stubEnv("TRACACON_NYCS_SELFCLAIM","true");});
afterEach(()=>vi.unstubAllEnvs());
it("uses database-owned identity and no form data",async()=>{
 const fd=new FormData();fd.set("email","victim@example.org");fd.set("user","victim");
 expect(await claimNycsBooking({},fd)).toEqual({status:"ok"});
 expect(mocked.rpc).toHaveBeenCalledWith("claim_nycs_dealer_booking");
 expect(mocked.revalidate).toHaveBeenCalledTimes(4);
});
it("fails closed if flag is off, portal mode is not off, or profile is team",async()=>{
 vi.stubEnv("TRACACON_NYCS_SELFCLAIM","false");expect(await claimNycsBooking({},new FormData())).toEqual({status:"not_eligible"});
 vi.stubEnv("TRACACON_NYCS_SELFCLAIM","true");mocked.mode.mockReturnValue("preview");expect(await claimNycsBooking({},new FormData())).toEqual({status:"not_eligible"});
 mocked.mode.mockReturnValue("off");mocked.profile.mockResolvedValue({role:"team"});expect(await claimNycsBooking({},new FormData())).toEqual({status:"not_eligible"});
 expect(mocked.rpc).not.toHaveBeenCalled();
});
it("does not falsely report success for DB rejection or missing migration",async()=>{
 mocked.rpc.mockResolvedValueOnce({data:"not_eligible",error:null});expect(await claimNycsBooking({},new FormData())).toEqual({status:"not_eligible"});
 mocked.rpc.mockResolvedValueOnce({data:null,error:{message:"function not found"}});expect(await claimNycsBooking({},new FormData())).toEqual({status:"error"});
 expect(mocked.revalidate).not.toHaveBeenCalled();
});
