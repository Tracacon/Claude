export const HALL_GUEST_COOKIE = "tc_hall_guest";
export const DAS_K_EVENT = "c770cd6b-d38a-4269-ab29-d157e2c71f03";
export const hallPlaces = ["entrance","exit","hall-a","hall-b","restaurant-side","restaurant","chillout"] as const;
export type HallPlace = typeof hallPlaces[number];
export type HallGuestState = { id: string; rehearsal: boolean; place: HallPlace | null; count: number; expires: string };
export type HallGuestEntry = { id: string; place: HallPlace | null; redeemed: boolean; until: string; expires: string; active: boolean; canRevoke: boolean };
export type HallGuestFailure = { error: string };
export function placesForEvent(event: string) { return event === DAS_K_EVENT ? hallPlaces : hallPlaces.slice(0,2); }
