import { describe, expect, it } from "vitest";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";

const official = "https://www.tracacon.de/event/new-year-cardshow-stuttgart-03-01-2027-9/register";

describe("Hallenplan für einen öffentlichen Termin", () => {
  it.each([
    official,
    "https://www.tracacon.de/event/new-year-cardshow-stuttgart-03-01-2027-9",
    "https://tracacon.odoo.com/de_DE/event/9/register/?ref=termine",
  ])("ordnet den Plan dem konkreten Odoo-Termin zu: %s", (website_url) => {
    expect(hasDasKHallPlan({ website_url, published: true })).toBe(true);
  });

  it.each([
    "https://www.tracacon.de/event/andere-cardshow-19/register",
    "https://www.tracacon.de/event/andere-cardshow-10/register",
    official + "/anderer-bereich",
    official.replace("www.tracacon.de", "not-tracacon.example"),
    official.replace("www.tracacon.de", "www.tracacon.de@other.example"),
    official.replace("https:", "http:"),
    null,
  ])("zeigt keinen Plan für ein anderes oder fehlendes Ziel: %s", (website_url) => {
    expect(hasDasKHallPlan({ website_url, published: true })).toBe(false);
  });

  it("zeigt keinen Plan für einen unveröffentlichten Termin", () => {
    expect(hasDasKHallPlan({ website_url: official, published: false })).toBe(false);
  });
});
