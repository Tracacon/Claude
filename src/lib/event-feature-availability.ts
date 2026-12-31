/** Event-specific availability. No registration, station, or check-in data is deleted. */
export const NYCS_2027_EVENT_ID = "c770cd6b-d38a-4269-ab29-d157e2c71f03";

export function dealerChallengeEnabled(eventId: string): boolean {
  return eventId.toLowerCase() !== NYCS_2027_EVENT_ID;
}

/** The January raffle is analog; don't advertise digital check-in on the event detail. */
export function showDigitalCheckinPromotion(eventId: string): boolean {
  return eventId.toLowerCase() !== NYCS_2027_EVENT_ID;
}
