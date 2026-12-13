import { expect, it } from "vitest";
import { reviewStands } from "@/lib/event-review";
import { FLOOR_DEALERS } from "@/lib/event-floor-plan";

it("zeigt Standnummern, fehlende Konten und Challenge unabhängig voneinander",()=>{
  const plan=reviewStands([], [42]);
  expect(plan).toHaveLength(43);
  expect(plan[26]).toMatchObject({label:27,nr:42,participating:true,nickname:null});
  expect(plan[41]).toMatchObject({label:42,nr:20,participating:false});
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
