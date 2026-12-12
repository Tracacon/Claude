import { describe, expect, it } from "vitest";
import type { Dealer } from "@/lib/event-details";
import { FLOOR_BADGES, FLOOR_DEALERS, FLOOR_TABLES } from "@/lib/event-floor-plan";
import { standInfos, type StandInfoRow } from "@/lib/stand-infos";

const row = (over: Partial<StandInfoRow>): StandInfoRow => ({
  nickname: "Hooked", odoo_partner_id: null, stand_nr: null, shop_name: null, logo: null, listings: 0,
  about: null, link_url: null, city: null, shop_address: null, tcgs: [], products: [], note: null, ...over,
});
const odoo = (over: Partial<Dealer>): Dealer => ({
  name: "Hooked Cards", logo_url: null, tcgs: ["pokemon"], other: null, products: ["singles", "graded"],
  link_url: "https://www.instagram.com/hooked.cards", link_label: "@hooked.cards", ...over,
});

describe("Händlerleiste unter dem Hallenplan", () => {
  it("lässt Stände ohne eigene Angaben weg", () => {
    expect(standInfos([], [])).toEqual({});
  });

  it("nimmt Angaben aus dem Händlerprofil von tracacon.de, wenn kein App-Konto zugeordnet ist", () => {
    const infos = standInfos([odoo({})], []);
    expect(Object.keys(infos)).toEqual(["3"]);
    expect(infos[3]).toMatchObject({
      tcgs: ["Pokémon"], products: ["singles", "graded"], shop: null, city: null,
      link: { href: "https://www.instagram.com/hooked.cards", label: "@hooked.cards" },
    });
  });

  it("stellt die Angaben des App-Kontos nach vorn und verlinkt den Shop", () => {
    const infos = standInfos([odoo({})], [row({
      odoo_partner_id: 260, shop_name: "Hooked Cards", logo: "a/b.jpg", listings: 4, about: " Seit 2019 dabei. ",
      link_url: "https://hooked.example/", city: "Stuttgart", shop_address: "Musterstraße 1", tcgs: ["onepiece", "unbekannt"],
      products: ["sealed"], note: "Viele japanische Karten",
    })]);
    expect(infos[3]).toEqual({
      shopName: "Hooked Cards", logo: "a/b.jpg", tcgs: ["One Piece"], products: ["sealed"], note: "Viele japanische Karten",
      about: "Seit 2019 dabei.", city: "Stuttgart", address: "Musterstraße 1",
      link: { href: "https://hooked.example/", label: "hooked.example" }, shop: { nickname: "Hooked", listings: 4 },
    });
  });

  it("freigegebener Challenge-Stand geht vor; bei mehreren Konten für einen Stand wird keines gezeigt", () => {
    const moved = standInfos([], [row({ odoo_partner_id: 260, stand_nr: 21 })]);
    expect(moved[3]).toBeUndefined();
    expect(moved[21].shop?.nickname).toBe("Hooked");
    expect(standInfos([], [row({ odoo_partner_id: 260 }), row({ nickname: "Zweiter", odoo_partner_id: 260 })])).toEqual({});
  });

  it("übernimmt nur sichere Links", () => {
    expect(standInfos([], [row({ odoo_partner_id: 260, link_url: "javascript:alert(1)" })])[3].link).toBeNull();
  });
});

describe("Schilder im Ausstellerplan", () => {
  it("sitzen auf den eigenen Tischen des Stands, nicht im Laufweg", () => {
    for (const [nr, x, y] of FLOOR_BADGES) {
      const own = FLOOR_TABLES.filter((t) => t.nr === nr);
      // Auf einem eigenen Tisch oder genau in der Fuge zwischen zwei eigenen Tischen einer Reihe
      const onOwn = own.some((t) => x >= t.x - 1.5 && x <= t.x + t.w + 1.5 && y >= t.y - 1.5 && y <= t.y + t.h + 1.5);
      expect(onOwn, `Schild für Stand ${nr}`).toBe(true);
    }
    expect(new Set(FLOOR_BADGES.map(([nr]) => nr)).size).toBe(FLOOR_DEALERS.length);
  });
});
