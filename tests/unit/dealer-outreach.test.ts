import { describe, expect, it } from "vitest";
import { dealerOutreach, hasMatchedDealerAccount } from "@/lib/dealer-outreach";
import { resolveReturnTarget } from "@/lib/stations-shared";

describe("Händlerabgleich fürs Team", () => {
  it("zählt ein zugeordnetes Konto auch ohne fertigen Nickname", () => {
    expect(hasMatchedDealerAccount({ name: "Shop", nickname: null, user_id: "id" })).toBe(true);
    expect(hasMatchedDealerAccount({ name: "Shop", nickname: "alter SQL-Stand" })).toBe(true);
    expect(hasMatchedDealerAccount({ name: "Shop", nickname: null })).toBe(false);
  });

  it("trennt Standplan und Buchungen und verknüpft nicht nach ähnlich klingenden Namen", () => {
    const out = dealerOutreach([
      { name: "Shop A", nickname: null, odoo_partner_id: 23, user_id: "account", status: "approved" },
      { name: "Shop B", nickname: null, odoo_partner_id: 24 },
    ], [
      { nr: 9, name: "Shop am richtigen Stand", odoo: 23 },
      { nr: 6, name: "Shop B" },
      { nr: 42, name: "Stand 42" },
      { nr: 44, name: "TRACACON" },
    ], n => n + 1);
    expect(out).toEqual({ linked: 1, matchedStands: 1, contacts: [
      { key: "booking-0", stand: 10, name: "Shop A", status: "approved" },
      { key: "booking-1", stand: null, name: "Shop B", status: "noMatch" },
      { key: "stand-6", stand: 7, name: "Shop B", status: "unmatched" },
    ] });
  });
});

describe("Sammel-Einladung nach Anmeldung", () => {
  it("führt nur zu einer festen App-Route mit Event-ID; vorhandene QR-Rücksprünge bleiben gleich", () => {
    const event = "c770cd6b-d38a-4269-ab29-d157e2c71f03";
    expect(resolveReturnTarget(`haendler-${event}`)).toBe(`/haendler?messe=${event}`);
    expect(resolveReturnTarget("haendler")).toBe("/haendler");
    expect(resolveReturnTarget("preis")).toBe("/scannen?modus=preis");
    expect(resolveReturnTarget("profil-Name_123")).toBe("/u/Name_123");
    expect(resolveReturnTarget(`karte-${event}`)).toBe(`/marktplatz/${event}`);
    expect(resolveReturnTarget(`beitrag-${event}`)).toBe(`/p/${event}`);
    expect(resolveReturnTarget("profil-../../admin")).toBeNull();
    expect(resolveReturnTarget(`karte-${event}?redirect=//example.com`)).toBeNull();
    expect(resolveReturnTarget("admin")).toBeNull();
    expect(resolveReturnTarget("messepass")).toBe("/messepass");
    expect(resolveReturnTarget("//example.com/")).toBeNull();
    expect(resolveReturnTarget(`haendler-${event}?redirect=//example.com`)).toBeNull();
  });
});
