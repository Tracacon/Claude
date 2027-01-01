import {expect,it} from "vitest";
import { DAS_K_EVENT } from "@/lib/hall-guest";
import {activeKasseTier,cashierTier,cashTenderCents,kasseSuggestedPrices,parsePriceDraft,priceDraftKey} from "@/lib/kasse";

it("keeps typed whole notes and decimal commas independent from presets",()=>{
 for(const [raw,cents] of [["5",500],["10",1000],["20",2000],["50",5000],["12,50",1250],["12.50",1250],["0",0]] as const) {
   const tender={kind:"custom" as const,raw};
   expect(cashTenderCents(tender)).toBe(cents);
   expect(tender.raw).toBe(raw);
 }
 for(const raw of ["","12,","12.","-1","12a","1,234","5e2"])expect(cashTenderCents({kind:"custom",raw})).toBeNull();
 expect(cashTenderCents({kind:"preset",cents:500})).toBe(500);
 expect(cashTenderCents({kind:"exact",cents:1250})).toBe(1250);
});

it("validates entire admin price draft without converting empty text into zero",()=>{
 const tiers=kasseSuggestedPrices(DAS_K_EVENT);
 const key=priceDraftKey("late16","adult");
 for(const [raw,cents] of [["5",500],["10",1000],["20",2000],["50",5000],["12,50",1250],["12.50",1250]] as const) {
   expect(parsePriceDraft(tiers,{[key]:raw})?.find(x=>x.key==="late16")?.items[0].cents).toBe(cents);
 }
 for(const raw of ["","12,","1000.01","12a"])expect(parsePriceDraft(tiers,{[key]:raw})).toBeNull();
 expect(tiers.find(x=>x.key==="late16")?.items[0].cents).toBe(490);
});

it("follows 11/14/16 on an empty basket, respects manual override and pins a sale even if tariffs update",()=>{
 const tiers=kasseSuggestedPrices(DAS_K_EVENT);
 for(const [time,key] of [["10:59","early"],["11:00","regular"],["13:59","regular"],["14:00","late"],["15:59","late"],["16:00","late16"]] as const){
   expect(activeKasseTier(tiers,null,time)?.key).toBe(key);
   expect(cashierTier(tiers,key,time,null,null)?.key).toBe(key);
 }
 expect(cashierTier(tiers,"late16","16:00","late",null)?.key).toBe("late");
 expect(cashierTier(tiers,"late16","16:00",null,null)?.key).toBe("late16");
 const locked=structuredClone(tiers.find(x=>x.key==="late")!);
 expect(cashierTier(tiers,"late16","16:00",null,locked)?.items[0].cents).toBe(790);
 const changed=tiers.map(x=>x.key==="late"?{...x,items:x.items.map(i=>({...i,cents:1}))}:x);
 expect(cashierTier(changed,"late16","16:00","late16",locked)?.items[0].cents).toBe(790);
});
