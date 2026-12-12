import { describe, expect, it } from "vitest";
import { eventJsonLd, eventSearchEnabled, publicEventUrl, safeJsonLd } from "../../src/lib/event-search";

const event = {
  id: "c770cd6b-d38a-4269-ab29-d157e2c71f03",
  published: true,
  name: "New Year Cardshow Stuttgart",
  starts_at: "2027-01-03T10:00:00+01:00",
  venue: "DAS K",
  address: "Stuttgarter Straße 65, 70806 Kornwestheim",
};

describe("Öffentliche Eventseiten", () => {
  it("bleibt ohne Freigabe und auf Vorschau-Hosts aus", () => {
    expect(eventSearchEnabled("app.tracacon.de", undefined)).toBe(false);
    expect(eventSearchEnabled("www.tracacon.de", "1")).toBe(false);
    expect(eventSearchEnabled("app.tracacon.de.example.test", "1")).toBe(false);
    expect(eventSearchEnabled("tracacon-app.sm-f98.workers.dev", "1")).toBe(false);
    expect(eventSearchEnabled("app.tracacon.de", "1")).toBe(true);
  });

  it("öffnet nur veröffentlichte deutsche Eventseiten mit gültigem Termin", () => {
    expect(publicEventUrl(event, "de", true)).toBe(`https://app.tracacon.de/de/termine/${event.id}`);
    expect(publicEventUrl(event, "en", true)).toBeNull();
    expect(publicEventUrl({ ...event, published: false }, "de", true)).toBeNull();
    expect(publicEventUrl({ ...event, starts_at: "ungeplant" }, "de", true)).toBeNull();
  });

  it("liefert verifizierbare Ortsdaten ohne geratenen Preis oder Endzeit", () => {
    const schema = eventJsonLd(event, publicEventUrl(event, "de", true)!, "Kartenmesse im DAS K");
    expect(schema?.location.address).toMatchObject({
      streetAddress: "Stuttgarter Straße 65", postalCode: "70806", addressLocality: "Kornwestheim", addressCountry: "DE",
    });
    expect(schema).not.toHaveProperty("offers");
    expect(schema).not.toHaveProperty("endDate");
    expect(eventJsonLd({ ...event, address: "irgendwo" }, "https://app.tracacon.de/", "")).toBeNull();
    expect(safeJsonLd({ name: "</script><script>" })).not.toContain("<");
  });
});
