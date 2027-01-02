import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FLOOR_DEALERS, FLOOR_TABLES } from "@/lib/event-floor-plan";
import { standImageSource, tourStands, type StandShop } from "@/lib/tour-stands";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const shop = (over: Partial<StandShop>): StandShop =>
  ({ nickname: "Hooked", odoo_partner_id: null, stand_nr: null, shop_name: null, logo: null, listings: 0, ...over });
const stand = (list: ReturnType<typeof tourStands>, nr: number) => list.find((s) => s.nr === nr)!;

describe("Händlerstände im 3D-Rundgang", () => {
  it("zeigt jeden Stand des Ausstellerplans mit Namen und Tischzahl, ohne Daten neutral", () => {
    const list = tourStands([], null, []);
    expect(list.map((s) => s.nr)).toEqual(FLOOR_DEALERS.map((d) => d.nr));
    expect(stand(list, 36)).toEqual({ nr: 36, name: "Danijel Be.", tische: 1, logos: [], figur: null, shop: null });
    expect(stand(list, 47)).toEqual({ nr: 47, name: "Maximilian Sc.", tische: 2, logos: [], figur: null, shop: null });
    expect(stand(list, 46)).toEqual({ nr: 46, name: "Burak Ko.", tische: 2, logos: [], figur: null, shop: null });
    expect(stand(list, 12)).toEqual({ nr: 12, name: "RoCollector", tische: 2, logos: [], figur: null, shop: null });
    expect(stand(list, 3).logos).toEqual(["/hallenplan/das-k-2027/stand-3.webp"]);
    expect(list.reduce((n, s) => n + s.tische, 0)).toBe(FLOOR_TABLES.filter((t) => t.nr !== null).length);
  });

  it("ordnet das Händlerkonto über den Odoo-Kontakt der Buchung zu und stellt das eigene Logo nach vorn", () => {
    const list = tourStands(
      [{ name: "Hooked Cards", logo_url: "https://www.tracacon.de/web/image/100/160x160" }],
      { complete: false, dealers: [{ stand_nr: 3, name: "Hooked", avatar: `${A}/${B}.jpg`, done: false }] },
      [shop({ odoo_partner_id: 260, shop_name: "Hooked Cards", logo: `${A}/${B}.jpg`, listings: 7 })],
    );
    expect(stand(list, 3)).toMatchObject({
      logos: [`/api/rundgang/standbild?b=l.${A}.${B}`, "/api/rundgang/standbild?b=o0.100", "/hallenplan/das-k-2027/stand-3.webp"],
      figur: `/api/rundgang/standbild?b=f.${A}.${B}`,
      shop: { nickname: "Hooked", name: "Hooked Cards", angebote: 7 },
    });
    expect(list.filter((s) => s.shop).map((s) => s.nr)).toEqual([3]);
  });

  it("freigegebener Challenge-Stand geht vor; bei mehreren Konten für einen Stand wird keines verlinkt", () => {
    const moved = tourStands([], null, [shop({ odoo_partner_id: 260, stand_nr: 21 })]);
    expect(stand(moved, 3).shop).toBeNull();
    expect(stand(moved, 21).shop?.nickname).toBe("Hooked");
    const twice = tourStands([], null, [shop({ odoo_partner_id: 260 }), shop({ nickname: "Zweiter", odoo_partner_id: 260 })]);
    expect(stand(twice, 3).shop).toBeNull();
    // Stände ohne Odoo-Kontakt im Plan bekommen kein Konto ohne Kontakt zugeordnet
    expect(tourStands([], null, [shop({})]).some((s) => s.shop)).toBe(false);
  });

  it("löst Bildverweise nur zu den bekannten Quellen auf", () => {
    const base = "https://projekt.supabase.co";
    expect(standImageSource("o0.100", base)).toBe("https://www.tracacon.de/web/image/100/160x160");
    expect(standImageSource(`l.${A}.${B}`, base)).toBe(`${base}/storage/v1/object/public/haendler-logos/${A}/${B}.jpg`);
    expect(standImageSource(`f.${A}.${B}`, base)).toBe(`${base}/storage/v1/object/public/haendler-challenge/${A}/${B}.jpg`);
    for (const bad of [null, "", "o3.100", "o0.0", "o0.1/../x", "https://boese.example/x.jpg", `l.${A}`, `x.${A}.${B}`, `l.${A}.${B}/..`]) {
      expect(standImageSource(bad, base)).toBeNull();
    }
    expect(standImageSource(`l.${A}.${B}`, undefined)).toBeNull();
  });

  it("lädt ein freigegebenes Odoo-Logo auch bei gestörtem Bildproxy aus der öffentlichen Planquelle", async () => {
    const booth = { stand: { number: 34, tables: 3 } };
    const game = readFileSync("public/rundgang-das-k/staende.v1.js", "utf8");
    const worker = readFileSync("custom-worker.js", "utf8");
    const window = {} as { Staende: { ready: Promise<void> } };
    runInNewContext(game, {
      URLSearchParams, window,
      location: { search: `?termin=${A}` },
      DasK: { stations: [booth] },
      fetch: async (url: string) => {
        expect(url).toMatch(/^\/api\/rundgang\/staende\?/);
        return { ok: true, json: async () => ({ staende: [{
          nr: 34, name: "About Mew", tische: 3,
          logos: ["/api/rundgang/standbild?b=o0.5760", "https://example.org/tracker", "//example.org/tracker", "/hallenplan/logo.webp"],
          figur: "/api/rundgang/standbild?b=f.fixture",
        }] }) };
      },
    });
    await window.Staende.ready;
    expect(booth.stand).toMatchObject({
      name: "About Mew",
      logos: [
        "https://www.tracacon.de/web/image/5760/160x160",
        "/api/rundgang/standbild?b=o0.5760",
        "/hallenplan/logo.webp",
      ],
    });
    expect(booth.stand).not.toHaveProperty("figur");
    expect(worker.match(/img-src [^;]+/)?.[0]).toBe("img-src 'self' data: blob: https://www.tracacon.de/web/image/");
  });

  it("Rundgang und Ausstellerplan haben je Stand dieselbe Tischzahl und gleich viele freie Tische", () => {
    const game = readFileSync("public/rundgang-das-k/grundriss.v18.js", "utf8");
    const rows = [...game.matchAll(/^\s*\[\d+,"\w+",[\d.]+,[\d.]+,[\d.]+,[\d.]+,(null|\d+),(?:true|false)(?:,\d+)?\],?$/gm)];
    const count = new Map<number, number>();
    for (const [, nr] of rows) if (nr !== "null") count.set(Number(nr), (count.get(Number(nr)) ?? 0) + 1);
    expect(Object.fromEntries(count)).toEqual(Object.fromEntries(tourStands([], null, []).map((s) => [s.nr, s.tische])));
    expect(rows.filter(([, nr]) => nr === "null")).toHaveLength(FLOOR_TABLES.filter((t) => t.nr === null).length);
  });
  it("findet die neue Belegung im 3D-Rundgang und erreicht die Schilder vom Eingang", () => {
    type Booth = { id: string; number: number | null; tint: string };
    type Station = { x: number; z: number; stand?: { number: number } };
    const game = runInNewContext(
      readFileSync("public/rundgang-das-k/standnummern.v1.js", "utf8") + "\n" +
      readFileSync("public/rundgang-das-k/grundriss.v18.js", "utf8") + "\nDasK",
      {},
    ) as { props: Booth[]; stations: Station[]; spawn: Station; canStand(x: number, z: number): boolean; route(from: Station, to: Station): Station[] };
    const table = (id: number) => game.props.find(p => p.id === `event-table-${id}`);
    expect([91, 92, 93, 94, 95].map(id => table(id)?.number)).toEqual([47, 47, 6, 6, 4]);
    expect([91, 92].map(id => table(id)?.tint)).toEqual(["cyan", "cyan"]);
    expect([81, 117, 118].map(id => table(id)?.number)).toEqual([46, 7, 46]);
    expect([16, 17, 84, 98, 11, 12].map(id => table(id)?.number)).toEqual([11, 11, 42, 42, 33, 33]);
    for (const nr of [6, 7, 30, 33, 42, 43, 44, 46]) {
      const station = game.stations.find(s => s.stand?.number === nr);
      expect(station, `Stand ${nr} hat ein Schild`).toBeDefined();
      expect(game.canStand(station!.x, station!.z)).toBe(true);
      expect(game.route(game.spawn, station!).length).toBeGreaterThan(0);
    }
  });

});
