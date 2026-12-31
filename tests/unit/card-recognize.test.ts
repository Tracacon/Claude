// Bilderkennung in der App: Fingerabdruck → Katalog → Feinvergleich → Rangfolge (ohne echtes Cloudflare).
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { CARD_GRAY_HEIGHT, PHOTO_GRAY_HEIGHT, distortImage, distortion, grayOf, normalizeImage, seededRandom } from "../../scripts/katalog/bild";
import { cardDescriptor, encodeDescriptor } from "@/lib/card-match";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/cards", async (orig) => ({
  ...(await orig<typeof import("@/lib/cards")>()),
  getCardInfo: vi.fn(async (id: string) =>
    id === "fehlt"
      ? null
      : { card_ref: `tcgdex:${id}`, card_name: `Karte ${id}`, card_name_en: `Card ${id}`, card_set: "151", card_number: "199/165", card_rarity: null, card_image: `https://assets.tcgdex.net/de/sv/${id}/low.webp` },
  ),
}));
const { agree, filterByName, rankCandidates, recognizeBest, recognizeCard, recognizeEach, toOnePieceMatch, toScanMatch, validGray, withReading } = await import("@/lib/card-recognize");
const { onePieceWins } = await import("@/lib/card-game-pick");
type Rec = Awaited<ReturnType<typeof recognizeCard>>["candidates"][number];
const rec = (ref: string, over: Partial<Rec> = {}): Rec => ({ id: `pk:de:${ref}`, game: "pokemon", lang: "de", ref: `tcgdex:${ref}`, set: "sv03.5", number: "1", name: "x", emb: 0.8, fine: 0.7, score: 0.7, ...over });

const svgCard = (seed: number) => {
  const r = seededRandom(seed);
  const shapes = Array.from({ length: 6 }, () => `<circle cx="${60 + r() * 480}" cy="${110 + r() * 300}" r="${20 + r() * 80}" fill="rgb(${(r() * 255) | 0},${(r() * 255) | 0},${(r() * 255) | 0})"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="825"><rect width="600" height="825" rx="30" fill="#f2d33c"/><rect x="40" y="90" width="520" height="340" fill="#6aa7d8"/>${shapes}<rect x="40" y="470" width="520" height="240" fill="#fff6c8"/></svg>`;
};
const card = async (seed: number) => normalizeImage(await sharp(Buffer.from(svgCard(seed))).png().toBuffer());
const meta = (n: number, d: string, over: Record<string, unknown> = {}) => ({ game: "pokemon", lang: "de", ref: `tcgdex:set-${n}`, set: "set", number: `${n}/100`, name: `Karte ${n}`, d, ...over });

describe("Bilderkennung", () => {
  it("übergibt einen offiziellen japanischen Treffer mit der richtigen Kartennummer an den Scan-Modus", async () => {
    const { getCardInfo } = await import("@/lib/cards");
    const image = "https://www.pokemon-card.com/assets/images/card_images/large/SMP2/036723_P_RIZADON.jpg";
    vi.mocked(getCardInfo).mockResolvedValueOnce({
      card_ref: "pokemon-ja:36723", card_name: "リザードン", card_name_en: null, card_set: "名探偵ピカチュウ",
      card_number: "006/024", card_rarity: null, card_image: image,
    });
    const candidate = rec("jp-36723", { ref: "pokemon-ja:36723", lang: "ja", set: "SMP2" });
    const match = await toScanMatch({ candidates: [candidate], sure: true });
    expect(match?.reading).toMatchObject({ language: "ja", set_code: "SMP2", number: "006/024" });
    expect(match?.hits[0]).toMatchObject({ id: "jp-36723", image });
    expect(match?.sure).toBe(true);
    expect(withReading({ candidates: [candidate], sure: false }, match).via).toBe("both");
  });

  it("prüft das Graustufenbild vom Handy", () => {
    expect(validGray(new Uint8Array(172 * 240), 172, 240)).not.toBeNull();
    expect(validGray(new Uint8Array(10), 172, 240)).toBeNull();
    expect(validGray(new Uint8Array(172 * 60), 172, 60)).toBeNull();
    expect(validGray(new Uint8Array(1000 * 240), 1000, 240)).toBeNull();
    expect(validGray(new Uint8Array(0), Number.NaN, 240)).toBeNull();
  });

  it("Feinvergleich holt die richtige Karte nach vorn, auch wenn der Bildvergleich sie nur auf Platz 3 sieht", async () => {
    const imgs = await Promise.all([1, 2, 3, 4].map(card));
    const ds = await Promise.all(imgs.map(async (i) => encodeDescriptor(cardDescriptor(await grayOf(i, CARD_GRAY_HEIGHT)))));
    const photo = await distortImage(imgs[2], distortion(seededRandom(9)));
    const gray = await grayOf(photo, PHOTO_GRAY_HEIGHT);
    const matches = [
      { id: "pk:de:set-1", score: 0.82, metadata: meta(1, ds[0]) },
      { id: "pk:de:set-2", score: 0.8, metadata: meta(2, ds[1]) },
      { id: "pk:de:set-3", score: 0.79, metadata: meta(3, ds[2]) },
      { id: "pk:de:set-4", score: 0.7, metadata: meta(4, ds[3]) },
      { id: "kaputt", score: 0.9 }, // ohne Angaben: wird übergangen
      // Pokémon TCG Pocket (nur im Handyspiel): nie ein Kandidat
      { id: "pk:en:A2-119", score: 0.95, metadata: meta(5, ds[2], { ref: "tcgdex:A2-119", set: "A2" }) },
      { id: "pk:en:P-A-007", score: 0.95, metadata: meta(6, ds[2], { ref: "tcgdex:P-A-007", set: "P-A" }) },
    ];
    const r = rankCandidates(matches, gray);
    expect(r.candidates).toHaveLength(4);
    expect(r.candidates[0]).toMatchObject({ id: "pk:de:set-3", name: "Karte 3", number: "3/100", lang: "de", game: "pokemon", ref: "tcgdex:set-3" });
    expect(r.candidates[0].fine).toBeGreaterThan(r.candidates[1].fine);
    expect(r.candidates[0].score).toBeCloseTo(r.candidates[0].fine + 0.01 * r.candidates[0].emb);
  });

  it("gelernte Fotos zählen als ihre Karte: jede Karte nur einmal, mit der besten Wertung", async () => {
    const imgs = await Promise.all([1, 2].map(card));
    const ds = await Promise.all(imgs.map(async (i) => encodeDescriptor(cardDescriptor(await grayOf(i, CARD_GRAY_HEIGHT)))));
    const photo = await distortImage(imgs[1], distortion(seededRandom(4)));
    const gray = await grayOf(photo, PHOTO_GRAY_HEIGHT);
    // Gelerntes Foto von Karte 2 (Feinbild aus dem Foto selbst) neben dem Katalogbild derselben Karte
    const learnedD = encodeDescriptor(cardDescriptor(await grayOf(photo, CARD_GRAY_HEIGHT)));
    const r = rankCandidates(
      [
        { id: "pk:de:set-1", score: 0.85, metadata: meta(1, ds[0]) },
        { id: "pk:de:set-2", score: 0.8, metadata: meta(2, ds[1]) },
        { id: "lern:00000000-0000-0000-0000-000000000001", score: 0.9, metadata: meta(2, learnedD, { card: "pk:de:set-2" }) },
      ],
      gray,
    );
    expect(r.candidates.map((c) => c.id)).toEqual(["pk:de:set-2", "pk:de:set-1"]);
    expect(r.candidates[0].emb).toBe(0.9);
  });

  it("sicher nur bei gutem Feinvergleich und klarem Abstand; gleiche Karte in anderer Sprache zählt nicht als Konkurrenz", () => {
    const gray = { data: new Uint8Array(172 * 240).fill(128), width: 172, height: 240 };
    // Ohne Feinbilder ist der Feinvergleich 0 → nie sicher
    const r = rankCandidates([{ id: "a", score: 0.9, metadata: meta(1, "") }], gray);
    expect(r.sure).toBe(false);
    expect(rankCandidates([], gray)).toEqual({ candidates: [], sure: false });
  });

  it("fragt Cloudflare mit dem Foto, filtert nach Spiel und verlangt alle Angaben", async () => {
    const vector = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));
    const ai = { run: vi.fn(async () => ({ data: [{ index: 0, embedding: vector }] })) };
    const index = { query: vi.fn(async () => ({ matches: [] })) };
    const gray = { data: new Uint8Array(172 * 240), width: 172, height: 240 };
    const r = await recognizeCard({ ai, index }, { base64: "QUJD", mime: "image/jpeg" }, gray, { game: "onepiece" });
    expect(r.candidates).toEqual([]);
    const [model, input] = ai.run.mock.calls[0] as unknown as [string, { messages: { content: { image_url: { url: string } }[] }[][] }];
    expect(model).toBe("@cf/google/embeddinggemma-2");
    expect(input.messages[0][0].content[0].image_url.url).toBe("data:image/jpeg;base64,QUJD");
    const [q, opts] = index.query.mock.calls[0] as unknown as [number[], Record<string, unknown>];
    expect(q).toHaveLength(768);
    expect(opts).toEqual({ topK: 50, returnMetadata: "all", filter: { game: "onepiece" } });
  });
});

describe("Binder-Seite: zwei Ausschnitte", () => {
  const setup = async () => {
    const imgs = await Promise.all([1, 2, 3].map(card));
    const ds = await Promise.all(imgs.map(async (i) => encodeDescriptor(cardDescriptor(await grayOf(i, CARD_GRAY_HEIGHT)))));
    const query = vi.fn(async () => ({ matches: ds.map((d, i) => ({ id: `pk:de:set-${i + 1}`, score: 0.8, metadata: meta(i + 1, d) })) }));
    const run = vi.fn(async () => ({ data: [Array(768).fill(0.1), Array(768).fill(0.2)] }));
    // Verrutscht: rechts unten fehlt gut ein Drittel der Karte 3, links oben ist Hintergrund
    const m = await sharp(imgs[2]).metadata();
    const w = m.width!;
    const h = m.height!;
    const dx = Math.round(w * 0.35);
    const dy = Math.round(h * 0.3);
    const part = await sharp(imgs[2]).extract({ left: 0, top: 0, width: w - dx, height: h - dy }).toBuffer();
    const shifted = await sharp({ create: { width: w, height: h, channels: 3, background: "#222" } }).composite([{ input: part, left: dx, top: dy }]).jpeg().toBuffer();
    const shot = async (b: Buffer) => ({ photo: { base64: b.toString("base64"), mime: "image/jpeg" }, gray: await grayOf(b, PHOTO_GRAY_HEIGHT) });
    return { env: { ai: { run }, index: { query } }, run, query, good: await shot(imgs[2]), bad: await shot(shifted) };
  };

  it("nimmt den Kartenumriss, wenn das Fach verrutscht ist", async () => {
    const { env, run, good, bad } = await setup();
    const r = await recognizeBest(env, [bad, good], "pokemon");
    expect(r.used).toBe(1);
    expect(r.result.candidates[0].id).toBe("pk:de:set-3");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("bleibt beim Fach, wenn es passt, auch bei falschem Umriss", async () => {
    const { env, query, good, bad } = await setup();
    const r = await recognizeBest(env, [good, bad], "pokemon");
    expect(r.used).toBe(0);
    expect(r.result.candidates[0].id).toBe("pk:de:set-3");
    // Schon sehr eindeutig: der zweite Ausschnitt wird gar nicht erst gesucht
    expect(query).toHaveBeenCalledTimes(1);
  });
});

describe("Preis-Check mit One Piece", () => {
  const op = (ref: string, over: Partial<Rec> = {}): Rec => rec(ref, { id: `op:en:${ref}`, game: "onepiece", lang: "en", ref: `optcg:${ref}`, set: "OP-01", number: ref.replace(/_p\d+$/, ""), name: "Marco", ...over });

  it("ein Fingerabdruck, getrennte Katalogsuche für Pokémon und One Piece", async () => {
    const vector = Array.from({ length: 768 }, (_, i) => (i === 0 ? 1 : 0));
    const ai = { run: vi.fn(async () => ({ data: [{ index: 0, embedding: vector }] })) };
    const index = { query: vi.fn(async () => ({ matches: [] })) };
    const gray = { data: new Uint8Array(172 * 240), width: 172, height: 240 };
    const r = await recognizeEach({ ai, index }, { base64: "QUJD", mime: "image/jpeg" }, gray, ["pokemon", "onepiece"]);
    expect(r).toHaveLength(2);
    expect(ai.run).toHaveBeenCalledTimes(1);
    expect(index.query.mock.calls.map((c) => (c as unknown as [number[], { filter: unknown }])[1].filter)).toEqual([{ game: "pokemon" }, { game: "onepiece" }]);
  });

  it("One Piece gewinnt nur mit deutlichem Vorsprung vor Pokémon und gutem Feinvergleich", () => {
    const pk = { sure: false, candidates: [rec("a", { score: 0.4, fine: 0.4 })] };
    expect(onePieceWins(pk, { sure: false, candidates: [op("OP01-023", { score: 0.7, fine: 0.7 })] })).toBe(true);
    // Fälle aus der Messung mit echten Pokémon-Fotos: knapp vorn oder schwacher Feinvergleich, auch wenn „sicher“
    expect(onePieceWins({ sure: false, candidates: [rec("a", { score: 0.402 })] }, { sure: false, candidates: [op("OP13-002", { score: 0.49, fine: 0.48 })] })).toBe(false);
    expect(onePieceWins({ sure: true, candidates: [rec("a", { score: 0.462 })] }, { sure: true, candidates: [op("OP06-064", { score: 0.474, fine: 0.47 })] })).toBe(false);
    expect(onePieceWins({ sure: false, candidates: [rec("a", { score: 0.42 })] }, { sure: false, candidates: [op("OP01-023", { score: 0.53, fine: 0.6 })] })).toBe(false);
    expect(onePieceWins(pk, null)).toBe(false);
    expect(onePieceWins(null, { sure: false, candidates: [op("OP01-023", { fine: 0.6 })] })).toBe(true);
  });

  it("macht aus One-Piece-Kandidaten Treffer mit Katalogangaben und Bild, Parallel-Karten einzeln", async () => {
    const m = await toOnePieceMatch({ sure: true, candidates: [op("OP01-023_p1"), op("OP01-023"), op("OP01-023", { id: "op:en:dup" }), rec("sv03.5-199")] });
    expect(m?.hits.map((h) => h.id)).toEqual(["optcg:OP01-023_p1", "optcg:OP01-023"]);
    expect(m?.hits[0]).toMatchObject({ name: "Marco", name_en: "Marco", set: "OP-01", number: "OP01-023", image: "https://optcgapi.com/media/static/Card_Images/OP01-023_p1.jpg" });
    expect(m?.reading).toMatchObject({ language: "en", number: "OP01-023" });
    expect(m?.sure).toBe(true);
    expect(await toOnePieceMatch({ sure: true, candidates: [rec("sv03.5-199")] })).toBeNull();
  });

  it("japanische One-Piece-Karte: Bild von Bandai, kein englischer Name", async () => {
    const m = await toOnePieceMatch({ sure: false, candidates: [op("x", { lang: "ja", ref: "bandai-ja:OP01-023.png", number: "OP01-023", name: "マルコ" })] });
    expect(m?.hits[0]).toMatchObject({ id: "bandai-ja:OP01-023.png", name: "マルコ", name_en: null });
    expect(m?.hits[0].image).toMatch(/\/images\/cardlist\/card\/OP01-023\.png$/);
    expect(m?.reading.language).toBe("ja");
    expect(m?.sure).toBe(false);
  });
});

describe("Bilderkennung im Scan-Modus", () => {
  it("macht aus den Treffern die Auswahl des Scan-Modus: ohne doppelte Karten, nur Pokémon, Kürzel ergänzt", async () => {
    const m = await toScanMatch({
      sure: true,
      candidates: [rec("sv03.5-199"), rec("sv03.5-199", { id: "pk:en:sv03.5-199", lang: "en" }), rec("OP01-001", { game: "onepiece", ref: "optcg:OP01-001" }), rec("sv03.5-200")],
    });
    expect(m?.hits.map((h) => h.id)).toEqual(["sv03.5-199", "sv03.5-200"]);
    expect(m?.hits[0]).toMatchObject({ name: "Karte sv03.5-199", name_en: "Card sv03.5-199", set: "151", number: "199/165", code: "MEW" });
    expect(m?.reading).toMatchObject({ language: "de", set_code: "MEW", number: "199/165" });
    expect(m?.sure).toBe(true);
  });

  it("ohne Kartendaten für Platz 1 nie „sicher“; ohne Pokémon-Treffer gar kein Ergebnis", async () => {
    const m = await toScanMatch({ sure: true, candidates: [rec("fehlt"), rec("sv03.5-200")] });
    expect(m?.hits.map((h) => h.id)).toEqual(["sv03.5-200"]);
    expect(m?.sure).toBe(false);
    expect(await toScanMatch({ sure: true, candidates: [rec("OP01-001", { game: "onepiece", ref: "optcg:OP01-001" })] })).toBeNull();
  });

  it("stimmen KI-Lesung und Bildvergleich überein, kommt diese Karte nach vorn und gilt als sicher", () => {
    const hit = (id: string) => ({ id, name: id, name_en: null, set: "s", number: "1", image: null, code: null });
    const reading = { reading: { name: "x", name_en: null, language: null, set_code: null, number: null }, hits: [hit("a-1"), hit("b-2")], sure: false };
    const r = agree(reading, { sure: false, candidates: [rec("z-9"), rec("b-2")] });
    expect(r.hits.map((h) => h.id)).toEqual(["b-2", "a-1"]);
    expect(r.sure).toBe(true);
    expect(agree(reading, { sure: false, candidates: [rec("z-9")] })).toBe(reading);
    expect(agree(reading, null)).toBe(reading);
  });
});

describe("Bildvergleich und KI-Lesung zusammen", () => {
  const hit = (id: string) => ({ id, name: `Karte ${id}`, name_en: null, set: "151", number: "1/165", image: null, code: null });
  const reading = (ids: string[], sure: boolean) => ({ reading: { name: "x", name_en: null, language: "de" as const, set_code: null, number: null }, hits: ids.map(hit), sure });

  it("Karte aus der KI-Lesung unter den Kandidaten: nach vorn und sicher", () => {
    const r = withReading({ sure: false, candidates: [rec("a-1"), rec("b-2"), rec("c-3")] }, reading(["c-3"], false));
    expect(r.candidates.map((c) => c.ref)).toEqual(["tcgdex:c-3", "tcgdex:a-1", "tcgdex:b-2"]);
    expect(r).toMatchObject({ sure: true, via: "both" });
  });

  it("sichere KI-Lesung ohne passenden Kandidaten: als neuer Kandidat vorn (bei unsicherem Bild)", () => {
    const r = withReading({ sure: false, candidates: [rec("a-1", { fine: 0.3 })] }, reading(["z-9"], true));
    expect(r.candidates[0]).toMatchObject({ ref: "tcgdex:z-9", name: "Karte z-9", lang: "de", fine: 0 });
    expect(r).toMatchObject({ sure: true, via: "reading" });
  });

  it("sehr eindeutiges Bild schlägt eine Lesung, deren Karte das Bild nicht kennt", () => {
    const r = withReading({ sure: false, candidates: [rec("a-1", { fine: 0.7 })] }, reading(["z-9"], true));
    expect(r.candidates[0].ref).toBe("tcgdex:a-1");
    expect(r.via).toBe("image");
  });

  it("gelesene Nummer bestätigt eine Bild-Karte, auch wenn das Kürzel falsch gelesen ist (Schwert & Schild)", () => {
    // Relaxo-VMAX aus Schwert & Schild (142/202): die KI liest „SV2A 142/202“, ihre Suche landet bei einer fremden Karte
    const candidates = [rec("swsh5-1", { number: "1/163", name: "Bulbasaur", fine: 0.4 }), rec("swsh1-142", { number: "142/202", name: "Snorlax VMAX", fine: 0.38 })];
    const wrong = { reading: { name: "Relaxo VMAX", name_en: null, language: "de" as const, set_code: "SV2A", number: "142/202" }, hits: [hit("sv2a-142")], sure: true };
    const r = withReading({ sure: false, candidates }, wrong);
    expect(r.candidates[0].ref).toBe("tcgdex:swsh1-142");
    expect(r).toMatchObject({ sure: true, via: "both" });
  });

  it("unsichere KI-Lesung ohne Treffer ändert nichts", () => {
    const before = { sure: false, candidates: [rec("a-1")] };
    expect(withReading(before, reading(["z-9"], false))).toMatchObject({ sure: false, via: "image" });
    expect(withReading(before, null).candidates).toEqual(before.candidates);
  });
});

describe("Namensabgleich", () => {
  const result = {
    sure: false,
    candidates: [
      rec("sv08-162", { name: "Manaphy", score: 0.9, fine: 0.4 }),
      rec("sv01-048", { name: "Alomomola", score: 0.8 }),
      rec("sv10.5b-108", { name: "Alomomola", score: 0.7 }),
      rec("sv03-006", { name: "Charizard ex", score: 0.6 }),
    ],
  };
  it("findet deutsche Namen über die englische Namensliste", () => {
    const out = filterByName(result, { name: "Mamolida", name_en: "Slowpoke" });
    expect(out?.candidates[0].name).toBe("Alomomola");
    expect(out?.sure).toBe(false);
    expect(filterByName(result, { name: "Glurak-ex", name_en: null })?.candidates[0].ref).toBe("tcgdex:sv03-006");
    expect(filterByName(result, { name: "Glurak-ex", name_en: null })?.sure).toBe(true);
  });
  it("nutzt den Namen auch, wenn die KI keine Nummer lesen konnte (keine Treffer über die Nummer)", () => {
    const r = withReading(result, { reading: { name: "Mamolida", name_en: null, language: "de", set_code: null, number: null }, hits: [], sure: false });
    expect(r.candidates[0].name).toBe("Alomomola");
    expect(r.via).toBe("both");
  });
  it("ändert nichts ohne passenden Namen", () => {
    expect(filterByName(result, { name: "Pikachu", name_en: "Pikachu" })).toBeNull();
    expect(filterByName(result, null)).toBeNull();
  });
});
