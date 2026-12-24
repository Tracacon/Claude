import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const event = "c770cd6b-d38a-4269-ab29-d157e2c71f03";
type Actor = { moving?: boolean; actor?: string; stand?: number; x: number; z: number; name: string };
const hall = () => runInNewContext(readFileSync("public/rundgang-das-k/grundriss.v18.js", "utf8") + "\nDasK");
async function load(termin = event, online = false, dealerName = "Schwaben TCG", full = false, riceName = "Reiskanzler", extraStands: { nr: number; name: string; tische: number; shop: null }[] = []) {
  const window = {} as { Staende: { ready: Promise<void>; actors(clock?: number): Actor[]; illustration(actor: Actor): { src: string } | null; challenge(): { stand: number; portraits: { src: string }[] }[] } };
  runInNewContext(readFileSync("public/rundgang-das-k/staende.v1.js", "utf8"), {
    URLSearchParams, window, location: { search: "?termin=" + termin },
    DasK: full ? hall() : { stations: [{ stand: { number: 9, tables: 6 } }], dealerSpots: { 9: { x: 5, z: 8, heading: 0 } }, dealerNavigation: { canStand: () => true } },
    ZusammenProbe: { standOnline: () => online },
    Image: class { dataset = {}; complete = true; naturalWidth = 100; addEventListener() {} },
    fetch: async (url: string) => {
      expect(url).toMatch(/^\/api\/rundgang\/staende\?/);
      return { ok: true, json: async () => ({ staende: [{
        nr: 9, name: dealerName, tische: 6, shop: { nickname: "Schwaben" },
      }, ...(full ? [
        { nr: 33, name: "Game-Shop", tische: 7, shop: null },
        { nr: 18, name: riceName, tische: 2, shop: null },
        { nr: 30, name: "Pokémago & DOCA CARDS", tische: 3, shop: null },
        { nr: 23, name: "Devid De.", tische: 2, shop: null },
        { nr: 40, name: "Atelier Love Murrat", tische: 2, shop: null },
        { nr: 11, name: "Theo Ge.", tische: 2, shop: null },
        { nr: 17, name: "Theodoros Pa.", tische: 2, shop: null },
      ] : []), ...extraStands] }) };
    },
  });
  await window.Staende.ready;
  return window.Staende;
}

describe("Figuren für die New Year Cardshow", () => {
  it("lässt Cartel de Cards als Duo durch alle öffentlichen Bereiche laufen", async () => {
    const stands = await load(event, false, "Schwaben TCG", true);
    const map = hall();
    const seen = new Set<string>();
    let previous: Actor[] = [];
    for (let time = 0; time < 150_000; time += 157) {
      const pair = stands.actors(time).filter(actor => actor.actor?.startsWith("cartel-"));
      expect(pair.map(actor => actor.actor)).toEqual(["cartel-blue", "cartel-red"]);
      const [blue, red] = pair;
      expect(pair.every(actor => actor.name === "Cartel de Cards" && actor.moving && map.canStand(actor.x, actor.z))).toBe(true);
      const gap = map.distance(blue, red) * map.metresPerUnit;
      expect(gap).toBeGreaterThan(0.6);
      expect(gap).toBeLessThan(0.95);
      if (previous.length) {
        expect(pair.every((actor, index) => map.distance(actor, previous[index]) * map.metresPerUnit < 0.25)).toBe(true);
      }
      if (blue.x > 22 && blue.z < 15) seen.add("Festsaal");
      if (blue.x > 14 && blue.x < 17.5 && blue.z > 11 && blue.z < 16.75) seen.add("Trade Area");
      if (blue.x > 17.5 && blue.x < 23.5 && blue.z > 18) seen.add("Drinks & Food");
      if (blue.x > 26.3 && blue.z >= 15.75 && blue.z < 20.25) seen.add("Chill Area");
      if (blue.x < 22 && blue.z > 2.5 && blue.z < 9) seen.add("Foyer");
      previous = pair;
    }
    expect(seen.size).toBe(5);
    expect(previous.map(actor => stands.illustration(actor)?.src)).toEqual([
      "/rundgang-das-k/assets/cartel-de-cards-blau.webp",
      "/rundgang-das-k/assets/cartel-de-cards-rot.webp",
    ]);
    const otherEvent = await load("11111111-1111-4111-8111-111111111111");
    expect(otherEvent.actors(10000).some(actor => actor.actor?.startsWith("cartel-"))).toBe(false);
  });

  it("lässt Sandro S.I.R. als unabhängigen Creator auf Besucherwegen laufen", async () => {
    const stands = await load(event, false, "Schwaben TCG", true);
    const map = hall();
    const seen = new Set<string>();
    let prior: Actor | undefined;
    let independent = false;
    for (let time = 0; time < 190_000; time += 137) {
      const actors = stands.actors(time);
      const sandro = actors.filter(a => a.actor === "sandro");
      expect(sandro).toHaveLength(1);
      const a = sandro[0];
      expect(a.name).toBe("Sandro S.I.R.");
      expect(a.stand).toBeUndefined();
      expect(a.moving && map.canStand(a.x, a.z)).toBe(true);
      if (prior) expect(map.distance(a, prior) * map.metresPerUnit).toBeLessThan(.25);
      seen.add(map.regionAt(a.x, a.z)?.id);
      if (map.distance(a, actors.find(other => other.actor === "cartel-blue")) > 2) independent = true;
      prior = a;
    }
    expect(independent).toBe(true);
    for (const id of ["entrance", "foyer", "hall", "chill", "food", "trade"]) expect(seen).toContain(id);
    expect(stands.illustration(prior!)?.src).toBe("/rundgang-das-k/assets/sandro-sir.webp");
    expect(readFileSync("public/rundgang-das-k/assets/sandro-sir.webp").length).toBeLessThan(150_000);
    expect(stands.challenge().flatMap(c => c.portraits).some(p => p.src.includes("sandro"))).toBe(false);
    expect((await load("11111111-1111-4111-8111-111111111111")).actors().some(a => a.actor === "sandro")).toBe(false);
  });

  it("verwendet René nur am eigenen Stand und lässt den Online-Spieler unverändert", async () => {
    const stands = await load();
    const dealer = stands.actors().find(a => a.stand === 9)!;
    expect(stands.illustration(dealer)?.src).toBe("/rundgang-das-k/assets/schwaben-tcg-legetrick.webp");
    expect((await load(event, true)).actors().find(a => a.stand === 9)).toBeUndefined();
    const renamed = await load(event, false, "Anderer Händler");
    expect(renamed.actors().some(a => a.stand === 9)).toBe(false);
  });

  it("stellt Reiskanzler hinter öffentlichen Stand 3 und entfernt das Offline-Duplikat", async () => {
    const stands = await load(event, false, "Schwaben TCG", true);
    const dealer = stands.actors().find(a => a.actor === "reiskanzler")!;
    expect(dealer.stand).toBe(18);
    const labels = runInNewContext(readFileSync("public/rundgang-das-k/standnummern.v1.js", "utf8") + "\nStandNr");
    expect(labels.label(dealer.stand)).toBe(3);
    expect(hall().restrictedAt(dealer.x, dealer.z)).toBeTruthy();
    expect(stands.illustration(dealer)?.src).toBe("/rundgang-das-k/assets/reiskanzler-stand.webp");
    expect((await load(event, true, "Schwaben TCG", true)).actors().some(a => a.stand === 18)).toBe(false);
    expect((await load(event, false, "Schwaben TCG", true, "Anderer Händler")).actors().some(a => a.stand === 18)).toBe(false);
    expect((await load("11111111-1111-4111-8111-111111111111", false, "Schwaben TCG", true)).actors().some(a => a.stand === 18)).toBe(false);
  });

  it("stellt Emre Er. nur hinter Stand 32 und nur offline dar", async () => {
    const emre = { nr: 13, name: "Emre Er.", tische: 1, shop: null };
    const similar = { nr: 43, name: "Emre Il.", tische: 1, shop: null };
    const actor = (s: Awaited<ReturnType<typeof load>>) => s.actors().find(a => a.actor === "emre-er");
    const stands = await load(event, false, "Schwaben TCG", true, "Reiskanzler", [emre, similar]);
    const dealer = actor(stands)!;
    const labels = runInNewContext(readFileSync("public/rundgang-das-k/standnummern.v1.js", "utf8") + "\nStandNr");
    expect(dealer.stand).toBe(13);
    expect(dealer.name).toBe("Emre Er.");
    expect(labels.label(dealer.stand)).toBe(32);
    const map = hall();
    expect(map.dealerNavigation.canStand(dealer.x, dealer.z)).toBe(true);
    expect(map.restrictedAt(dealer.x, dealer.z)).toBeTruthy();
    expect(stands.illustration(dealer)?.src).toBe("/rundgang-das-k/assets/emre-er-stand.webp");
    expect(actor(await load(event, true, "Schwaben TCG", true, "Reiskanzler", [emre, similar]))).toBeUndefined();
    expect(actor(await load(event, false, "Schwaben TCG", true, "Reiskanzler", [{ ...emre, name: similar.name }, similar]))).toBeUndefined();
    expect(actor(await load(event, false, "Schwaben TCG", true, "Reiskanzler", [{ ...emre, nr: 43 }]))).toBeUndefined();
    expect(actor(await load("11111111-1111-4111-8111-111111111111", false, "Schwaben TCG", true, "Reiskanzler", [emre]))).toBeUndefined();
  });

  it("stellt Andy hinter den öffentlichen Strong-Vision-Stand 11, ohne Offline-Duplikat", async () => {
    const strong = { nr: 35, name: "Strongvision", tische: 5, shop: null };
    const get = (s: Awaited<ReturnType<typeof load>>) => s.actors().find(a => a.actor === "andy");
    const stands = await load(event, false, "Schwaben TCG", true, "Reiskanzler", [strong]);
    const andy = get(stands)!;
    const labels = runInNewContext(readFileSync("public/rundgang-das-k/standnummern.v1.js", "utf8") + "\nStandNr");
    const map = hall();
    expect(labels.label(andy.stand)).toBe(11);
    expect(andy.name).toBe("Andy · Strong Vision");
    expect(map.dealerNavigation.canStand(andy.x, andy.z)).toBe(true);
    expect(map.restrictedAt(andy.x, andy.z)).toBeTruthy();
    expect(map.canStand(andy.x, andy.z)).toBe(false);
    expect(stands.illustration(andy)?.src).toBe("/rundgang-das-k/assets/strongvision-andy.webp");
    expect(stands.actors().filter(a => a.stand === 35)).toHaveLength(1);
    const entries = stands.challenge().filter(a => a.stand === 35);
    expect(entries).toHaveLength(1);
    expect(entries[0].portraits).toHaveLength(1);
    expect(get(await load(event, true, "Schwaben TCG", true, "Reiskanzler", [strong]))).toBeUndefined();
    expect(get(await load(event, false, "Schwaben TCG", true, "Reiskanzler", [{ ...strong, name: "Anderer Händler" }]))).toBeUndefined();
    expect(get(await load(event, false, "Schwaben TCG", true, "Reiskanzler", [{ ...strong, nr: 34 }]))).toBeUndefined();
    expect(get(await load("11111111-1111-4111-8111-111111111111", false, "Schwaben TCG", true, "Reiskanzler", [strong]))).toBeUndefined();
  });

  it("stellt Barry und Marco getrennt hinter den öffentlichen Game-Shop-Stand 1", async () => {
    const stands = await load(event, false, "Schwaben TCG", true);
    const actors = stands.actors().filter(a => a.stand === 33);
    const labels = runInNewContext(readFileSync("public/rundgang-das-k/standnummern.v1.js", "utf8") + "\nStandNr");
    expect(labels.label(33)).toBe(1);
    expect(actors.map(a => a.name)).toEqual(["Barry · Game-Shop", "Marco · Game-Shop"]);
    const m = hall();
    expect(actors.every(a => m.restrictedAt(a.x, a.z) && m.dealerNavigation.canStand(a.x, a.z))).toBe(true);
    expect(m.distance(actors[0], actors[1])).toBeGreaterThan(1);
    expect(actors.map(a => stands.illustration(a)?.src)).toEqual([
      "/rundgang-das-k/assets/barry-game-shop.webp", "/rundgang-das-k/assets/marco-game-shop.webp",
    ]);
  });

  it("platziert Mark nur bei einem eindeutig benannten PokéPrime-Stand", async () => {
    const actor = (s: Awaited<ReturnType<typeof load>>) => s.actors().find(a => a.actor === "mark");
    const stands = (names: { nr: number; name: string }[]) =>
      load(event, false, "Schwaben TCG", true, "Reiskanzler",
        names.map(entry => ({ ...entry, tische: 2, shop: null })));
    expect(actor(await stands([{ nr: 21, name: "Poker Shop" }]))).toBeUndefined();
    const named = await stands([{ nr: 21, name: "Poker Prime" }]);
    expect(actor(named)?.stand).toBe(21);
    expect(named.illustration(actor(named)!)?.src).toBe("/rundgang-das-k/assets/mark-pokeprime.webp");
    expect(actor(await stands([{ nr: 21, name: "PokéPrime TCG" }, { nr: 22, name: "Poker Prime" }]))).toBeUndefined();
  });

  it("nimmt nur illustrierte Händler in den Sammelpass auf, unabhängig vom Online-Status", async () => {
    const extra = [{ nr: 13, name: "Emre Er.", tische: 1, shop: null }];
    const offline = await load(event, false, "Schwaben TCG", true, "Reiskanzler", extra);
    const online = await load(event, true, "Schwaben TCG", true, "Reiskanzler", extra);
    expect(online.challenge()).toEqual(offline.challenge());
    const entries = offline.challenge();
    expect(entries.map(x => x.stand)).toEqual([9, 11, 13, 18, 23, 30, 33, 40]);
    expect(entries.find(x => x.stand === 30)?.portraits).toHaveLength(2);
    expect(entries.find(x => x.stand === 33)?.portraits).toHaveLength(2);
    expect(entries.flatMap(x => x.portraits)).toHaveLength(11);
    for (const art of entries.flatMap(x => x.portraits)) {
      expect(readFileSync("public" + art.src).length).toBeGreaterThan(0);
    }
    expect(offline.actors().filter(a => a.stand !== undefined).map(a => a.stand).sort())
      .toEqual(entries.flatMap(e => e.portraits.map(() => e.stand)).sort());
    expect(online.actors().some(a => a.stand !== undefined)).toBe(false);
  });

  it("stellt Micha auf die begehbare Eingangsseite, nur bei diesem Event", async () => {
    const stands = await load();
    const micha = stands.actors().find(a => a.actor === "micha")!;
    expect(micha.name).toBe("Micha · Ticketkontrolle");
    expect(stands.illustration(micha)?.src).toBe("/rundgang-das-k/assets/micha-ticketkontrolle.webp");
    const map = hall();
    expect(map.regionAt(micha.x, micha.z)?.id).toBe("entrance");
    expect(map.canStand(micha.x, micha.z)).toBe(true);
    expect(map.route(map.spawn, micha).length).toBeGreaterThan(0);
    const other = await load("11111111-1111-4111-8111-111111111111");
    expect(other.actors().find(a => a.actor === "micha")).toBeUndefined();
    const julian = stands.actors().find(a => a.actor === "julian")!;
    expect(julian.name).toBe("Julian · Tageskasse");
    expect(stands.illustration(julian)?.src).toBe("/rundgang-das-k/assets/julian-tageskasse.webp");
    expect(map.regionAt(julian.x, julian.z)?.id).toBe("entrance");
    expect(map.canStand(julian.x, julian.z)).toBe(true);
    expect(other.actors().find(a => a.actor === "julian")).toBeUndefined();
    const patrick = stands.actors().find(a => a.actor === "patrick")!;
    expect(patrick.name).toBe("Patrick · Ticketkontrolle");
    expect(map.regionAt(patrick.x, patrick.z)?.id).toBe("entrance");
    expect(map.canStand(patrick.x, patrick.z)).toBe(true);
    expect(stands.illustration(patrick)?.src).toBe("/rundgang-das-k/assets/patrick-ticketkontrolle.webp");
    expect(other.actors().some(a => a.stand === 9)).toBe(false);
    expect(other.challenge()).toEqual([]);
  });

  it("lässt Cat wiederholt auf Besucherwegen durch mehrere Händlerbereiche laufen", async () => {
    const stands = await load(event, false, "Schwaben TCG", true);
    const map = hall();
    const points = Array.from({ length: 60 }, (_, i) => stands.actors(i * 5000).find(a => a.actor === "cat")!);
    expect(new Set(points.map(a => Math.round(a.x))).size).toBeGreaterThan(10);
    expect(points.every(a => map.canStand(a.x, a.z))).toBe(true);
    expect(stands.illustration(points[0])?.src).toBe("/rundgang-das-k/assets/cat-catering.webp");
    expect(stands.illustration({ actor: "dani", x: 0, z: 0, name: "Dani" })?.src).toBe("/rundgang-das-k/assets/dani-new-year.webp");
  });

  it("lässt Cat nur bei Händlerständen stoppen und Dani quer durch die Halle laufen", async () => {
    const stands = await load(event, false, "Schwaben TCG", true);
    const map = hall();
    const board = {} as { PaperStage: { charactersAt(options: object, time: number): Actor[] } };
    const ctx: object = new Proxy({
      createImageData: () => ({ data: new Uint8Array(144 * 144 * 4) }),
      measureText: () => ({ width: 10 }),
    }, { get: (target, key) => Reflect.get(target, key) ?? (() => ctx) });
    runInNewContext(readFileSync("public/rundgang-das-k/buehne.v19.js", "utf8"), {
      DasK: map, window: board, matchMedia: () => ({ matches: false }),
      document: { createElement: () => ({ getContext: () => ctx }) },
    });
    const samples = Array.from({ length: 580 }, (_, i) => i * 231);
    const cats = samples.map(t => stands.actors(t).find(a => a.actor === "cat")!);
    const waiting = cats.filter(a => a.moving === false);
    expect(waiting.length).toBeGreaterThan(4);
    expect(waiting.every(a => map.stations.some((s: { stand?: object; x: number; z: number }) =>
      s.stand && map.distance(a, s) < .02))).toBe(true);
    const danis = samples.map(t => board.PaperStage.charactersAt({ daniClock: t, daniMoving: true }, t).find(a => a.actor === "dani")!);
    expect(danis.every(a => a.moving && map.canStand(a.x, a.z))).toBe(true);
    const regions = new Set(danis.map(a => map.regionAt(a.x, a.z)?.id));
    for (const id of ["entrance", "foyer", "exit", "hall", "chill", "food", "trade"]) expect(regions.has(id), id).toBe(true);
    expect(cats.every((a, i) => map.distance(a, danis[i]) < .02)).toBe(false);
  });

  it("stellt die Händlergruppen in die Händlerfläche und lässt Danny separat fotografieren", async () => {
    const stands = await load(event, false, "Schwaben TCG", true);
    const map = hall();
    const groups = stands.actors().filter(a => [11, 23, 30, 40].includes(a.stand ?? 0));
    expect(groups.map(a => [a.stand, a.actor])).toEqual([
      [11, "theodor"], [23, "devid"], [30, "pokemago"], [30, "chan"], [40, "atelier-a"], [40, "atelier-b"],
    ]);
    expect(stands.actors().some(a => a.stand === 17)).toBe(false);
    expect(groups.every(a => map.dealerNavigation.canStand(a.x, a.z) && map.restrictedAt(a.x, a.z))).toBe(true);
    expect((await load(event, true, "Schwaben TCG", true)).actors().filter(a => [11, 23, 30, 40].includes(a.stand ?? 0))).toEqual([]);
    const positions = Array.from({ length: 60 }, (_, i) => stands.actors(i * 5000).find(a => a.actor === "danny")!);
    expect(new Set(positions.map(a => Math.round(a.x))).size).toBeGreaterThan(10);
    expect(positions.every(a => map.canStand(a.x, a.z))).toBe(true);
    expect(stands.illustration(positions[0])?.src).toBe("/rundgang-das-k/assets/danny-fotograf.webp");
  });

  it("lässt Dani und Danny den ganzen Tag an allen Ständen vorbeilaufen, Danny blitzt beim Fotografieren", async () => {
    const stands = await load(event, false, "Schwaben TCG", true);
    const map = hall();
    const board = {} as { PaperStage: { charactersAt(options: object, time: number): Actor[] } };
    const ctx: object = new Proxy({
      createImageData: () => ({ data: new Uint8Array(144 * 144 * 4) }),
      measureText: () => ({ width: 10 }),
    }, { get: (target, key) => Reflect.get(target, key) ?? (() => ctx) });
    runInNewContext(readFileSync("public/rundgang-das-k/buehne.v19.js", "utf8"), {
      DasK: map, window: board, matchMedia: () => ({ matches: false }),
      document: { createElement: () => ({ getContext: () => ctx }) },
    });
    const standList = map.stations.filter((s: { stand?: object }) => s.stand) as { x: number; z: number }[];
    const near = (list: Actor[]) => standList.filter(s => list.some(a => map.distance(a, s) < 1.2)).length;
    const danis = Array.from({ length: 4000 }, (_, i) => board.PaperStage.charactersAt({ daniClock: i * 250, daniMoving: true }, 0).find(a => a.actor === "dani")!);
    expect(danis.every(a => a.moving && map.canStand(a.x, a.z))).toBe(true);
    expect(near(danis)).toBeGreaterThanOrEqual(standList.length - 2);
    const dannys = Array.from({ length: 3000 }, (_, i) => stands.actors(i * 400).find(a => a.actor === "danny")! as Actor & { flash?: number });
    expect(dannys.every(a => map.canStand(a.x, a.z))).toBe(true);
    expect(near(dannys)).toBeGreaterThanOrEqual(standList.length - 2);
    expect(dannys.some(a => (a.flash ?? 0) > .5)).toBe(true);
    expect(dannys.filter(a => a.moving).every(a => !a.flash)).toBe(true);
  });
});
