import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator } from "next-intl";
import messages from "../../messages/de.json";
import DealerHubPage from "@/app/[locale]/haendler/page";
import DealerShopEditPage from "@/app/[locale]/haendler/profil/page";
import TeamDealerAccountsPage from "@/app/[locale]/team/haendler/page";

const state = vi.hoisted(() => ({ profile: vi.fn(), portal: vi.fn(), booking: vi.fn() }));
const t = (namespace: string) => createTranslator({ locale:"de", messages, namespace: namespace as keyof typeof messages });
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({headers:async()=>new Headers({host:"portal.example.org"})}));
vi.mock("next-intl/server", () => ({ setRequestLocale:vi.fn(), getTranslations:async (namespace:string)=>t(namespace) }));
vi.mock("next-intl", async (actual) => ({
  ...await actual<typeof import("next-intl")>(), useTranslations:(namespace:string)=>t(namespace),
}));
vi.mock("@/i18n/navigation", () => ({
  Link:"a", redirect:({href}:{href:string})=>{throw Error("redirect:"+href);},
}));
vi.mock("@/lib/auth", () => ({getMyProfile:state.profile,requireProfile:state.profile,requireRole:vi.fn()}));
vi.mock("@/lib/dealer-portal-server",()=>({myPortal:state.portal}));
vi.mock("@/lib/actions/dealer-accounts",()=>({decideDealer:vi.fn(),requestDealer:vi.fn(),createDealerInvite:vi.fn()}));
vi.mock("@/lib/dealer-demo",()=>({getMyDealerOverview:async()=>({events:[]})}));
vi.mock("@/lib/profiles",()=>({getMyDealerBilling:vi.fn(),getMyDealerPlace:vi.fn(),getDealerShop:vi.fn()}));
vi.mock("@/components/dealer-shop-form",()=>({DealerShopForm:()=>{throw Error("Doppelte Profileingabe");}}));
vi.mock("@/lib/events",()=>({getEvents:async()=>[{id:"messe",name:"Testmesse",starts_at:"2027-01-03T10:00:00Z"}],getEvent:async()=>null}));
vi.mock("@/lib/supabase/server",()=>({createClient:async()=>({rpc:async (name:string)=>({
  data:name==="team_dealer_accounts"?{bookings:[state.booking()],invites:[]}:[],error:null,
})})}));

const page={params:Promise.resolve({locale:"de"}),searchParams:Promise.resolve({})};
beforeEach(()=>{
  vi.stubEnv("TRACACON_DEALER_PORTAL","active");
  vi.stubEnv("TRACACON_AUTH_ORIGIN","https://app.example.org");
  state.profile.mockResolvedValue({nickname:"Gast"});
  state.portal.mockResolvedValue([]);
  state.booking.mockReturnValue({name:"Testshop",portal:"preview",user_id:"eins",nickname:"Gast"});
});
afterEach(()=>vi.unstubAllEnvs());

it("zeigt Gästen den neuen Einstieg und bietet nur bei Problemen eine manuelle Prüfung an",async()=>{
  state.profile.mockResolvedValueOnce(null);
  const guest=renderToStaticMarkup(await DealerHubPage(page));
  expect(guest).toContain("/de/haendler/start");
  expect(guest).not.toContain("/registrieren");
  const help=renderToStaticMarkup(await DealerHubPage(page));
  expect(help).toContain("Meine Buchung fehlt oder ist falsch");
  expect(help).toContain("Buchung prüfen lassen");
  expect(help).not.toContain("Händler werden beantragen");
});

it("zeigt verbundenen Händlern ihre Messe und leitet für Stammdaten zur Homepage",async()=>{
  state.portal.mockResolvedValue([{event_id:"messe",event:"Testmesse",shop:{name:"Testshop"}}]);
  await expect(DealerHubPage(page)).rejects.toThrow("redirect:/haendler/profil");
  const html=renderToStaticMarkup(await DealerShopEditPage(page));
  expect(html).toContain("Testshop");
  expect(html).toContain("/termine/messe#haendler");
  expect(html).toContain("https://www.tracacon.de/my");
  expect(html).not.toContain("<form");
});

it("trennt im Team die Vorschau vom aktiven Händlerzugang",async()=>{
  vi.stubEnv("TRACACON_DEALER_PORTAL","preview");
  const preview=renderToStaticMarkup(await TeamDealerAccountsPage(page));
  expect(preview).toContain("Eindeutiger Treffer in der Vorschau");
  expect(preview).not.toContain("name=\"approve\"");
  vi.stubEnv("TRACACON_DEALER_PORTAL","active");
  state.booking.mockReturnValue({name:"Testshop",portal:"linked",user_id:"eins",nickname:"Gast",status:"approved"});
  const live=renderToStaticMarkup(await TeamDealerAccountsPage(page));
  expect(live).toContain("Mit Odoo verbunden");
  expect(live).toContain("Die Nachricht führt zum Händlerbereich");
  expect(live).not.toContain("Link zum Antrag");
});
