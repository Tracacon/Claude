import { describe, expect, it } from "vitest";
import { FLOOR_DEALERS } from "@/lib/event-floor-plan";
import { applyDasKDealerReplacements, floorDealerDisplayName, floorDealerProfiles, floorLogos } from "@/lib/event-floor-dealers";

const odoo = (id: number) => `https://www.tracacon.de/web/image/${id}/160x160`;
const local = (nr: number) => `/hallenplan/das-k-2027/stand-${nr}.webp`;

describe("Händlerlogos für die New Year Card Show", () => {
  it("verwendet freigegebene Shop-Uploads zuerst und das Medienpaket als Ersatz", () => {
    const logos = floorLogos([
      { name: "hooked.cards", logo_url: odoo(100) },
      { name: "About Mew", logo_url: odoo(101) },
      { name: "Verleihnix - Games & More", logo_url: odoo(102) },
      { name: "Patricks Trödelmarkt", logo_url: odoo(103) },
    ]);
    expect(logos[3]).toEqual([[odoo(100), local(3)]]);
    expect(logos[34]).toEqual([[odoo(101)]]);
    expect(logos[24]).toEqual([[odoo(102), local(24)]]);
    expect(logos[41]).toEqual([[odoo(103)]]);
    expect(logos[18]).toEqual([[local(18)]]);
    expect(logos[32]).toEqual([[local(32)]]);
  });
  it("rät weder bei ähnlichen Namen noch bei mehreren widersprüchlichen Uploads", () => {
    const logos = floorLogos([
      { name: "Unbekanntes TCG", logo_url: odoo(200) },
      { name: "Tobis-Pokemon-Shop", logo_url: odoo(201) },
      { name: "RoCollector", logo_url: odoo(202) },
      { name: "Ro Collector", logo_url: odoo(203) },
      { name: "Emre Er.", logo_url: odoo(204) },
    ]);
    for (const stand of [10, 12, 13, 15]) expect(logos[stand]).toBeUndefined();
  });
  it("belässt Stand 15 bei ZensMansion und ordnet ihm kein ZenbabyTCG-Logo zu", () => {
    const logos = floorLogos([{ name: "Zen Baby TCG", logo_url: odoo(205) }]);
    expect(FLOOR_DEALERS.find(d => d.nr === 15)?.name).toBe("ZensMansion");
    expect(logos[9]).toEqual([[local(9)]]);
    expect(logos[15]).toBeUndefined();
  });
  it("zeigt Stand 19 als 7-Eleven Games und übernimmt das Logo auch unter dem bisherigen Namen", () => {
    expect(FLOOR_DEALERS.find(d => d.nr === 19)?.name).toBe("7-Eleven Games");
    expect(floorDealerDisplayName("711")).toBe("7-Eleven Games");
    expect(floorLogos([{ name: "711 Games", logo_url: odoo(208) }])[19]).toEqual([[odoo(208), local(19)]]);
  });
  it("führt Pokémago und DOCA CARDS als zwei Händler mit eigenem Logo am selben Stand", () => {
    expect(floorLogos([{ name: "DOCA CARDS", logo_url: odoo(206) }])[30]).toEqual([[local(30)], [odoo(206)]]);
    expect(floorLogos([{ name: "PokeMago", logo_url: odoo(207) }])[30]).toEqual([[odoo(207), local(30)]]);
  });
  it("zeigt keine fremden oder ungültigen Bildadressen", () => {
    const logos = floorLogos([
      { name: "hooked.cards", logo_url: "https://fremdes.example/web/image/201/160x160" },
      { name: "About Mew", logo_url: "https://www.tracacon.de/irgendwo" },
      { name: "Dream Cards", logo_url: null },
    ]);
    expect(logos[3]).toEqual([[local(3)]]);
    expect(logos[34]).toBeUndefined();
    expect(logos[37]).toBeUndefined();
  });
  it("zeigt Stand 46 ausschließlich mit bestätigtem Kurznamen ohne geratenes Profil oder Logo", () => {
    expect(floorDealerDisplayName("Burak Ko.")).toBe("Burak Ko.");
    expect(floorLogos([{ name: "Burak Ko.", logo_url: odoo(999) }])[46]).toBeUndefined();
    expect(floorDealerProfiles([{ name: "Burak Ko." }])[46]).toBeUndefined();
  });
  it("behält die beiden Nachbesetzungen selbst beim veralteten Odoo-Abgleich bei", () => {
    const make = (name: string) => ({name, logo_url: odoo(6466), tcgs: [], other: null, products: [], link_url: "https://example.com", link_label: "Alt"});
    const corrected = applyDasKDealerReplacements({
      dealers: [make("Hey, Tze!"), make("TRACACON"), make("Danijel Bevanda"), make("Maximilian Scholz"), make("About Mew")],
      floor_brands: {36: {name: "Hey, Tze!", logo: odoo(6466)}, 34: {name: "About Mew", logo: odoo(5760)}},
    });
    expect(corrected.dealers?.map(d => d.name)).toEqual(["About Mew", "Danijel Be.", "Maximilian Sc."]);
    expect(corrected.floor_brands).toEqual({34: {name: "About Mew", logo: odoo(5760)}, 36: {name: "Danijel Be.", logo: null}, 47: {name: "Maximilian Sc.", logo: null}});
    expect(corrected.dealers?.slice(1).every(d => d.logo_url === null && d.link_url === null)).toBe(true);
    expect(applyDasKDealerReplacements(corrected)).toEqual(corrected);
    expect(FLOOR_DEALERS.find(d => d.nr === 36)).toEqual({nr: 36, name: "Danijel Be."});
    expect(FLOOR_DEALERS.find(d => d.nr === 47)).toEqual({nr: 47, name: "Maximilian Sc."});
    expect(floorLogos(corrected.dealers ?? [], corrected.floor_brands)[36]).toBeUndefined();
    expect(floorLogos(corrected.dealers ?? [], corrected.floor_brands)[47]).toBeUndefined();
  });
  it("erhält die vorhandenen Kurzformen, ohne Shop-Namen zu kürzen", () => {
    expect(floorDealerDisplayName("Pascal Berg")).toBe("Pascal Be.");
    expect(floorDealerDisplayName("René Ak.")).toBe("René Ak.");
    expect(floorDealerDisplayName("Patricks Trödelmarkt")).toBe("Patricks Trödelmarkt");
    expect(floorDealerDisplayName("Tayfun TCG")).toBe("Tayfun TCG");
    expect(floorDealerDisplayName("Dejan")).toBe("Dejan");
  });
});
