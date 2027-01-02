import { afterEach,beforeEach,expect,it,vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator } from "next-intl";
import messages from "../../messages/de.json";
import DealerHubPage from "@/app/[locale]/haendler/page";

const state=vi.hoisted(()=>({profile:vi.fn(),events:vi.fn(),event:vi.fn(),mine:vi.fn(),requests:vi.fn()}));
const t=(namespace:string)=>createTranslator({locale:"de",messages,namespace:namespace as keyof typeof messages});
vi.mock("server-only",()=>({}));
vi.mock("next-intl/server",()=>({setRequestLocale:vi.fn(),getTranslations:async(namespace:string)=>t(namespace)}));
vi.mock("next-intl",async(actual)=>({...await actual<typeof import("next-intl")>(),useTranslations:(namespace:string)=>t(namespace)}));
vi.mock("@/i18n/navigation",()=>({Link:"a",redirect:({href}:{href:string})=>{throw Error("redirect:"+href);}}));
vi.mock("@/lib/auth",()=>({getMyProfile:state.profile}));
vi.mock("@/lib/dealer-portal-server",()=>({myPortal:async()=>[]}));
vi.mock("@/lib/dealer-portal",()=>({portalMode:()=>process.env.TRACACON_DEALER_PORTAL??"off",websiteAccount:"https://www.tracacon.de/my",websiteTables:"https://www.tracacon.de/aussteller"}));
vi.mock("@/lib/dealer-demo",()=>({getMyDealerOverview:state.mine}));
vi.mock("@/lib/actions/dealer-accounts",()=>({requestDealer:vi.fn()}));
vi.mock("@/lib/actions/dealer-selfclaim",()=>({claimNycsBooking:vi.fn()}));
vi.mock("@/lib/events",()=>({getEvents:state.events,getEvent:state.event}));
vi.mock("@/lib/supabase/server",()=>({createClient:async()=>({rpc:async()=>({data:state.requests(),error:null})})}));
const nycs="c770cd6b-d38a-4269-ab29-d157e2c71f03";
const other="10000000-0000-4000-8000-000000000001";
const current={id:nycs,name:"New Year Cardshow",starts_at:new Date(Date.now()-3600000).toISOString(),ends_at:new Date(Date.now()+3600000).toISOString(),city:"Kornwestheim"};
const next={...current,id:other,name:"Andere Messe"};
const page=(query:Record<string,string>={})=>({params:Promise.resolve({locale:"de"}),searchParams:Promise.resolve(query)});
const html=async(query:Record<string,string>={})=>renderToStaticMarkup(await DealerHubPage(page(query)));
beforeEach(()=>{
 vi.resetAllMocks();vi.stubEnv("TRACACON_DEALER_PORTAL","off");vi.stubEnv("TRACACON_NYCS_SELFCLAIM","true");
 state.profile.mockResolvedValue({role:"member",nickname:"Sammler"});state.events.mockResolvedValue([current,next]);state.event.mockResolvedValue({...current,is_past:false,published:true});state.mine.mockResolvedValue({events:[],demo:false});state.requests.mockReturnValue([]);
});
afterEach(()=>vi.unstubAllEnvs());
it("shows a verified-profile claim before the long event list while the fair is in progress",async()=>{
 const result=await html();expect(result).toContain('data-testid="nycs-self-claim"');expect(result.indexOf('data-testid="nycs-self-claim"')).toBeLessThan(result.indexOf('data-testid="dealer-events"'));expect(result).not.toContain('data-testid="dealer-account-entry"');
});
it("uses the direct event fallback on event-specific link and leaves pending request intact",async()=>{
 state.events.mockResolvedValue([next]);state.requests.mockReturnValue([{event_id:nycs,status:"pending",event:current.name,name:"Dealer"}]);
 const result=await html({messe:nycs});expect(state.event).toHaveBeenCalledWith(nycs);expect(result).toContain("Meine Tischbuchung zuordnen");expect(result).toContain("Antrag wird geprüft");
});
it("retains the direct NYCS registration destination for guests before and during the event",async()=>{
 state.profile.mockResolvedValueOnce(null);state.events.mockResolvedValue([next]);
 const result=await html({messe:nycs});expect(state.event).toHaveBeenCalledWith(nycs);
 expect(result).toContain(`/de/weiter/haendler-${nycs}?registrieren=1`);
 expect(result.match(/data-testid="dealer-account-entry"/g)).toHaveLength(1);
 expect(result).not.toContain('data-testid="nycs-self-claim"');
});
it("lets members approved for OTHER events claim NYCS without automatic redirect",async()=>{
 state.mine.mockResolvedValue({events:[{event_id:other,name:"Other dealer"}],demo:false});
 expect(await html()).toContain("Meine Tischbuchung zuordnen");
});
it("hides claim for already approved or rejected NYCS profiles",async()=>{
 state.mine.mockResolvedValue({events:[{event_id:nycs,name:"Dealer"}],demo:false});expect(await html({weitere:"1"})).not.toContain('data-testid="nycs-self-claim"');
 state.mine.mockResolvedValue({events:[],demo:false});state.requests.mockReturnValue([{event_id:nycs,status:"rejected",event:current.name,name:"Dealer"}]);expect(await html({messe:nycs})).not.toContain('data-testid="nycs-self-claim"');
});
it("never displays claim to guests, team profiles, wrong event or after event end",async()=>{
 state.profile.mockResolvedValueOnce(null);const guest=await html();expect(guest).not.toContain('data-testid="nycs-self-claim"');expect(guest.match(/data-testid="dealer-account-entry"/g)).toHaveLength(1);
 state.profile.mockResolvedValueOnce({role:"team",nickname:"Team"});expect(await html()).not.toContain('data-testid="nycs-self-claim"');
 expect(await html({messe:other})).not.toContain('data-testid="nycs-self-claim"');
 state.events.mockResolvedValue([next]);state.event.mockResolvedValue({...current,is_past:true,published:true,ends_at:new Date(Date.now()-1000).toISOString()});expect(await html({messe:nycs})).not.toContain('data-testid="nycs-self-claim"');
});
it("feature flag off leaves default experience and does not fetch another event",async()=>{
 vi.stubEnv("TRACACON_NYCS_SELFCLAIM","false");state.events.mockResolvedValue([next]);expect(await html({messe:nycs})).not.toContain('data-testid="nycs-self-claim"');expect(state.event).not.toHaveBeenCalled();
});
