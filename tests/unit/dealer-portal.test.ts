import { afterEach, describe, expect, it, vi } from "vitest";
import { portalBookings, portalLogo, portalMode, portalProvider, type PortalOwner, type ReleasedTable } from "@/lib/dealer-portal";
import { dealerLogoUrl } from "@/lib/dealer-challenge";
import { fetchOdooEvents } from "@/lib/odoo";
import { syncEvents } from "@/lib/events";
import { tourStands } from "@/lib/tour-stands";
const rpc = vi.hoisted(()=>vi.fn());
vi.mock("server-only",()=>({}));
vi.mock("@/lib/service",()=>({serviceKey:()=>true,serviceClient:()=>({rpc})}));
vi.mock("@/lib/env",()=>({isSupabaseConfigured:()=>true}));
vi.mock("@/lib/supabase/server",()=>({createClient:vi.fn()}));

const email="test@example.org";
const owner:PortalOwner={id:511,partner:260,email,login:email,active:true,share:true};
const table:ReleasedTable={id:30,event_id:9,partner_id:260,orderPartner:260,email,company_name:"Test"};
const profile={id:77,x_name:"Shop",x_email:email,x_zustimmung:true,x_graded:true,x_pokemon:true};
const host="https://www.tracacon.de";
const logos=new Map([[77,12]]);
const read=(rows:ReleasedTable[]=[table],users:PortalOwner[]|null=[owner],consent=true)=>
  portalBookings(rows,users,[{...profile,x_zustimmung:consent}],[],logos,host,false);
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});

describe("Odoo Händlerportal",()=>{
  it("verknüpft mehrere Tische genau einmal und übernimmt nur freigegebene Angebotsdaten",()=>{
    const result=read([table,{...table,id:31}]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({portal_uid:511,partner_id:260,portal_reason:"ready",
      portal_shop:{name:"Shop",logo_url:host+"/web/image/12/160x160",products:["graded"],tcgs:["pokemon"]}});
    expect(read([table],[owner],false)[0]).toMatchObject({portal_uid:511,portal_shop:null});
    expect(portalBookings([table],[owner],[profile],[],logos,host,true)[0].portal_shop).toBeNull();
    expect(portalBookings([table],[owner],[profile,{...profile,id:99}],[],logos,host,false)[0].portal_uid).toBeNull();
  });
  it("verlangt denselben Kontakt bei Auftrag, Anmeldung und aktivem Portalzugang",()=>{
    for(const users of [null,[],[owner,{...owner,id:800}],[{...owner,active:false}],[{...owner,share:false}],
      [{...owner,email:"neu@example.org"}],[{...owner,login:"anders"}],[{...owner,partner:1}]]){
      expect(read([table],users)[0].portal_uid).toBeNull();
    }
    expect(read([{...table,orderPartner:200}])[0].portal_reason).toBe("contact");
    expect(read([table,{...table,partner_id:5,orderPartner:5}])[0].portal_uid).toBeNull();
    expect(read([table,{...table,email:"zweite@example.org"}])[0].portal_uid).toBeNull();
  });
  it("lässt nur feste Konfiguration und freigegebene Logoquellen zu",()=>{
    expect(portalMode("true")).toBe("off");
    expect(portalMode("preview")).toBe("preview");
    expect(portalProvider("custom:tracacon")).toBe("custom:tracacon");
    expect(portalProvider("https://falsch.example")).toBeNull();
    expect(portalLogo("https://anders.example/web/image/12/160x160")).toBeNull();
    const logo=host+"/web/image/12/160x160";
    expect(dealerLogoUrl(logo)).toBe(logo);
    const stands=tourStands([],null,[{nickname:"test",shop_name:"Test",odoo_partner_id:260,stand_nr:null,logo,listings:0}]);
    expect(stands.find(s=>s.nr===9)?.logos).not.toContain("/api/rundgang/standbild?b=o0.12");
    expect(stands.find(s=>s.nr===3)?.logos).toContain("/api/rundgang/standbild?b=o0.12");
  });
  function odoo(unavailable?:string, released = true) {
    vi.stubEnv("TRACACON_DEALER_PORTAL","preview");
    vi.stubEnv("ODOO_URL",host);
    vi.stubEnv("ODOO_API_KEY","test-only");
    const models:string[]=[];
    const api=vi.fn(async (url:string)=>{
      const [model,method]=url.split("/").slice(-2);
      models.push(model);
      if (unavailable === model) return new Response(null,{status:403});
      const answers:Record<string,unknown>={
        "event.event":[{id:9,name:"Kornwestheim",date_begin:"2099-01-03 09:00:00",date_end:"2099-01-03 17:00:00",is_published:true,website_url:"/event/kornwestheim-9",description:"<p>Cardshow 10–18 Uhr</p>"}],
        "event.event.ticket":[{id:15,event_id:9,product_id:65},{id:16,event_id:9,product_id:66}],
        "event.registration":[
          {...table,event_ticket_id:15,sale_status:"sold",sale_order_id:40},
          {...table,id:31,email:"ohnehaken@example.org",event_ticket_id:15,sale_status:"sold",sale_order_id:41},
          {...table,id:32,email:"gast@example.org",event_ticket_id:16,sale_status:"sold",sale_order_id:40},
          {...table,id:33,email:"offen@example.org",event_ticket_id:15,sale_status:"draft",sale_order_id:40}],
        "sale.order":[{id:40,state:"sale",partner_id:260,x_haendler_freigegeben:released},{id:41,partner_id:60,state:"sale",x_haendler_freigegeben:false}],
        "res.users":[{...owner,partner_id:260}],
        "x_haendlerprofil":[profile],"ir.attachment":[{id:12,res_id:77}],
      };
      return Response.json(method==="fields_get"?{date_begin:{type:"datetime"},description:{type:"html"}}:answers[model]??[]);
    });
    vi.stubGlobal("fetch",api);
    return models;
  }
  it("nimmt nur den manuell freigegebenen Tisch. Kein Rechnungszugriff und keine Kontaktdaten im öffentlichen Termin",async()=>{
    const models=odoo();
    const contacts=vi.fn();
    const events=await fetchOdooEvents(new Date("2026-01-01"),contacts);
    expect(contacts).toHaveBeenCalledWith([{odoo_id:9,bookings:[expect.objectContaining({email,portal_uid:511})]}]);
    expect(models).not.toContain("account.move");
    expect(JSON.stringify(events)).not.toMatch(/@example|portal_uid|partner_id|portal_reason/);
    // Nur der Odoo-genehmigte Shop, zusätzlich die zwei vom Veranstalter
    // bestätigten neutralen Standlabels für genau diesen Termin (keine Kontofreigabe).
    expect(events[0].details?.dealers?.map(d => d.name)).toEqual(["Shop", "Danijel Be.", "Maximilian Sc."]);
  });

  it("liefert Planname und Logo nach dem Haken auch ohne ein App-Konto",async()=>{
    odoo("res.users");
    const [approved] = await fetchOdooEvents(new Date("2026-01-01"));
    const brands = approved.details?.floor_brands;
    expect(brands?.[3]).toMatchObject({name:profile.x_name, logo:host+"/web/image/12/160x160"});
    expect(tourStands([],null,[],brands).find(s=>s.nr===3)).toMatchObject({
      name:profile.x_name, logos:expect.arrayContaining(["/api/rundgang/standbild?b=o0.12"]), shop:null,
    });
    expect(JSON.stringify(brands)).not.toMatch(/@example|portal_uid|partner_id/);
    odoo("res.users",false);
    const [notApproved] = await fetchOdooEvents(new Date("2026-01-01"));
    expect(notApproved.details?.floor_brands).toEqual({
      36: { name: "Danijel Be.", logo: null },
      47: { name: "Maximilian Sc.", logo: null },
    });
  });

  it("unterscheidet fehlende Odoo-Leserechte von einer leeren Händlerliste",async()=>{
    const warn=vi.spyOn(console,"warn").mockImplementation(()=>{});
    try {
      rpc.mockReset().mockResolvedValue({data:1,error:null});
      odoo("sale.order");
      expect(await syncEvents()).toEqual({ok:false,error:"dealer_portal"});
      expect(rpc.mock.calls.map(c=>c[0])).toEqual(["sync_events"]);
      const partial = rpc.mock.calls[0][1].p.events[0].details;
      expect(JSON.stringify(partial.description)).toContain("10–18 Uhr");
      expect(partial).not.toHaveProperty("dealers");
      expect(partial).not.toHaveProperty("tables");
      expect(partial).not.toHaveProperty("floor_brands");
      expect(partial).not.toHaveProperty("cover_url");
      rpc.mockClear();
      odoo("res.users");
      expect(await syncEvents()).toEqual({ok:false,error:"dealer_portal"});
      expect(rpc.mock.calls.map(c=>c[0])).toEqual(["sync_events","sync_dealer_portal"]);
      expect(rpc.mock.calls[1][1].p[0].bookings[0]).toMatchObject({portal_reason:"unavailable",portal_uid:null});
      rpc.mockClear();
      odoo();
      expect(await syncEvents()).toEqual({ok:true,count:1});
      expect(rpc.mock.calls[1][1]).toMatchObject({p_live:false});
      vi.stubEnv("TRACACON_DEALER_PORTAL","active");
      expect(await syncEvents()).toEqual({ok:true,count:1});
      expect(rpc.mock.calls[3][1]).toMatchObject({p_live:true});
    } finally { warn.mockRestore(); }
  });
});
