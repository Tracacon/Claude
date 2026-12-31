import { describe, expect, it } from "vitest";
import { buildWorldMaps, fromWorld, WORLD_MAPS, worldEnabled, type WorldEvent } from "@/lib/world-maps";
import { fixedParent, mainSection, TOP_LEVEL } from "@/lib/nav-history";

const now = Date.parse("2026-12-25T12:00:00Z");
function event(id: number, patch: Partial<WorldEvent> = {}): WorldEvent {
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
    odoo_id: id, name: "Test show", published: true,
    website_url: `https://www.tracacon.de/event/test-${id}/register`,
    starts_at: "2027-01-03T09:00:00Z", ends_at: "2027-01-03T17:00:00Z", timezone: "Europe/Berlin",
    ...patch,
  };
}

describe("TRACACON WORLD", () => {
  it("only starts the already released DAS K event and never assigns its renderer to a future venue", () => {
    const maps = buildWorldMaps([event(9), event(23), event(22), event(10), event(11), event(99)], now);
    expect(maps).toHaveLength(5);
    expect(maps[0].status).toBe("available");
    expect(maps[0].playHref).toBe(`/termine/${event(9).id}/rundgang?von=messewelt`);
    for (const map of maps.slice(1)) {
      expect(map.status).toBe("planned");
      expect(map.playHref).toBeNull();
      expect(map.config.renderer).toBeNull();
      expect(map.eventHref).toBe(`/termine/${map.event.id}`);
    }
    expect(new Set(WORLD_MAPS.map(map => map.venueId)).size).toBe(WORLD_MAPS.length);
  });
  it("rejects unpublished, wrong Odoo ID, spoofed domains, invalid event IDs, invalid dates and missing data", () => {
    for (const bad of [
      event(9, { published: false }),
      event(9, { website_url: "https://example.com/event/test-9" }),
      event(9, { website_url: "https://www.tracacon.de/event/test-23" }),
      event(9, { website_url: null }),
      event(9, { id: "../admin" }),
      event(9, { ends_at: "bad" }),
      event(9, { starts_at: "2028-01-01" }),
    ]) expect(buildWorldMaps([bad], now)).toEqual([]);
    expect(buildWorldMaps([], now)).toEqual([]);
  });
  it("uses actual event times for chronological sections and archives only previously released maps", () => {
    const past = event(9, { starts_at: "2026-12-01", ends_at: "2026-12-02" });
    const plannedPast = event(11, { starts_at: "2026-12-01", ends_at: "2026-12-02" });
    const future = buildWorldMaps([past, event(23), event(22, { starts_at: "2027-01-02" }), plannedPast], now);
    expect(future.map(x => x.config.odooId)).toEqual([22, 23, 9]);
    expect(future.at(-1)?.status).toBe("archive");
    expect(future.at(-1)?.playHref).toBeNull();
    expect(buildWorldMaps([event(9, { ends_at: "2027-01-03T17:00:00Z" })], Date.parse("2027-01-03T12:00:00Z"))[0].status).toBe("available");
  });
  it("respects the existing tour flag and the return source without changing the five main tabs", () => {
    expect(worldEnabled("1")).toBe(true);
    for (const value of ["0", "true", "", undefined]) expect(worldEnabled(value)).toBe(false);
    expect(fromWorld("messewelt", undefined)).toBe(true);
    expect(fromWorld("messewelt", "1")).toBe(false);
    expect(fromWorld(["messewelt", "other"], undefined)).toBe(false);
    expect(mainSection("/messewelt")).toBe("home");
    expect(TOP_LEVEL.has("/messewelt")).toBe(false);
    expect(fixedParent("/messewelt")).toBe("/");
    expect(fixedParent("/termine/9/rundgang?von=messewelt")).toBe("/messewelt");
    expect(fixedParent("/termine/9/rundgang?stand=1&von=messewelt")).toBe("/termine/9#hallenplan");
    expect(fixedParent("/termine/9/rundgang?von=messewelt&von=messewelt")).toBe("/termine/9#hallenplan");
    expect(fixedParent("/termine/9/rundgang")).toBe("/termine/9#hallenplan");
  });
});
