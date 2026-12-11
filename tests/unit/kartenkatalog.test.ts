// Kartenkatalog für die eigene Kartenerkennung: Quellen umwandeln, Zwischenspeicher, Fingerabdrücke, Selbsttest.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { bandaiJapanImage, catalogId, catalogMetadata, isPocketRef, isPocketSet, normalizeVector, topMatches, type CatalogCard } from "@/lib/card-catalog";
import { DESC_H, DESC_W, cardDescriptor, decodeDescriptor, encodeDescriptor, fineCompare, standardize } from "@/lib/card-match";
import { parseBandaiJapanList } from "../../scripts/katalog/bandai-japan";
import { CARD_GRAY_HEIGHT, PHOTO_GRAY_HEIGHT, distortImage, distortion, grayOf, normalizeImage, seededRandom } from "../../scripts/katalog/bild";
import { embeddingRequest, parseEmbeddings } from "../../scripts/katalog/fingerabdruck";
import { mapLimit, optcgCards, printedNumber, tcgdexCards } from "../../scripts/katalog/quellen";
import { METHODS, evaluate, misses, pickTestCards, report, sureReport, type Candidate } from "../../scripts/katalog/selbsttest";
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
    expect(JSON.parse(vectorLine({ ...card(), v: vec(1), d: "QUJD", dv: 1 })).metadata.d).toBe("QUJD");
  });
});

describe("Quellen", () => {
  it("One Piece Japan: offizielle Kartenbilder, gedruckte Nummer und Parallelkarte", () => {
    const entry = (file: string) => `<dl class="modalCol"><dt>
      <div class="infoCol"><span>OP01-001</span> | <span>L</span></div>
      <div class="cardName">ロロノア・ゾロ</div>
      </dt><dd><img data-src="../images/cardlist/card/${file}?261124"></dd></dl>`;
    const html = `<select name="series" id="series">
      <option value="550101" selected>ブースターパック &lt;br class=&quot;spInline&quot;&gt;ROMANCE DAWN【OP-01】</option>
      </select>${entry("OP01-001.png")}${entry("OP01-001_p2.png")}${entry("OP01-001.png")}`;
    const cards = parseBandaiJapanList(html, "550101");
    expect(cards.map(({ id, ref, set, number, name, image }) => [id, ref, set, number, name, image])).toEqual([
      ["op:ja:OP01-001", "bandai-ja:OP01-001.png", "OP-01", "OP01-001", "ロロノア・ゾロ", "https://www.onepiece-cardgame.com/images/cardlist/card/OP01-001.png"],
      ["op:ja:OP01-001_p2", "bandai-ja:OP01-001_p2.png", "OP-01", "OP01-001", "ロロノア・ゾロ", "https://www.onepiece-cardgame.com/images/cardlist/card/OP01-001_p2.png"],
    ]);
    expect(cards[0].setName).toBe("ブースターパック ROMANCE DAWN【OP-01】");
    expect(parseBandaiJapanList(html, "550101").every((card) => card.lang === "ja")).toBe(true);
    expect(() => parseBandaiJapanList(html, "550102")).toThrow("Liste 550102 fehlt");
    expect(() => parseBandaiJapanList(html + entry("../fremd.png"), "550101")).toThrow("unvollständiger Karteneintrag");
    expect(bandaiJapanImage("optcg:OP01-001")).toBeNull();
  });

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

  it("viele Karten: wird in Teilen geschrieben und Zeile für Zeile gelesen (der Katalog ist größer als ein Text sein darf)", () => {
    const dir = mkdtempSync(join(tmpdir(), "katalog-test-"));
    try {
      const file = join(dir, "karten.jsonl");
      const store = new Map<string, StoredCard>();
      for (let i = 0; i < 4500; i++) store.set(`pk:en:x-${i}`, { ...card(), id: `pk:en:x-${i}`, v: vec(i / 4500, 0.5) });
      saveStore(file, store);
      const loaded = loadStore(file);
      expect(loaded.size).toBe(4500);
      expect(loaded.get("pk:en:x-4499")?.v).toEqual(store.get("pk:en:x-4499")?.v);
      expect(loaded.get("pk:en:x-2000")?.id).toBe("pk:en:x-2000");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("erkennt neue, geänderte und verschwundene Karten", () => {
    const old = new Map<string, StoredCard>([
      ["pk:de:a", { ...card({ id: "pk:de:a" }), v: vec(1), d: "x", dv: 1 }],
      ["pk:de:ohne", { ...card({ id: "pk:de:ohne" }), v: vec(1) }],
      ["pk:de:b", { ...card({ id: "pk:de:b" }), v: vec(1) }],
      ["pk:de:c", { ...card({ id: "pk:de:c" }), v: vec(1), d: "x", dv: 1 }],
      ["pk:de:weg", { ...card({ id: "pk:de:weg" }), v: vec(1) }],
    ]);
    const plan = planUpdate(
      [
        card({ id: "pk:de:a" }), // unverändert
        card({ id: "pk:de:ohne" }), // Feinbild fehlt
        card({ id: "pk:de:b", image: "https://assets.tcgdex.net/de/neu/high.webp" }), // neues Bild
        card({ id: "pk:de:c", name: "Neuer Name" }), // nur Angaben
        card({ id: "pk:de:neu" }),
        card({ id: "pk:de:neu" }), // doppelt
      ],
      old,
    );
    expect(plan.todo.map((c) => c.id)).toEqual(["pk:de:ohne", "pk:de:b", "pk:de:neu"]);
    expect(plan.changed.map((c) => [c.id, c.name])).toEqual([["pk:de:c", "Neuer Name"]]);
    expect(plan.changed[0].v).toBe(old.get("pk:de:c")!.v);
    // Feinbild bleibt erhalten, wenn sich nur Name oder Nummer ändern
    expect(plan.changed[0]).toMatchObject({ d: "x", dv: 1 });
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
    // Worker-Binding kann auch nackte Zahlenreihen liefern
    expect(parseEmbeddings({ shape: [1, 768], data: [Array.from(vec(1, 0))] }, 1)[0][0]).toBeCloseTo(1);
    expect(parseEmbeddings({ embeddings: [Array.from(vec(0, 1))] }, 1)[0][1]).toBeCloseTo(1);
    expect(() => parseEmbeddings({ foo: 1 }, 1)).toThrow(/Antwort: foo/);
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

  it("ordnet Kandidaten je Verfahren und bewertet Platz 1 und die ersten 5", () => {
    const cands: Candidate[] = [
      { item: en, emb: 0.9, fine: 0.2, pos: 0 },
      { item: de, emb: 0.85, fine: 0.6, pos: 25 },
    ];
    const byLabel = (l: string) => METHODS.find((m) => m.label === l)!;
    expect(evaluate(de, cands, byLabel("Nur Bildvergleich"))).toMatchObject({ exact: false, top5: true });
    expect(evaluate(de, cands, byLabel("Nur Bildvergleich")).first?.id).toBe(en.id);
    expect(evaluate(de, cands, byLabel("Feinvergleich, 30 Kandidaten"))).toMatchObject({ exact: true, top5: true });
    // Bei nur 20 Kandidaten ist die richtige Karte (Platz 26 im Bildvergleich) gar nicht dabei
    expect(evaluate(de, cands, byLabel("Feinvergleich, 20 Kandidaten"))).toMatchObject({ exact: false, top5: false });
    expect(evaluate(op, cands, byLabel("Feinvergleich, 50 Kandidaten"))).toMatchObject({ exact: false, top5: false });
  });

  it("verteilt Testkarten auf die Spiele, fasst als Tabelle zusammen und listet Verwechslungen", () => {
    const picks = pickTestCards([de, en, op], 4, seededRandom(3));
    expect(picks.filter((p) => p.game === "pokemon")).toHaveLength(2);
    expect(picks.filter((p) => p.game === "onepiece")).toHaveLength(2);
    const outcomes = [
      { game: "pokemon" as const, exact: true, top5: true, first: de },
      { game: "pokemon" as const, exact: false, top5: true, first: en },
      { game: "onepiece" as const, exact: false, top5: false, first: null },
    ];
    const table = report([{ method: METHODS[0], outcomes }]);
    expect(table).toContain("Testbilder: 3");
    expect(table).toContain("| Nur Bildvergleich | 50 % | 100 % | 0 % | 0 % |");
    const list = misses([de, de, op], outcomes);
    expect(list).toContain("- Glurak-ex (de, 151 199/165) → erkannt als Charizard ex (en, 151 199/165)");
    expect(list).toContain("→ erkannt als nichts");
    expect(list.split("\n")).toHaveLength(2);
    const sure = sureReport([de], [[{ item: de, emb: 0.9, fine: 0.7, pos: 0 }, { item: op, emb: 0.5, fine: 0.2, pos: 1 }]]);
    expect(sure).toContain("| 0.5 | 0.05 | 100 % | 100 % |");
  });
});

describe("Feinvergleich", () => {
  const svgCard = (seed: number) => {
    const r = seededRandom(seed);
    const shapes = Array.from({ length: 6 }, () => `<circle cx="${60 + r() * 480}" cy="${110 + r() * 300}" r="${20 + r() * 80}" fill="rgb(${(r() * 255) | 0},${(r() * 255) | 0},${(r() * 255) | 0})"/>`).join("");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="825"><rect width="600" height="825" rx="30" fill="#f2d33c"/><rect x="40" y="90" width="520" height="340" fill="#6aa7d8"/>${shapes}<rect x="40" y="470" width="520" height="240" fill="#fff6c8"/></svg>`;
  };
  const prepare = async (seed: number) => normalizeImage(await sharp(Buffer.from(svgCard(seed))).png().toBuffer());

  it("Feinbild hat 40 × 56 Punkte und übersteht Speichern und Laden", async () => {
    const img = await prepare(1);
    const d = cardDescriptor(await grayOf(img, CARD_GRAY_HEIGHT));
    expect(d).toHaveLength(DESC_W * DESC_H);
    const back = decodeDescriptor(encodeDescriptor(d))!;
    expect(back).toHaveLength(DESC_W * DESC_H);
    // auf Länge 1 gebracht
    expect(back.reduce((s, x) => s + x * x, 0)).toBeCloseTo(1, 3);
    expect(decodeDescriptor("kaputt")).toBeNull();
    expect(standardize([1, 1, 1])).toEqual(new Float32Array([0, 0, 0]));
  });

  it("findet die richtige Karte auf einem verfälschten Foto unter ähnlichen Karten", async () => {
    const imgs = await Promise.all([11, 12, 13, 14, 15, 16].map(prepare));
    const descs = await Promise.all(imgs.map(async (i) => decodeDescriptor(encodeDescriptor(cardDescriptor(await grayOf(i, CARD_GRAY_HEIGHT))))));
    const rand = seededRandom(7);
    for (const target of [0, 3, 5]) {
      const photo = await distortImage(imgs[target], distortion(rand));
      const res = fineCompare(await grayOf(photo, PHOTO_GRAY_HEIGHT), [...descs, null]);
      const scores = res.map((r) => r.score);
      expect(scores.indexOf(Math.max(...scores))).toBe(target);
      expect(res[6].score).toBe(0);
    }
  });
});

describe("Pokémon TCG Pocket (nur im Handyspiel)", () => {
  it("erkennt Pocket-Sets und -Karten, echte Sets nicht", () => {
    expect(["A1", "A2", "A2b", "A4a", "B1", "B1a", "P-A", "P-B"].every(isPocketSet)).toBe(true);
    expect(["sv03.5", "base1", "me01", "swsh9tg", "sv10.5b", "sm12a"].some(isPocketSet)).toBe(false);
    expect(isPocketRef("tcgdex:A2-119")).toBe(true);
    expect(isPocketRef("tcgdex:P-A-007")).toBe(true);
    expect(isPocketRef("tcgdex:sv03.5-199")).toBe(false);
    expect(isPocketRef("optcg:OP01-001")).toBe(false);
  });
});
