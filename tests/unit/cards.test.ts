// Kartensuche: Eingabe zerlegen und Treffer aus der Kartendatenbank zusammenführen (ohne echtes Internet).
import { extraCardImage, largeCardImage } from "../../src/lib/card-image-fallback";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { parseCardQuery, searchCards, searchJapanese, getCardImageIn, getCardInfo } = await import("@/lib/cards");

const sets = [
  { id: "base1", name: "Base", cardCount: { official: 102 } },
  { id: "sv03.5", name: "151", cardCount: { official: 165 } },
  { id: "sv08", name: "Stürmische Funken", cardCount: { official: 191 } },
];

function mockApi(routes: Record<string, unknown>) {
  const fetchMock = vi.fn(async (url: string) => {
    const path = url.replace("https://api.tcgdex.net/v2", "");
    const key = Object.keys(routes).find((k) => path === k || path.startsWith(`${k}?`));
    if (!key) return new Response("[]", { status: 200 });
    return new Response(JSON.stringify(routes[key]), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("Eingabe zerlegen", () => {
  it("trennt Name und Nummer", () => {
    expect(parseCardQuery("Glurak ex 199/165")).toEqual({ name: "Glurak ex", number: "199", total: 165 });
    expect(parseCardQuery("Glurak 199")).toEqual({ name: "Glurak", number: "199", total: null });
    expect(parseCardQuery("199/165")).toEqual({ name: "", number: "199", total: 165 });
    expect(parseCardQuery("Pikachu")).toEqual({ name: "Pikachu", number: null, total: null });
  });
});

describe("Kartensuche", () => {
  it("findet eine japanische Karte mit dem offiziellen Bild auch ohne TCGdex", async () => {
    const fetchMock = mockApi({});
    const image = "https://www.pokemon-card.com/assets/images/card_images/large/SMP2/036723_P_RIZADON.jpg";
    const [hit] = await searchJapanese("smp2", "6/24");
    expect(hit).toMatchObject({ id: "jp-36723", name: "リザードン", number: "006/024", image });
    expect(await getCardImageIn("ja", hit.id)).toBe(image);
    expect(await getCardInfo(hit.id)).toMatchObject({ card_ref: "pokemon-ja:36723", card_image: image });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("führt deutsche und englische Treffer zusammen, neueste Sets zuerst", async () => {
    mockApi({
      "/de/sets": sets,
      "/en/sets": sets,
      "/de/cards": [
        { id: "base1-4", localId: "4", name: "Glurak", image: "https://assets.tcgdex.net/de/base/base1/4" },
        { id: "sv03.5-199", localId: "199", name: "Glurak-ex", image: "https://assets.tcgdex.net/de/sv/sv03.5/199" },
      ],
      "/en/cards": [
        { id: "sv03.5-199", localId: "199", name: "Charizard ex" },
        { id: "base1-4", localId: "4", name: "Charizard" },
      ],
    });
    const hits = await searchCards("glurak");
    expect(hits.map((h) => h.id)).toEqual(["sv03.5-199", "base1-4"]);
    expect(hits[0]).toMatchObject({ name: "Glurak-ex", name_en: "Charizard ex", set: "151", number: "199/165", image: "https://assets.tcgdex.net/de/sv/sv03.5/199/low.webp" });
  });

  it("findet über die Nummer allein die Karte im passenden Set", async () => {
    const fetchMock = mockApi({
      "/de/sets": sets,
      "/en/sets": sets,
      "/de/cards": [
        { id: "sv03.5-199", localId: "199", name: "Glurak-ex" },
        { id: "sv08-199", localId: "199", name: "Anderes" },
      ],
    });
    const hits = await searchCards("199/165");
    expect(hits.map((h) => h.id)).toEqual(["sv03.5-199"]);
    expect(String(fetchMock.mock.calls.find((c) => String(c[0]).includes("/de/cards"))?.[0])).toContain("localId=eq%3A199");
  });

  it("sucht kurze Nummern in allen Schreibweisen (5, 05, 005)", async () => {
    const fetchMock = mockApi({ "/de/sets": sets, "/en/sets": sets });
    await searchCards("Pikachu 5");
    const url = decodeURIComponent(String(fetchMock.mock.calls.find((c) => String(c[0]).includes("/de/cards"))?.[0]));
    expect(url).toContain("name=Pikachu");
    expect(url).toContain("localId=eq:5|05|005|0005");
  });

  it("schickt immer mehrere Schreibweisen der Nummer (TCGdex findet mit nur einem Wert nichts)", async () => {
    const { numberVariants } = await import("@/lib/cards");
    for (const n of ["199", "5", "1000", "SWSH020", "tg05"]) expect(numberVariants(n).length).toBeGreaterThan(1);
  });

  it("zeigt bei englischer Suche den deutschen Namen aus dem deutschen Set", async () => {
    mockApi({
      "/de/sets": sets,
      "/en/sets": sets,
      "/de/cards": [],
      "/en/cards": [{ id: "sv08-199", localId: "199", name: "Charizard ex", image: "https://assets.tcgdex.net/en/sv/sv08/199" }],
      "/de/sets/sv08": { id: "sv08", name: "Stürmische Funken", cards: [{ id: "sv08-199", localId: "199", name: "Glurak-ex", image: "https://assets.tcgdex.net/de/sv/sv08/199" }] },
    });
    const hits = await searchCards("charizard");
    expect(hits).toEqual([
      { id: "sv08-199", name: "Glurak-ex", name_en: "Charizard ex", set: "Stürmische Funken", number: "199/191", image: "https://assets.tcgdex.net/de/sv/sv08/199/low.webp" },
    ]);
  });

  it("sucht nicht bei zu kurzer Eingabe", async () => {
    const fetchMock = mockApi({});
    expect(await searchCards("g")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("holt die Kartendaten zum Speichern", async () => {
    mockApi({
      "/de/cards/sv03.5-199": { id: "sv03.5-199", localId: "199", name: "Glurak-ex", rarity: "Special Illustration Rare", image: "https://assets.tcgdex.net/de/sv/sv03.5/199", set: { id: "sv03.5", name: "151", cardCount: { official: 165 } } },
      "/en/cards/sv03.5-199": { id: "sv03.5-199", localId: "199", name: "Charizard ex", set: { id: "sv03.5", name: "151" } },
    });
    expect(await getCardInfo("sv03.5-199")).toEqual({
      card_ref: "tcgdex:sv03.5-199",
      card_name: "Glurak-ex",
      card_name_en: "Charizard ex",
      card_set: "151",
      card_number: "199/165",
      card_rarity: "Special Illustration Rare",
      card_image: "https://assets.tcgdex.net/de/sv/sv03.5/199/low.webp",
    });
    expect(await getCardInfo("../etc")).toBeNull();
  });

  it("nimmt ohne deutsches Bild das englische, sonst eine andere Quelle", async () => {
    mockApi({
      "/de/cards/base1-4": { id: "base1-4", localId: "4", name: "Glurak", set: { id: "base1", name: "Grundset" } },
      "/en/cards/base1-4": { id: "base1-4", localId: "4", name: "Charizard", image: "https://assets.tcgdex.net/en/base/base1/4", set: { id: "base1", name: "Base Set" } },
      "/de/cards/30th-c-005": { id: "30th-c-005", localId: "005", name: "Misty", set: { id: "30th-c", name: "30 Jahre: Klassische Sammlung" } },
      "/en/cards/30th-c-005": { id: "30th-c-005", localId: "005", name: "Misty", set: { id: "30th-c", name: "Classic Collection" } },
    });
    expect((await getCardInfo("base1-4"))?.card_image).toBe("https://assets.tcgdex.net/en/base/base1/4/low.webp");
    expect(await getCardImageIn("de", "base1-4")).toBe("https://assets.tcgdex.net/en/base/base1/4/low.webp");
    expect((await getCardInfo("30th-c-005"))?.card_image).toBe("https://images.scrydex.com/pokemon/me55c-18/small");
    expect(await getCardImageIn("de", "30th-c-005")).toBe("https://images.scrydex.com/pokemon/me55c-18/small");
  });

  it("macht aus dem kleinen Bild jeder Quelle das große", () => {
    expect(largeCardImage("https://assets.tcgdex.net/de/sv/sv08/199/low.webp")).toBe("https://assets.tcgdex.net/de/sv/sv08/199/high.webp");
    expect(largeCardImage("https://images.scrydex.com/pokemon/me55c-18/small")).toBe("https://images.scrydex.com/pokemon/me55c-18/large");
    expect(largeCardImage(extraCardImage("mep-001")!)).toMatch(/_LG\.png$/);
    expect(largeCardImage("https://images.pokemontcg.io/swsh9tg/TG01.png")).toBe("https://images.pokemontcg.io/swsh9tg/TG01_hires.png");
    expect(extraCardImage("toString")).toBeNull();
  });
});
