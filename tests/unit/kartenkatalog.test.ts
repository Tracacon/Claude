// Kartenkatalog für die eigene Kartenerkennung: Quellen umwandeln, Zwischenspeicher, Fingerabdrücke, Selbsttest.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { catalogId, catalogMetadata, normalizeVector, topMatches, type CatalogCard } from "@/lib/card-catalog";
import { distortImage, distortion, normalizeImage, seededRandom } from "../../scripts/katalog/bild";
import { embeddingRequest, parseEmbeddings } from "../../scripts/katalog/fingerabdruck";
import { mapLimit, optcgCards, printedNumber, tcgdexCards } from "../../scripts/katalog/quellen";
import { evaluate, pickTestCards, report } from "../../scripts/katalog/selbsttest";
import { decodeVector, encodeVector, loadStore, planUpdate, saveStore, type StoredCard } from "../../scripts/katalog/speicher";
import { vectorLine } from "../../scripts/katalog/vectorize";

const vec = (...xs: number[]) => {
  const v = new Array(768).fill(0);
  xs.forEach((x, i) => (v[i] = x));
  return normalizeVector(v);
};

const card = (over: Partial<CatalogCard> = {}): CatalogCard => ({
  id: "pk:de:sv03.5-199",
  game: "pokemon",
  lang: "de",
  ref: "tcgdex:sv03.5-199",
  set: "sv03.5",
  setName: "151",
  number: "199/165",
  name: "Glurak-ex",
  image: "https://assets.tcgdex.net/de/sv/sv03.5/199/high.webp",
  ...over,
});

describe("Kennungen und Fingerabdrücke", () => {
  it("Kennung aus Spiel, Sprache und Quelle, höchstens 64 Bytes", () => {
    expect(catalogId("pokemon", "de", "sv03.5-199")).toBe("pk:de:sv03.5-199");
    expect(catalogId("onepiece", "en", "OP01-077_p1")).toBe("op:en:OP01-077_p1");
    expect(() => catalogId("pokemon", "en", "x".repeat(60))).toThrow();
  });

  it("normiert Fingerabdrücke und findet die ähnlichsten zuerst", () => {
    const a = { id: "a", v: vec(1, 0) };
    const b = { id: "b", v: vec(1, 1) };
    const c = { id: "c", v: vec(0, 1) };
    const hits = topMatches(vec(1, 0.1), [c, b, a], 2);
    expect(hits.map((h) => h.item.id)).toEqual(["a", "b"]);
    expect(hits[0].score).toBeGreaterThan(0.99);
    expect(normalizeVector([3, 4])).toEqual(new Float32Array([0.6, 0.8]));
  });

  it("speichert bei Cloudflare nur die nötigen Angaben", () => {
    const line = JSON.parse(vectorLine({ ...card(), v: vec(0.5, 0.5) }));
    expect(line.id).toBe("pk:de:sv03.5-199");
    expect(line.values).toHaveLength(768);
    expect(line.metadata).toEqual(catalogMetadata(card()));
    expect(line.metadata).not.toHaveProperty("image");
  });
});

describe("Quellen", () => {
  it("Pokémon (TCGdex): Nummer wie auf der Karte, großes Bild, Karten ohne Bild übersprungen", () => {
    const cards = tcgdexCards(
      {
        id: "sv03.5",
        name: "151",
        cardCount: { official: 165 },
        cards: [
          { id: "sv03.5-199", localId: "199", name: "Glurak-ex", image: "https://assets.tcgdex.net/de/sv/sv03.5/199" },
          { id: "sv03.5-200", localId: "200", name: "Ohne Bild" },
          { id: "sv03.5-201", localId: "201", name: "Fremdes Bild", image: "https://example.com/x" },
        ],
      },
      "de",
    );
    expect(cards).toEqual([card()]);
    expect(printedNumber("SWSH020", 100)).toBe("SWSH020");
    expect(printedNumber("12", undefined)).toBe("12");
  });

  it("One Piece: Parallel-Karten einzeln, Namen ohne Zählnummer, doppelte und kaputte Einträge raus", () => {
    const base = { card_set_id: "OP01-077", set_id: "OP-01", set_name: "Romance Dawn" };
    const cards = optcgCards([
      { ...base, card_name: "Perona", card_image_id: "OP01-077", card_image: "https://optcgapi.com/media/static/Card_Images/OP01-077.jpg" },
      { ...base, card_name: "Perona (Box Topper)", card_image_id: "OP01-077_p1", card_image: "https://optcgapi.com/media/static/Card_Images/OP01-077_p1.jpg" },
      { ...base, card_name: "Perona", card_image_id: "OP01-077", card_image: "https://optcgapi.com/media/static/Card_Images/OP01-077.jpg" },
      { card_set_id: "OP01-024", card_name: "Monkey.D.Luffy (024)", card_image_id: "OP01-024", card_image: "https://optcgapi.com/media/static/Card_Images/OP01-024.jpg", set_id: "OP-01" },
      { card_set_id: "OP01-001", card_name: "Kaputt", card_image_id: "../x", card_image: "https://optcgapi.com/x.jpg" },
      { card_set_id: "OP01-002", card_name: "Fremd", card_image_id: "OP01-002", card_image: "https://example.com/x.jpg" },
    ]);
    expect(cards.map((c) => [c.id, c.number, c.name])).toEqual([
      ["op:en:OP01-077", "OP01-077", "Perona"],
      ["op:en:OP01-077_p1", "OP01-077", "Perona (Box Topper)"],
      ["op:en:OP01-024", "OP01-024", "Monkey.D.Luffy"],
    ]);
  });

  it("arbeitet Aufgaben mit begrenzter Gleichzeitigkeit in der richtigen Reihenfolge ab", async () => {
    let running = 0;
    let peak = 0;
    const out = await mapLimit([5, 1, 3, 2, 4], 2, async (x) => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, x));
      running--;
      return x * 10;
    });
    expect(out).toEqual([50, 10, 30, 20, 40]);
    expect(peak).toBe(2);
  });
});

describe("Zwischenspeicher", () => {
  it("speichert und lädt Karten samt Fingerabdruck verlustfrei", () => {
    const dir = mkdtempSync(join(tmpdir(), "katalog-test-"));
    try {
      const file = join(dir, "sub", "karten.jsonl");
      const store = new Map<string, StoredCard>([[card().id, { ...card(), v: vec(0.3, 0.4) }]]);
      saveStore(file, store);
      const loaded = loadStore(file);
      expect(loaded.get(card().id)?.v).toEqual(store.get(card().id)?.v);
      expect(loaded.get(card().id)?.name).toBe("Glurak-ex");
      expect(loadStore(join(dir, "fehlt.jsonl")).size).toBe(0);
      expect(decodeVector(encodeVector(new Float32Array([1.5, -2])))).toEqual(new Float32Array([1.5, -2]));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("erkennt neue, geänderte und verschwundene Karten", () => {
    const old = new Map<string, StoredCard>([
      ["pk:de:a", { ...card({ id: "pk:de:a" }), v: vec(1) }],
      ["pk:de:b", { ...card({ id: "pk:de:b" }), v: vec(1) }],
      ["pk:de:c", { ...card({ id: "pk:de:c" }), v: vec(1) }],
      ["pk:de:weg", { ...card({ id: "pk:de:weg" }), v: vec(1) }],
    ]);
    const plan = planUpdate(
      [
        card({ id: "pk:de:a" }), // unverändert
        card({ id: "pk:de:b", image: "https://assets.tcgdex.net/de/neu/high.webp" }), // neues Bild
        card({ id: "pk:de:c", name: "Neuer Name" }), // nur Angaben
        card({ id: "pk:de:neu" }),
        card({ id: "pk:de:neu" }), // doppelt
      ],
      old,
    );
    expect(plan.todo.map((c) => c.id)).toEqual(["pk:de:b", "pk:de:neu"]);
    expect(plan.changed.map((c) => [c.id, c.name])).toEqual([["pk:de:c", "Neuer Name"]]);
    expect(plan.changed[0].v).toBe(old.get("pk:de:c")!.v);
    expect(plan.gone).toEqual(["pk:de:weg"]);
  });
});

describe("Bilderkennung von Cloudflare", () => {
  it("schickt jedes Bild als eigenes Gespräch", () => {
    const req = embeddingRequest(["data:image/jpeg;base64,AAA", "data:image/jpeg;base64,BBB"]);
    expect(req.dimensions).toBe(768);
    expect(req.messages).toHaveLength(2);
    expect(req.messages[1][0].content[0]).toEqual({ type: "image_url", image_url: { url: "data:image/jpeg;base64,BBB" } });
  });

  it("liest Antworten mit und ohne Hülle, sortiert nach Reihenfolge und normiert", () => {
    const e = (i: number, x: number) => ({ object: "embedding", index: i, embedding: Array.from(vec(x, 1)).map((n) => n * 3) });
    const plain = parseEmbeddings({ object: "list", data: [e(1, 2), e(0, 0)] }, 2);
    expect(plain[0][0]).toBeCloseTo(0);
    expect(plain[1][0]).toBeCloseTo(2 / Math.sqrt(5));
    const wrapped = parseEmbeddings({ success: true, result: { data: [e(0, 1)] } }, 1);
    expect(wrapped[0][0]).toBeCloseTo(Math.SQRT1_2);
    expect(() => parseEmbeddings({ data: [e(0, 1)] }, 2)).toThrow();
    expect(() => parseEmbeddings({ data: [{ index: 0, embedding: [1, 2] }] }, 1)).toThrow();
  });
});

describe("Bilder", () => {
  it("bringt Kartenbilder auf einheitliche Größe und verfälscht sie wie ein Handyfoto", async () => {
    const png = await sharp({ create: { width: 600, height: 825, channels: 4, background: { r: 200, g: 60, b: 60, alpha: 0.5 } } }).png().toBuffer();
    const norm = await normalizeImage(png);
    const meta = await sharp(norm).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.height).toBe(560);
    const rand = seededRandom(1);
    const d = distortion(rand);
    expect(d.angle).toBeGreaterThanOrEqual(-4);
    expect(d.angle).toBeLessThanOrEqual(4);
    const photo = await sharp(await distortImage(norm, d)).metadata();
    expect(photo.format).toBe("jpeg");
    expect(photo.height).toBe(600);
    // gleicher Startwert → gleiche Verfälschung
    expect(distortion(seededRandom(1))).toEqual(d);
  });
});

describe("Selbsttest", () => {
  const de = { ...card(), v: vec(1, 0, 0) };
  const en = { ...card({ id: "pk:en:sv03.5-199", lang: "en", name: "Charizard ex" }), v: vec(0.9, 0.3, 0) };
  const op = { ...card({ id: "op:en:OP01-077", game: "onepiece", lang: "en", ref: "optcg:OP01-077", number: "OP01-077", name: "Perona" }), v: vec(0, 0, 1) };
  const catalog = [de, en, op];

  it("wertet richtig, andere Sprache und daneben getrennt aus", () => {
    expect(evaluate(de, vec(1, 0.05, 0), catalog)).toMatchObject({ exact: true, sameCard: true, top5: true });
    expect(evaluate(de, vec(0.9, 0.35, 0), catalog)).toMatchObject({ exact: false, sameCard: true, top5: true });
    expect(evaluate(op, vec(1, 0, 0.1), catalog)).toMatchObject({ exact: false, sameCard: false, top5: true });
  });

  it("verteilt Testkarten auf die Spiele und fasst das Ergebnis als Tabelle zusammen", () => {
    const picks = pickTestCards(catalog, 4, seededRandom(3));
    expect(picks.filter((p) => p.game === "pokemon")).toHaveLength(2);
    expect(picks.filter((p) => p.game === "onepiece")).toHaveLength(2);
    const table = report([
      { game: "pokemon", exact: true, sameCard: true, top5: true, score: 0.9 },
      { game: "pokemon", exact: false, sameCard: true, top5: true, score: 0.8 },
      { game: "onepiece", exact: false, sameCard: false, top5: false, score: 0.4 },
    ]);
    expect(table).toContain("| Pokémon | 2 | 50 % | 100 % | 100 % |");
    expect(table).toContain("| One Piece | 1 | 0 % | 0 % | 0 % |");
  });
});
