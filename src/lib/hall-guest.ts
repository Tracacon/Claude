export const HALL_GUEST_COOKIE = "tc_hall_guest";
export const DAS_K_EVENT = "c770cd6b-d38a-4269-ab29-d157e2c71f03";
export const hallPlaces = ["entrance","exit","hall-a","hall-b","restaurant-side","restaurant","chillout"] as const;
export type HallPlace = typeof hallPlaces[number];
export type HallGuestState = { id: string; rehearsal: boolean; place: HallPlace | null; count: number; expires: string };
export type HallGuestEntry = { id: string; place: HallPlace | null; redeemed: boolean; until: string; expires: string; active: boolean; canRevoke: boolean };
export type HallGuestFailure = { error: string };
// Preserve persisted identifiers. The labelled restaurant side exit is "restaurant-side";
// "restaurant" is the separate restaurant security post, not a regular counting point.
// Only the four confirmed operational counting points are offered by default.
const dasKRegularPlaces = ["entrance","exit","restaurant-side","chillout"] as const;
const dasKEmergencyPlaces = ["hall-a","hall-b"] as const;
export function placesForEvent(event: string): readonly HallPlace[] { return event === DAS_K_EVENT ? dasKRegularPlaces : hallPlaces.slice(0,2); }
export function emergencyPlacesForEvent(event: string): readonly HallPlace[] { return event === DAS_K_EVENT ? dasKEmergencyPlaces : []; }
export function isSelectableHallPlace(event:string,place:HallPlace):boolean { return placesForEvent(event).includes(place) || emergencyPlacesForEvent(event).includes(place); }
export function hallPlaceRule(place:HallPlace):"entryRule"|"exitRule"|"sideExitRule"|"exceptionRule" {
  return place==="entrance" ? "entryRule" : place==="exit" ? "exitRule" : place==="restaurant-side" || place==="chillout" ? "sideExitRule" : "exceptionRule";
}
