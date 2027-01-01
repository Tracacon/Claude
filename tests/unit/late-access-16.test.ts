import { expect, it } from "vitest";
import { DAS_K_EVENT } from "@/lib/hall-guest";
import { HOMEPAGE_PRICES, kasseSuggestedPrices } from "@/lib/kasse";
import { parkScene, parkSeconds, parkTimesValid, parkConfirmed, parkSounds } from "@/lib/park-monitor";

it("NYCS gets a distinct second late admission; other events and existing tariffs remain intact", () => {
  const tiers = kasseSuggestedPrices(DAS_K_EVENT);
  expect(tiers.map(t => [t.key, t.from])).toEqual([["early", "10:00"], ["regular", "11:00"], ["late", "14:00"], ["late16", "16:00"]]);
  expect(tiers[2].items.map(t => t.cents)).toEqual([790, 490, 100]);
  expect(tiers[3].items.map(t => t.cents)).toEqual([490, 490, 100]);
  expect(kasseSuggestedPrices("other")).toEqual(HOMEPAGE_PRICES);
  expect(kasseSuggestedPrices(DAS_K_EVENT, tiers)).toEqual(tiers);
  tiers[0].items[0].cents = 1;
  expect(HOMEPAGE_PRICES[0].items[0].cents).toBe(2490);
});

it("counts down separately to 16:00 and respects stop, offline, closing and unchanged ordinary events", () => {
  const times = { early: "10:00", regular: "11:00", late: "14:00", late16: "16:00", ends: "18:00" };
  const free = { hold: false, closed: false };
  const at = (hours: string, delta = 0, gate = free) => parkScene(times, parkSeconds(hours) + delta, gate);
  expect(parkTimesValid(times)).toBe(true);
  expect(parkTimesValid({ ...times, late16: "14:00" })).toBe(false);
  expect(parkTimesValid({ ...times, ends: "16:00" })).toBe(false);
  expect(at("14:00")).toMatchObject({ kind: "open", phase: "late", next: {key:"late16"}, left:7200 });
  const countdown = at("16:00", -10);
  expect(countdown).toMatchObject({kind:"countdown", phase:"late", next:{key:"late16"}, left:10});
  expect(at("16:00")).toMatchObject({kind:"open", phase:"late16", next:null});
  expect(parkSounds(countdown, at("16:00"))).toEqual(["fanfare", "late16"]);
  expect(at("16:00", 0, {...free, hold:true}).kind).toBe("pause");
  expect(parkConfirmed(at("16:00"), true, false).kind).toBe("check");
  expect(at("18:00").kind).toBe("over");
  expect(parkScene({...times, late16:null}, parkSeconds("16:00"),free)).toMatchObject({kind:"open",phase:"late",next:null});
});
