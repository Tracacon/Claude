import {expect,it} from "vitest";
import {DAS_K_EVENT,placesForEvent,emergencyPlacesForEvent,isSelectableHallPlace,hallPlaceRule} from "@/lib/hall-guest";
it("shows only the four confirmed regular DAS K counting stations in order",()=>{
 expect(placesForEvent(DAS_K_EVENT)).toEqual(["entrance","exit","restaurant-side","chillout"]);
 expect(emergencyPlacesForEvent(DAS_K_EVENT)).toEqual(["hall-a","hall-b"]);
 expect(isSelectableHallPlace(DAS_K_EVENT,"restaurant")).toBe(false);
 expect(hallPlaceRule("entrance")).toBe("entryRule");
 expect(hallPlaceRule("exit")).toBe("exitRule");
 expect(hallPlaceRule("restaurant-side")).toBe("sideExitRule");
 expect(hallPlaceRule("chillout")).toBe("sideExitRule");
 expect(hallPlaceRule("hall-a")).toBe("exceptionRule");
});
it("keeps all other events at entrance/exit without extra positions",()=>{
 expect(placesForEvent("other")).toEqual(["entrance","exit"]);
 expect(emergencyPlacesForEvent("other")).toEqual([]);
 expect(isSelectableHallPlace("other","restaurant-side")).toBe(false);
 expect(isSelectableHallPlace("other","chillout")).toBe(false);
 expect(isSelectableHallPlace("other","entrance")).toBe(true);
});