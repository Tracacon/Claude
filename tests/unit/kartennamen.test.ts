// Namensabgleich: gelesener Name (oft deutsch, mit Zusätzen) → passende Bild-Kandidaten nach vorn.
import { describe, expect, it } from "vitest";
import { filterByName } from "@/lib/card-name-match";
import { englishName, speciesOf } from "@/lib/pokemon-names";

const c = (ref: string, name: string, score: number, fine = score) => ({ ref, name, score, fine });
const read = (name: string | null, name_en: string | null = null) => ({ name, name_en });

describe("Pokémon im gelesenen Namen", () => {
  it("findet deutsche und englische Namen, auch mit Zusätzen", () => {
    expect(speciesOf("Strahlendes Glurak")).toBe("charizard");
    expect(speciesOf("Mistys Enton")).toBe("psyduck");
    expect(speciesOf("Mega-Glurak-Y-ex")).toBe("charizard");
    expect(speciesOf("Entoron")).toBe("golduck");
    expect(speciesOf("Pikachu VMAX")).toBe("pikachu");
    expect(speciesOf("Kampfsinn")).toBeNull();
    expect(speciesOf("かがやくリザードン")).toBe("charizard");
    expect(speciesOf("ライチュウex")).toBe("raichu");
    expect(englishName("Glurak-ex")).toBe("charizardex");
  });
});

describe("Namensabgleich", () => {
  it("lässt einen passenden Bild-Treffer vorn (Mistys Enton, nur „Enton“ gelesen)", () => {
    const r = filterByName({ sure: false, candidates: [c("a", "Misty's Psyduck", 0.46), c("b", "Farfetch'd", 0.4), c("d", "Psyduck", 0.3)] }, read("Enton"));
    expect(r?.candidates.map((x) => x.ref)).toEqual(["a", "d", "b"]);
    expect(r?.sure).toBe(false);
  });
  it("passt bei Zusätzen im Kartennamen (Raichu & Alolan Raichu GX, Radiant Charizard)", () => {
    expect(filterByName({ sure: false, candidates: [c("x", "Pikachu", 0.58), c("r", "Raichu & Alolan Raichu GX", 0.54)] }, read("Raichu & Raichu GX"))?.candidates[0].ref).toBe("r");
    expect(filterByName({ sure: false, candidates: [c("x", "Charmeleon", 0.5), c("g", "Radiant Charizard", 0.4)] }, read("Strahlendes Glurak"))?.candidates[0].ref).toBe("g");
  });
  it("ganzer Name passt: kleiner Vorsprung (Glurak V vor Glurak VSTAR)", () => {
    const r = filterByName({ sure: false, candidates: [c("s", "Charizard VSTAR", 0.5), c("v", "Charizard V", 0.47)] }, read("Glurak V"));
    expect(r?.candidates[0].ref).toBe("v");
  });
  it("japanische Kandidaten passen über ihren japanischen Namen", () => {
    const r = filterByName({ sure: false, candidates: [c("j", "かがやくリザードン", 0.55), c("m", "Mega Charizard Y ex", 0.5)] }, read("Strahlendes Glurak"));
    expect(r?.candidates[0].ref).toBe("j");
  });
  it("sehr eindeutiger Bildvergleich bleibt vorn, auch wenn die KI einen anderen Namen liest", () => {
    const r = filterByName({ sure: false, candidates: [c("a", "Bronzor", 0.61), c("b", "Bronzong", 0.4)] }, read("Bronzong"));
    expect(r?.candidates[0].ref).toBe("a");
    expect(r?.sure).toBe(false);
  });
  it("sicher nur, wenn alle passenden Kandidaten dieselbe Karte sind", () => {
    expect(filterByName({ sure: false, candidates: [c("a", "Golduck", 0.4), c("b", "Pikachu", 0.6)] }, read("Entoron"))?.sure).toBe(true);
  });
  it("ohne Pokémon-Namen oder passenden Kandidaten: null", () => {
    expect(filterByName({ sure: false, candidates: [c("a", "Dialga ex", 0.5)] }, read("Kampfsinn"))).toBeNull();
    expect(filterByName({ sure: false, candidates: [c("a", "Dialga ex", 0.5)] }, read("Glurak"))).toBeNull();
    expect(filterByName({ sure: false, candidates: [c("a", "Dialga ex", 0.5)] }, null)).toBeNull();
  });
});
