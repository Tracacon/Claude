import { describe, expect, it } from "vitest";
import { mapDbError, mapListingInsertError } from "@/lib/db-errors";
import { groupMine, parseMineView } from "@/lib/my-listings";
import de from "../../messages/de.json";
import en from "../../messages/en.json";

describe("Limit beim Einstellen", () => {
  const limit = { code: "54000", message: "rate_limited" };

  it("nennt das echte Limit statt „Bitte warte kurz“", () => {
    expect(mapListingInsertError(limit, "market")).toBe("listing_limit_market");
    expect(mapListingInsertError(limit, "collection")).toBe("listing_limit_collection");
    for (const m of [de, en]) {
      expect(m.Errors.listing_limit_market).toMatch(/30.*24/);
      expect(m.Errors.listing_limit_collection).toMatch(/500|24/);
    }
  });

  it("lässt alle anderen Fehler und Limits unverändert", () => {
    expect(mapDbError(limit)).toBe("rate_limited");
    expect(mapListingInsertError({ code: "54000", message: "too_many_photos" }, "market")).toBe("too_many_photos");
  });
});

describe("Meine Inserate", () => {
  it("trennt Inserate, Erledigtes und Sammlung, ohne eine Karte zu verlieren", () => {
    const items = (["active", "reserved", "removed", "done", "collection"] as const).map((status) => ({ status }));
    const g = groupMine(items);
    expect(g.inserate.map((x) => x.status)).toEqual(["active", "reserved", "removed"]);
    expect(g.erledigt).toHaveLength(1);
    expect(g.sammlung).toHaveLength(1);
  });

  it("öffnet ohne oder mit unbekannter Angabe die Inserate", () => {
    expect(parseMineView(undefined)).toBe("inserate");
    expect(parseMineView("quatsch")).toBe("inserate");
    expect(parseMineView("sammlung")).toBe("sammlung");
  });
});
