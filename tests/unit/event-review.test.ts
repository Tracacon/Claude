import { expect, it } from "vitest";
import { reviewEventLinks, reviewStands } from "@/lib/event-review";
import { FLOOR_DEALERS } from "@/lib/event-floor-plan";

it("zeigt Standnummern, fehlende Konten und Challenge unabhängig voneinander",()=>{
  const plan=reviewStands([], [42]);
  expect(plan).toHaveLength(45);
  expect(plan[27]).toMatchObject({label:28,nr:42,participating:true,nickname:null});
  expect(plan[43]).toMatchObject({label:44,nr:20,participating:false});
});
it("übernimmt ausschließlich eindeutige Treffer und beachtet die Freigabe am Stand",()=>{
  const id=FLOOR_DEALERS.find(s=>s.nr===9)!.odoo!;
  expect(id).toBeTypeOf("number");
  const a={stand_nr:null, odoo_partner_id:id, nickname:"eins"};
  const b={...a,nickname:"zwei"};
  expect(reviewStands([a],[])[8]).toMatchObject({nickname:"eins",ambiguous:false});
  expect(reviewStands([a,b],[])[8]).toMatchObject({nickname:null,ambiguous:true});
  expect(reviewStands([a,{...b,stand_nr:9}],[])[8]).toMatchObject({nickname:"zwei",ambiguous:false});
});

const homepage = {
  website_url: "https://www.tracacon.de/event/new-year-cardshow-stuttgart-03-01-2027-9/register",
  starts_at: "2027-01-02T23:15:00Z",
  ticket_url: "https://www.eventim-light.com/de/a/test",
};

it("vergleicht den deutschen Messetag und trennt Besucherseite und Tischbuchung", () => {
  const links = reviewEventLinks({...homepage, website_url: homepage.website_url + "/?tisch=1#test"});
  expect(links).toMatchObject({
    page: homepage.website_url, tables: homepage.website_url + "?tisch=1", ticket: homepage.ticket_url,
    reference: {city:"Kornwestheim", date:"2027-01-03"}, mismatch:false,
  });
});

it("ordnet weitere Termine nur über die bekannte Odoo-ID zu und meldet verschobene Tage", () => {
  const check = (id: number, date: string) => reviewEventLinks({
    ...homepage, website_url: "https://tracacon.de/de/event/messe-" + id, starts_at: date,
  });
  expect(check(10,"2027-04-03T08:00:00Z")).toMatchObject({reference:{city:"Reutlingen"},mismatch:false});
  expect(check(11,"2027-05-09T09:00:00Z")).toMatchObject({reference:{city:"Nürtingen"},mismatch:false});
  expect(check(11,"2027-05-08T09:00:00Z").mismatch).toBe(true);
  expect(check(12,"2027-01-03T10:00:00Z").reference).toBeUndefined();
});

it("bietet bei unklarem Ziel keine fremden Links zur Teamprobe an", () => {
  const links = reviewEventLinks({...homepage, website_url:"https://anders.example/event/fest-9",
    ticket_url:"https://tickets.example/?name=eventim.de"});
  expect(links).toMatchObject({page:null,tables:null,ticket:null,mismatch:false});
  expect(reviewEventLinks({...homepage, ticket_url:null}).ticket).toBeNull();
});
