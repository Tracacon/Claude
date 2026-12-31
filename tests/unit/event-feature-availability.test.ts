import { describe, expect, it } from "vitest";
import { dealerChallengeEnabled, showDigitalCheckinPromotion, NYCS_2027_EVENT_ID } from "../../src/lib/event-feature-availability";
import { floorCharacters } from "../../src/lib/dealer-challenge";

describe("January event features", () => {
  it("only hides the January challenge and digital check-in promotion", () => {
    for (const id of [NYCS_2027_EVENT_ID, NYCS_2027_EVENT_ID.toUpperCase()]) {
      expect(dealerChallengeEnabled(id)).toBe(false);
      expect(showDigitalCheckinPromotion(id)).toBe(false);
    }
    const other = "fce218ba-d6b2-43e8-88cd-15df9ace84c9";
    expect(dealerChallengeEnabled(other)).toBe(true);
    expect(showDigitalCheckinPromotion(other)).toBe(true);
  });
  it("does not erase floor-plan figures when collecting is disabled", () => {
    const board = { complete: true, dealers: [{ stand_nr: 1, name: "Barry", avatar: "avatar", done: true }] };
    const before = floorCharacters(board);
    expect(floorCharacters(board, false)).toEqual({ 1: { src: before[1].src, done: false } });
    expect(before[1].done).toBe(true);
  });
});
