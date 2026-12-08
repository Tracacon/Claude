// KI-Kartenscanner: Antwort der KI prüfen und Karte in der Kartendatenbank finden (ohne echtes Internet).
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { parseReading, parseDetail, mergeDetail, matchReading, codeForCardId, readCard, readAndMatch } = await import("@/lib/card-scan");
const { cardmarketSearchUrl } = await import("@/lib/cardmarket");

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

const zobirisDe = { id: "me06", name: "Delta-Herrschaft", cardCount: { official: 103 }, cards: [{ id: "me06-060", localId: "060", name: "Zobiris" }, { id: "me06-061", localId: "061", name: "Zwirrfinst" }] };
const zobirisEn = { id: "me06", name: "Delta Dominion", cardCount: { official: 103 }, cards: [{ id: "me06-060", localId: "060", name: "Sableye" }] };

describe("Antwort der KI", () => {
  it("liest JSON auch mit Text drumherum und bringt Werte in Form", () => {
    expect(
      parseReading('Here you go: {"name":"Zobiris","name_en":"Sableye","language":"DE","set_code":"dlr","number":"060/103"} done'),
    ).toEqual({ name: "Zobiris", name_en: "Sableye", language: "de", set_code: "DLR", number: "060/103" });
  });

  it("macht aus Unsinn null und erkennt andere Schreibweisen der Sprachen", () => {
    expect(parseReading('{"name":"ヤドラン","name_en":"Slowbro","language":"jp","set_code":"<b>","number":"null"}')).toEqual({
      name: "ヤドラン",
      name_en: "Slowbro",
      language: "ja",
      set_code: null,
      number: null,
    });
    expect(parseReading('{"name":"야도킹","language":"zh-TW"}')?.language).toBe("zh");
    expect(parseReading('{"name":"X","language":"klingonisch"}')?.language).toBeNull();
  });

  it("keine Karte oder kaputte Antwort → null", () => {
    expect(parseReading('{"name": null}')).toBeNull();
    expect(parseReading("Das ist keine Karte.")).toBeNull();
    expect(parseReading('{"name": "Zobiris"')).toBeNull();
  });

  it("schickt Foto und Anweisung an die KI und versteht verschiedene Antwortformen", async () => {
    const run = vi.fn(async () => ({ response: { name: "Zobiris", set_code: "DLR", number: "060/103" } }));
    const r = await readCard({ run }, { base64: "QUJD", mime: "image/jpeg" }, "test-model");
    expect(r).toMatchObject({ name: "Zobiris", set_code: "DLR", number: "060/103" });
    const [model, input] = run.mock.calls[0] as unknown as [string, { messages: { content: { type: string; image_url?: { url: string } }[] }[] }];
    expect(model).toBe("test-model");
    expect(input.messages[0].content[1].image_url?.url).toBe("data:image/jpeg;base64,QUJD");
    const run2 = vi.fn(async () => ({ choices: [{ message: { content: '{"name":"Pikachu"}' } }] }));
    expect((await readCard({ run: run2 }, { base64: "", mime: "image/png" }))?.name).toBe("Pikachu");
  });
});

describe("Nahaufnahme des unteren Kartenrands", () => {
  it("liest nur Kürzel und Nummer, Unsinn wird null", () => {
    expect(parseDetail('Hier: {"set_code":"mew","number":"060/165"}')).toEqual({ set_code: "MEW", number: "060/165" });
    expect(parseDetail('{"set_code":null,"number":null}')).toBeNull();
    expect(parseDetail('{"set_code":"<b>","number":"12 34"}')).toBeNull();
    expect(parseDetail("nichts lesbar")).toBeNull();
  });

  it("Nummer aus der Nahaufnahme hat Vorrang, ohne erkannte Karte bleibt es bei nicht erkannt", () => {
    const reading = { name: "Zobiris", name_en: "Sableye", language: "de" as const, set_code: "DLR", number: "068/103" };
    expect(mergeDetail(reading, { set_code: null, number: "060/103" })).toMatchObject({ name: "Zobiris", set_code: "DLR", number: "060/103" });
    expect(mergeDetail(reading, { set_code: "MEW", number: "060/165" })).toMatchObject({ set_code: "MEW", number: "060/165" });
    expect(mergeDetail(reading, { set_code: "MEW", number: null })).toEqual(reading);
    expect(mergeDetail(reading, null)).toEqual(reading);
    expect(mergeDetail(null, { set_code: "MEW", number: "060/165" })).toBeNull();
  });

  it("schickt Karte und Nahaufnahme gleichzeitig an die KI und führt beides zusammen", async () => {
    const run = vi.fn(async (_model: string, input: { messages: { content: { type: string; text?: string }[] }[] }) =>
      input.messages[0].content[0].text?.includes("close-up")
        ? { response: '{"set_code":"DLR","number":"060/103"}' }
        : { response: { name: "Zobiris", set_code: null, number: null } },
    );
    const r = await readCard({ run }, { base64: "QUJD", mime: "image/jpeg" }, "test-model", { base64: "REVG", mime: "image/jpeg" });
    expect(run).toHaveBeenCalledTimes(2);
    expect(r).toMatchObject({ name: "Zobiris", set_code: "DLR", number: "060/103" });
  });

  it("Fehler bei der Nahaufnahme stört das Lesen der Karte nicht", async () => {
    let call = 0;
    const run = vi.fn(async () => {
      call++;
      if (call === 2) throw new Error("KI-Fehler");
      return { response: { name: "Pikachu", set_code: "SVI", number: "001/198" } };
    });
    const r = await readCard({ run }, { base64: "", mime: "image/jpeg" }, "test-model", { base64: "", mime: "image/jpeg" });
    expect(r).toMatchObject({ name: "Pikachu", number: "001/198" });
  });
});

describe("Karte finden", () => {
  it("Set-Kürzel aus der Karten-Kennung", () => {
    expect(codeForCardId("sv03.5-199")).toBe("MEW");
    expect(codeForCardId("me06-060")).toBe("DLR");
    expect(codeForCardId("gibtsnicht-1")).toBeNull();
  });

  it("über Kürzel und Nummer: genau eine Karte mit passendem Namen ist sicher", async () => {
    mockApi({ "/de/sets/me06": zobirisDe, "/en/sets/me06": zobirisEn });
    const m = await matchReading({ name: "Zobiris", name_en: "Sableye", language: "de", set_code: "DLR", number: "060/103" });
    expect(m.sure).toBe(true);
    expect(m.hits).toHaveLength(1);
    expect(m.hits[0]).toMatchObject({ id: "me06-060", name: "Zobiris", name_en: "Sableye", code: "DLR", number: "060/103" });
  });

  it("Name passt nicht zur Nummer → bitte prüfen", async () => {
    mockApi({ "/de/sets/me06": zobirisDe, "/en/sets/me06": zobirisEn });
    const m = await matchReading({ name: "Glurak", name_en: "Charizard", language: "de", set_code: "DLR", number: "060" });
    expect(m.sure).toBe(false);
    expect(m.hits[0].id).toBe("me06-060");
  });

  it("japanische Karte mit Kürzel und Nummer: direkt im japanischen Set gefunden", async () => {
    mockApi({
      "/ja/sets": [{ id: "SV4a", name: "シャイニートレジャーex", cardCount: { official: 190 } }],
      "/ja/sets/SV4a": { id: "SV4a", name: "シャイニートレジャーex", cardCount: { official: 190 }, cards: [{ id: "SV4a-001", localId: "001", name: "ナゾノクサ", image: "https://assets.tcgdex.net/ja/SV/SV4a/001" }] },
    });
    const m = await matchReading({ name: "ナゾノクサ", name_en: "Oddish", language: "ja", set_code: "sv4a", number: "001/190" });
    expect(m.sure).toBe(true);
    expect(m.hits[0]).toMatchObject({ id: "SV4a-001", name: "ナゾノクサ", name_en: "Oddish", set: "シャイニートレジャーex", number: "001/190" });
    expect(m.hits[0].image).toContain("assets.tcgdex.net/ja/SV/SV4a/001");
  });

  it("japanische Karte: Suche über den englischen Namen, nie über die (andere) Nummer", async () => {
    const fetchMock = mockApi({
      "/de/sets": [{ id: "sv01", name: "Karmesin & Purpur", cardCount: { official: 198 } }],
      "/en/sets": [{ id: "sv01", name: "Scarlet & Violet", cardCount: { official: 198 } }],
      "/de/cards": [],
      "/en/cards": [{ id: "sv01-043", localId: "043", name: "Slowbro" }],
      "/de/sets/sv01": { id: "sv01", name: "Karmesin & Purpur", cards: [{ id: "sv01-043", localId: "043", name: "Lahmus" }] },
    });
    const m = await matchReading({ name: "ヤドラン", name_en: "Slowbro", language: "ja", set_code: "SV4A", number: "037/190" });
    expect(m.sure).toBe(false);
    expect(m.hits[0]).toMatchObject({ id: "sv01-043", name: "Lahmus", name_en: "Slowbro", code: "SVI", number: "043/198" });
    const urls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes("localId"))).toBe(false);
    expect(urls.some((u) => u.includes("ヤドラン") || u.includes("%E3%83%A4"))).toBe(false);
  });

  it("Nummer mit Gesamtzahl trennt gleiche Nummern verschiedener Sets (Kürzel falsch gelesen)", async () => {
    mockApi({
      "/de/sets": [{ id: "bw5", name: "Dunkle Erkundungen", cardCount: { official: 108 } }, { id: "swsh10.5", name: "Pokémon GO", cardCount: { official: 78 } }],
      "/en/sets": [],
      "/de/cards": [{ id: "bw5-1", localId: "1", name: "Bisasam" }, { id: "swsh10.5-001", localId: "001", name: "Bisasam" }],
      "/en/cards": [],
    });
    // Zwischengespeicherte Set-Liste aus anderen Tests überspringen
    const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 400 * 86_400_000);
    const m = await matchReading({ name: "Bisasam", name_en: "Bulbasaur", language: "de", set_code: "F", number: "001/078" });
    now.mockRestore();
    expect(m.hits[0].id).toBe("swsh10.5-001");
    expect(m.sure).toBe(true);
  });

  it("nichts gefunden → leere Liste statt Fehler", async () => {
    mockApi({});
    const m = await matchReading({ name: "Unbekannt", name_en: null, language: "de", set_code: "XYZ", number: "1/2" });
    expect(m.hits).toEqual([]);
  });
});

describe("Cardmarket", () => {
  it("Suchlink mit Kartenname in der passenden Sprache", () => {
    expect(cardmarketSearchUrl("Sableye", "de")).toBe("https://www.cardmarket.com/de/Pokemon/Products/Search?searchString=Sableye");
    expect(cardmarketSearchUrl("Glurak ex", "xx")).toBe("https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=Glurak+ex");
  });
});

describe("Lesen und Suchen: ganzes Foto und Nahaufnahme gleichzeitig", () => {
  const img = { base64: "QUJD", mime: "image/jpeg" };
  const isDetail = (input: { messages: { content: { type: string; text?: string }[] }[] }) => input.messages[0].content[0].text?.includes("close-up");

  it("sicher erkannt: beide Bilder gehen gleichzeitig an die KI", async () => {
    mockApi({ "/de/sets/me06": zobirisDe, "/en/sets/me06": zobirisEn });
    const run = vi.fn(async () => ({ response: { name: "Zobiris", name_en: "Sableye", language: "de", set_code: "DLR", number: "060/103" } }));
    const m = await readAndMatch({ run }, img, "test-model", img);
    expect(run).toHaveBeenCalledTimes(2);
    expect(m?.sure).toBe(true);
  });

  it("Nummer falsch gelesen: Nahaufnahme korrigiert sie", async () => {
    mockApi({ "/de/sets/me06": zobirisDe, "/en/sets/me06": zobirisEn });
    const run = vi.fn(async (_m: string, input: { messages: { content: { type: string; text?: string }[] }[] }) =>
      isDetail(input)
        ? { response: '{"set_code":"DLR","number":"060/103"}' }
        : { response: { name: "Zobiris", name_en: "Sableye", language: "de", set_code: "DLR", number: "068/103" } },
    );
    const m = await readAndMatch({ run }, img, "test-model", img);
    expect(run).toHaveBeenCalledTimes(2);
    expect(m?.sure).toBe(true);
    expect(m?.hits[0].id).toBe("me06-060");
  });

  it("keine Karte auf dem Foto: null", async () => {
    const run = vi.fn(async () => ({ response: "{}" }));
    expect(await readAndMatch({ run }, img, "test-model", img)).toBeNull();
  });

  it("Fehler bei der Nahaufnahme: Ergebnis vom ganzen Foto bleibt", async () => {
    mockApi({ "/de/sets/me06": zobirisDe, "/en/sets/me06": zobirisEn });
    const run = vi.fn(async (_m: string, input: { messages: { content: { type: string; text?: string }[] }[] }) => {
      if (isDetail(input)) throw new Error("KI-Fehler");
      return { response: { name: "Glurak", name_en: "Charizard", language: "de", set_code: "DLR", number: "060/103" } };
    });
    const m = await readAndMatch({ run }, img, "test-model", img);
    expect(m?.reading.name).toBe("Glurak");
    expect(m?.sure).toBe(false);
  });
});
