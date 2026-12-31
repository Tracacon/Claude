import {expect,it} from "vitest";
import {DAS_K_EVENT,placesForEvent,isSelectableHallPlace,hallPlaceRule} from "@/lib/hall-guest";
it("offers only entrance and main exit as regular counting stations on all events",()=>{
 for(const event of [DAS_K_EVENT,"other"]){
   expect(placesForEvent(event)).toEqual(["entrance","exit"]);
   expect(isSelectableHallPlace(event,"entrance")).toBe(true);
   expect(isSelectableHallPlace(event,"exit")).toBe(true);
   for(const place of ["restaurant-side","restaurant","chillout","hall-a","hall-b"] as const){
     expect(isSelectableHallPlace(event,place)).toBe(false);
     expect(hallPlaceRule(place)).toBe("exceptionRule");
   }
 }
});
it("uses the entry and exit counting rules without changing historic place IDs",()=>{
 expect(hallPlaceRule("entrance")).toBe("entryRule");
 expect(hallPlaceRule("exit")).toBe("exitRule");
});