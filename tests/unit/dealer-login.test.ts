import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { dealerLogin } from "@/lib/actions/dealer-login";
import { GET as start } from "@/app/[locale]/haendler/start/route";
import { GET as callback } from "@/app/[locale]/haendler/antwort/route";
import { portalOnboarding } from "@/lib/dealer-portal-server";
const mocks=vi.hoisted(()=>({
  profile:vi.fn(), user:vi.fn(), send:vi.fn(), verify:vi.fn(), access:vi.fn(), login:vi.fn(),
  current:vi.fn(), exchange:vi.fn(), destination:vi.fn(),
}));
vi.mock("server-only",()=>({}));
vi.mock("next-intl",()=>({hasLocale:(_:string[],locale:string)=>["en","de"].includes(locale)}));
vi.mock("next-intl/server",()=>({getLocale:async()=>"de"}));
vi.mock("@/i18n/routing",()=>({routing:{locales:["en","de"]}}));
vi.mock("@/i18n/navigation",()=>({getPathname:({href}:{href:string})=>"/de"+href,redirect:({href}:{href:string})=>{throw Error("redirect:"+href);}}));
vi.mock("@/lib/auth",()=>({getMyProfile:mocks.profile,getSessionUser:mocks.user}));
vi.mock("@/lib/service",()=>({hasServiceKey:()=>true,serviceClient:()=>({rpc:mocks.access})}));
vi.mock("@/lib/post-login",()=>({postLoginDestination:mocks.destination}));
vi.mock("@/lib/supabase/server",()=>({createClient:async()=>({auth:{
  signInWithOtp:mocks.send,verifyOtp:mocks.verify,signInWithOAuth:mocks.login,getUser:mocks.current,exchangeCodeForSession:mocks.exchange,
}})}));
const email="test@example.org";
const ctx={params:Promise.resolve({locale:"de"})};
const submit=(intent:string)=>{
  const fd=new FormData();fd.set("email",email);fd.set("intent",intent);fd.set("token","123456");
  return dealerLogin({step:"email"},fd);
};
beforeEach(()=>{
  vi.resetAllMocks();vi.stubEnv("TRACACON_DEALER_PORTAL","active");
  vi.stubEnv("TRACACON_AUTH_ORIGIN","https://app.example.org");
  vi.stubEnv("TRACACON_DEALER_PROVIDER","custom:tracacon");
  mocks.access.mockResolvedValue({data:true,error:null});
  mocks.current.mockResolvedValue({data:{user:null}});
  mocks.destination.mockResolvedValue({href:"/profil",locale:"de"});
});
afterEach(()=>vi.unstubAllEnvs());

it("arbeitet bei bestehender Anmeldung ohne neue Anmeldeaufforderung",async()=>{
  mocks.profile.mockResolvedValue({nickname:"sammler"});
  const res=await start(new Request("https://app.example.org/de/haendler/start"),ctx);
  expect(res.headers.get("location")).toBe("/de/haendler");
  expect(mocks.login).not.toHaveBeenCalled();
});
it("bindet die gemeinsame Anmeldung an den konfigurierten Rückweg und verarbeitet den Einmalcode",async()=>{
  mocks.login.mockResolvedValue({data:{url:"https://identity.example.org/"},error:null});
  await start(new Request("https://test.example.org/start?next=https://anders.example"),ctx);
  expect(mocks.login).toHaveBeenCalledWith({provider:"custom:tracacon",options:{redirectTo:"https://app.example.org/de/haendler/antwort",skipBrowserRedirect:true}});
  mocks.exchange.mockResolvedValue({data:{user:{id:"dealer"}},error:null});
  const result=await callback(new Request("https://app.example.org/de/haendler/antwort?code=example"),ctx);
  expect(result.headers.get("location")).toBe("/de/haendler");
  expect(result.headers.get("cache-control")).toBe("no-store");
});
it("startet bei Vorschau, Vorschauabruf oder fehlender Einrichtung keine externe Anmeldung",async()=>{
  const req=new Request("https://app.example.org/de/haendler/start");
  expect((await start(new Request(req,{headers:{"sec-purpose":"prefetch"}}),ctx)).status).toBe(204);
  vi.stubEnv("TRACACON_DEALER_PROVIDER","");
  expect((await start(req,ctx)).headers.get("location")).toBe("/de/haendler/zugang");
  vi.stubEnv("TRACACON_DEALER_PORTAL","preview");
  await start(req,ctx);
  await submit("send");
  expect(mocks.send).not.toHaveBeenCalled();
  expect(mocks.login).not.toHaveBeenCalled();
});
it("prüft die Freigabe vor Versand und Bestätigung ohne Kontenauskunft",async()=>{
  mocks.access.mockResolvedValueOnce({data:false,error:null});
  const none=await submit("send");
  expect(mocks.send).not.toHaveBeenCalled();
  expect(await submit("send")).toEqual(none);
  expect(mocks.send).toHaveBeenCalledTimes(1);
  mocks.access.mockResolvedValueOnce({data:false,error:null});
  expect(await submit("verify")).toMatchObject({problem:"codeError"});
  expect(mocks.verify).not.toHaveBeenCalled();
  mocks.verify.mockResolvedValue({data:{user:{id:"dealer"}},error:null});
  await expect(submit("verify")).rejects.toThrow("redirect:/haendler");
  expect(mocks.verify).toHaveBeenCalledWith({email,type:"email",token:"123456"});
});
it("verzichtet bei bestätigtem Portalzugang auf ein weiteres Passwort",async()=>{
  const member={email,app_metadata:{provider:"email"}};
  expect(await portalOnboarding(member)).toBe(false);
  expect(await portalOnboarding({...member,email_confirmed_at:"2026-12-01"})).toBe(true);
  mocks.access.mockResolvedValue({data:false,error:null});
  expect(await portalOnboarding({...member,email_confirmed_at:"2026-12-01"})).toBe(false);
});
