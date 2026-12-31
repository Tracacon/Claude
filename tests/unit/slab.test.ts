// Slabs im Preis-Check: Etikett prüfen, mit der Kartenerkennung abgleichen, Links und Verhandlungshilfe.
import { hasMarket, marketFits, marketFromCardLadder, marketFromPsa, middlePrice } from "@/lib/slab-market";
import { describe, expect, it } from "vitest";
import { applyLabel, certUrl, cleanCert, cleanGrade, ebaySoldUrl, gradesFor, haggle, hitsForCert, joinSides, labelArea, parseCardAndGrade, parseLabel, priceChartingUrl, slabFromPsa, slabFromQr, textShare, type Slab } from "@/lib/slab";

const slab = (x: Partial<Slab> = {}): Slab => ({ company: "PSA", grade: "10", cert: "12345678", name: "CHARIZARD EX", number: "199", language: null, ...x });

describe("Etikett", () => {
  it("bringt die Antwort der KI in Form", () => {
    expect(parseLabel('ok {"company":"psa","grade":"GEM MT 10","cert":"1234 5678","name":"Charizard ex","number":"#199","language":"JA"}'))
      .toEqual({ company: "PSA", grade: "10", cert: "12345678", name: "Charizard ex", number: "199", language: "ja" });
    expect(parseLabel('{"company":"Beckett","grade":9.5,"cert":null,"name":"Umbreon"}')).toMatchObject({ company: "BGS", grade: "9.5", cert: null });
  });

  it("ohne klares Etikett bleibt es beim normalen Preis-Check", () => {
    for (const a of ['{"company":null}', '{"company":"Pokémon","grade":10}', '{"company":"PSA"}', '{"company":"PSA","grade":"10"}', '{"company":"PSA","name":"Mew"}', "nichts", '{"company":'])
      expect(parseLabel(a)).toBeNull();
  });

  it("prüft Note und Nummer", () => {
    expect([cleanGrade("9,5"), cleanGrade("10.0"), cleanGrade("11"), cleanGrade("9.7"), cleanGrade("110"), cleanGrade(null)]).toEqual(["9.5", "10", null, null, null, null]);
    expect([cleanCert("12-345 678"), cleanCert("K9517374"), cleanCert("12"), cleanCert("<script>12345")]).toEqual(["12345678", "K9517374", null, null]);
    expect(gradesFor("PSA", "1.5")).toContain("1.5");
    expect(gradesFor("CGC", "9.5")).toHaveLength(10);
  });
});

describe("Echte Etiketten und QR-Codes (Fotos vom 31.12.)", () => {
  const read = (o: object) => parseLabel(JSON.stringify({ company: "PSA", grade: "10", cert: "81234567", ...o }))!;
  it("lässt die Art der Folie weg, aber keine Namen mit Bindestrich", () => {
    expect(read({ name: "SNORLAX-HOLO" }).name).toBe("SNORLAX");
    expect(read({ name: "CHARIZARD-REV.FOIL" }).name).toBe("CHARIZARD");
    expect(read({ name: "HO-OH" }).name).toBe("HO-OH");
    expect(read({ name: "PORYGON-Z" }).name).toBe("PORYGON-Z");
  });
  it("versteht abgeschriebene Sprachen", () => {
    expect(["JPN.", "JP", "Japanese", "S. Chinese", "DE", "German", "Klingonisch", null].map((language) => read({ language }).language)).toEqual(["ja", "ja", "ja", "zh", "de", "de", null, null]);
  });
  it("liest den QR-Code der Rückseite", () => {
    expect(slabFromQr("https://www.psacard.com/cert/81234567/")).toMatchObject({ company: "PSA", cert: "81234567", grade: null });
    expect(slabFromQr("https://www.cgccards.com/certlookup/4089466001/9_5/")).toMatchObject({ company: "CGC", cert: "4089466001", grade: "9.5" });
    expect(slabFromQr("https://www.cgccards.com/certlookup/4089466001/10_0/")?.grade).toBe("10");
  });
  it("lässt andere QR-Codes in Ruhe", () => {
    for (const x of ["", "81234567", "https://psacard.com.example.org/cert/81234567", "https://www.psacard.com/pop/81234567", "javascript:alert(1)", "https://www.psacard.com/cert/"]) expect(slabFromQr(x)).toBeNull();
  });
});

describe("Abgleich mit der Kartenerkennung", () => {
  const hit = (id: string, name: string, number: string, name_en: string | null = null) => ({ id, name, name_en, number });
  it("holt die Karte mit Nummer und Name vom Etikett nach vorn, auch auf Deutsch", () => {
    const m = applyLabel({ hits: [hit("a", "Glurak ex", "125/197"), hit("b", "Glurak ex", "199/165")], sure: false }, slab());
    expect(m.hits[0].id).toBe("b");
    expect(m.sure).toBe(true);
  });
  it("findet Trainer über den englischen Namen", () => {
    const m = applyLabel({ hits: [hit("a", "Mew", "1/2"), hit("b", "Lilly", "147/149", "Lillie")], sure: false }, slab({ name: "LILLIE", number: "147" }));
    expect(m.hits[0].id).toBe("b");
  });
  it("widerspricht die Nummer, soll man nachsehen", () => {
    expect(applyLabel({ hits: [hit("a", "Glurak", "4/102")], sure: true }, slab()).sure).toBe(false);
    expect(applyLabel({ hits: [hit("a", "Glurak", "4/102")], sure: true }, slab({ number: null })).sure).toBe(true);
  });
});

describe("Links", () => {
  it("sucht bei eBay.de nur verkaufte Artikel", () => {
    const u = new URL(ebaySoldUrl(slab(), "Glurak ex 199/165"));
    expect(u.origin).toBe("https://www.ebay.de");
    expect(Object.fromEntries(u.searchParams)).toEqual({ _nkw: "PSA 10 Glurak ex 199/165", LH_Sold: "1", LH_Complete: "1" });
    expect(new URL(ebaySoldUrl(slab({ grade: null }), "Mew")).searchParams.get("_nkw")).toBe("PSA Mew");
  });
  it("öffnet die Prüfseite, wo möglich gleich mit Nummer", () => {
    expect(certUrl(slab())).toEqual({ href: "https://www.psacard.com/cert/12345678", direct: true });
    expect(certUrl(slab({ cert: null })).direct).toBe(false);
    expect(certUrl(slab({ company: "BGS" })).direct).toBe(false);
  });
});

describe("Eingabe von Hand", () => {
  it("trennt Karte und Note, ohne die Kartennummer zu verwechseln", () => {
    expect(parseCardAndGrade("Glurak ex 199/165, Note 9,5")).toEqual({ card: "Glurak ex 199/165", grade: "9.5" });
    expect(parseCardAndGrade("Mew 151 PSA 10")).toEqual({ card: "Mew 151", grade: "10" });
    expect(parseCardAndGrade("Glurak 4/102")).toEqual({ card: "Glurak 4/102", grade: null });
    expect(parseCardAndGrade("Note 10")).toEqual({ card: "", grade: "10" });
  });
  it("rechnet 80, 90 und 100 % aus", () => {
    expect(haggle("120")?.map((x) => x.value)).toEqual([96, 108, 120]);
    expect(haggle("1.250,50 €")?.[2].value).toBe(1250.5);
    expect(haggle("1.250")?.[2].value).toBe(1250);
    expect(haggle("120.50")?.[2].value).toBe(120.5);
    expect([haggle(""), haggle("abc"), haggle("-5"), haggle("0")]).toEqual([null, null, null, null]);
  });
});

describe("Etikett im Foto", () => {
  const card = { x: 300, y: 600, w: 500, h: 700 };
  it("liegt über der Karte, wenn dort Platz ist", () => {
    const a = labelArea(card, true, 1200, 1600)!;
    expect(a.y).toBeLessThan(card.y);
    expect(a.y + a.h).toBeGreaterThan(card.y);
    expect(labelArea({ ...card, y: 100 }, true, 1200, 1600)).toBeNull();
    // Nahes Foto: weniger Platz reicht, aber nur mit viel Schrift; der Ausschnitt reicht etwas tiefer
    const near = labelArea({ ...card, y: card.h * 0.2 }, true, 1200, 1600)!;
    expect(near.minText).toBeGreaterThan(a.minText);
    expect(near.h).toBeCloseTo(card.h * 0.3);
    expect(near.check).toBeCloseTo(card.h * 0.2);
  });
  it("erkennt Schrift, nicht die leere Tischplatte", () => {
    const stripes = Array.from({ length: 100 * 40 }, (_, i) => (i % 100) % 6 < 3 ? 20 : 230);
    expect(textShare(stripes, 100, 40)).toBeGreaterThan(0.2);
    expect(textShare(new Uint8Array(4000).fill(120), 100, 40)).toBe(0);
  });
});

describe("Rückseite und Vorderseite", () => {
  const back = slab({ company: "PSA", grade: null, cert: "81234568", name: null, number: null });
  it("nimmt die Nummer aus dem QR-Code und den Rest vom Etikett", () => {
    expect(joinSides(back, slab({ cert: "81234567", name: "SABLEYE" }))).toMatchObject({ cert: "81234568", grade: "10", name: "SABLEYE" });
    expect(joinSides(back, slab({ cert: null }))).toMatchObject({ cert: "81234568", grade: "10" });
    expect(joinSides({ ...back, company: "CGC", grade: "9.5" }, slab({ company: "CGC", cert: null, grade: "9" })).grade).toBe("9.5");
  });
  it("vermischt keine zwei Slabs und kommt ohne lesbares Etikett aus", () => {
    const other = slab({ cert: "55512345" });
    expect(joinSides(back, other)).toBe(other);
    const cgc = slab({ company: "CGC", cert: null });
    expect(joinSides(back, cgc)).toBe(cgc);
    expect(joinSides(back, undefined)).toBe(back);
  });
});

describe("Preisquellen", () => {
  it("sucht bei PriceCharting mit kurzer Nummer und Sprache", () => {
    expect(priceChartingUrl("Sableye", "060/103", "de")).toBe("https://www.pricecharting.com/search-products?type=prices&q=Sableye+60");
    expect(priceChartingUrl("Mew ex", "205", "ja")).toBe("https://www.pricecharting.com/search-products?type=prices&q=Mew+ex+205+japanese");
    expect(priceChartingUrl("Marco", "OP01-023", null)).toContain("q=Marco+OP01-023");
  });
});

describe("PSA-Abfrage", () => {
  const psa = (x: object) => slabFromPsa("98092982", { PSACert: { CertNumber: "98092982", Brand: "POKEMON JAPANESE SV2a-POKEMON 151", CardNumber: "205", Subject: "MEW EX", CardGrade: "10", GradeDescription: "GEM MT 10", ...x } });
  it("übernimmt Karte, Note, Sprache und POP-Zahl", () => {
    expect(psa({ TotalPopulation: 5000, PopulationHigher: 0 })).toEqual({ company: "PSA", grade: "10", cert: "98092982", name: "MEW EX", number: "205", language: "ja", pop: { same: 5000, higher: 0 } });
    expect(psa({ TotalPopulation: null })?.pop).toBeUndefined();
    expect(psa({ Subject: "FA/SNORLAX V", Brand: "POKEMON MEW DE" })).toMatchObject({ name: "SNORLAX V", language: "de" });
    expect(psa({ CardGrade: "GEM MT 10", GradeDescription: null, Subject: "PIKACHU-HOLO" })).toMatchObject({ grade: "10", name: "PIKACHU" });
    expect(psa({ Brand: "ONE PIECE OP01-ROMANCE DAWN", CardNumber: "120", Subject: "SHANKS" })?.number).toBe("OP01-120");
  });
  it("lehnt leere und fremde Antworten ab", () => {
    for (const a of [null, {}, { PSACert: null }, { IsValidRequest: true, ServerMessage: "No data found" }]) expect(slabFromPsa("98092982", a)).toBeNull();
    expect(psa({ CertNumber: "11111111" })).toBeNull();
    expect(psa({ Subject: "" })).toBeNull();
  });
  it("zeigt nur Karten mit passender Nummer", () => {
    const hits = [{ number: "60" }, { number: "061" }];
    expect(hitsForCert(hits, slab({ number: "060" }))).toEqual([{ number: "60" }]);
    expect(hitsForCert(hits, slab({ number: "060", language: "ja" }))).toEqual([]);
    expect(hitsForCert(hits, slab({ number: null }))).toEqual([]);
  });
});

describe("Letzte Verkäufe zum Slab", () => {
  const sale = (saleDate: string, salePrice: unknown, x: object = {}) => ({ saleDate, salePrice, marketplace: "eBay", grade: "10", url: "https://www.ebay.com/itm/1", ...x });
  const psa = (x: object = {}) => marketFromPsa("98092982", { cert: "98092982", grade: "10", card: { year: "2023", brand: "POKEMON JAPANESE SV2a", subject: "MEW EX", cardNumber: "205" }, population: { atGrade: 50, higher: 0 }, items: [], ...x });
  it("PSA: neueste zuerst, ohne Verwechslungen, andere Noten und unsichere Links", () => {
    const m = psa({ items: [sale("2026-12-01", 100), sale("2026-12-20", 120, { url: "javascript:alert(1)" }), sale("2026-12-21", 999, { possibleMismatch: true }), sale("2026-12-22", 50, { grade: "9" }), sale("2026-12-23", null), sale("kein Datum", 5)] })!;
    expect(m.sales.map((s) => [s.usd, s.url])).toEqual([[120, null], [100, "https://www.ebay.com/itm/1"]]);
    expect(m).toMatchObject({ title: "2023 POKEMON JAPANESE SV2a MEW EX #205 PSA 10", grade: "10", number: "205", pop: { same: 50, higher: 0 }, slab: { name: "MEW EX", language: "ja" } });
    expect(psa({ cert: "11111111" })).toBeNull();
    expect(marketFromPsa("98092982", null)).toBeNull();
  });
  it("CGC: Karte auch ohne einzelnen Namen, Ausfall ist nicht „keine Verkäufe“", () => {
    const a = { cert: "4089466001", grader: "cgc", card: { label: "2023 Pokemon Charizard ex #199 CGC 10 Pristine", number: "#199", grade: "10 Pristine", player: null }, stats: { population: 7 }, salesStatus: "unavailable", sales: [] };
    expect(marketFromCardLadder("CGC", "4089466001", a)).toMatchObject({ grade: "10", number: "199", slab: null, pop: { same: 7, higher: null }, salesKnown: false });
    const known = marketFromCardLadder("CGC", "4089466001", { ...a, salesStatus: "ok", card: { ...a.card, player: "Charizard ex", set: "Pokemon 151" }, sales: [{ date: "2026-12-02T10:00:00Z", price: 80, platform: "eBay", verified: true }, { date: "2026-12-03", price: 1, verified: false }] })!;
    expect(known.slab).toMatchObject({ company: "CGC", name: "Charizard ex", grade: "10", number: "199" });
    expect(known.sales).toHaveLength(1);
    expect(marketFromCardLadder("BGS", "4089466001", a)).toBeNull();
  });
  it("zeigt keine Preise einer fremden Karte", () => {
    const m = psa()!;
    expect(marketFits({ grade: "10" }, "205/165", m)).toBe(true);
    expect(marketFits({ grade: null }, null, m)).toBe(true);
    expect(marketFits({ grade: "9" }, "205", m)).toBe(false);
    expect(marketFits({ grade: "10" }, "206", m)).toBe(false);
    expect(marketFits({ grade: "10" }, "OP01-120", { ...m, number: "120" })).toBe(true);
  });
  it("mittlerer Preis erst ab drei Verkäufen", () => {
    const s = (usd: number) => ({ date: "", usd, place: null, url: null });
    expect(middlePrice([s(1), s(2)])).toBeNull();
    expect(middlePrice([s(900), s(100), s(120)])).toBe(120);
    expect(middlePrice([s(1), s(2), s(4), s(9)])).toBe(3);
  });
  it("fragt nur mit Nummer und bei Firmen mit Verkaufsdaten", () => {
    expect(hasMarket({ company: "BGS", cert: "0012345678" })).toBe(true);
    expect(hasMarket({ company: "TAG", cert: "A1234567" })).toBe(false);
    expect(hasMarket({ company: "PSA", cert: null })).toBe(false);
  });
});
