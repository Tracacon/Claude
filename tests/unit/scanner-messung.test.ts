// Scanner-Messung: Karten zu einer KI-Lesung im Katalog finden (Kürzel + Nummer, One Piece, Name).
import { describe, expect, it } from "vitest";
import { buildLookup, localNumber } from "../../scripts/scanner-messung/index";
import type { StoredCard } from "../../scripts/katalog/speicher";

const card = (over: Partial<StoredCard>): StoredCard => ({
  id: "pk:de:sv03.5-199", game: "pokemon", lang: "de", ref: "tcgdex:sv03.5-199", set: "sv03.5", setName: "151", number: "199/165", name: "Glurak-ex", image: "", v: new Float32Array(1), ...over,
});
const reading = (over: Record<string, string | null>) => ({ name: null, name_en: null, language: null, set_code: null, number: null, ...over });

describe("Scanner-Messung", () => {
  it("vereinheitlicht Kartennummern", () => {
    expect(localNumber("060/103")).toBe("60");
    expect(localNumber("SWSH020")).toBe("SWSH20");
    expect(localNumber("TG05/TG30")).toBe("TG5");
    expect(localNumber("OP01-077")).toBe("OP01-077");
  });

  it("findet Karten über Kürzel und Nummer, alle Sprachen derselben Karte als ein Verweis", () => {
    const lookup = buildLookup([card({}), card({ id: "pk:en:sv03.5-199", lang: "en", name: "Charizard ex" }), card({ id: "pk:de:sv01-199", ref: "tcgdex:sv01-199", set: "sv01", number: "199/198" })]);
    expect(lookup(reading({ set_code: "MEW", number: "199/165" }))).toEqual(["tcgdex:sv03.5-199"]);
    // ohne Kürzel: Nummer + Name
    expect(lookup(reading({ number: "199/165", name: "Glurak-ex" }))).toEqual(["tcgdex:sv03.5-199", "tcgdex:sv01-199"]);
    expect(lookup(reading({ number: "199", name: "Unbekannt" }))).toEqual([]);
    expect(lookup(reading({ name: "Glurak-ex" }))).toEqual([]);
  });

  it("One Piece: Nummer allein genügt", () => {
    const lookup = buildLookup([card({ id: "op:en:OP01-077", game: "onepiece", lang: "en", ref: "optcg:OP01-077", set: "OP-01", number: "OP01-077", name: "Perona" })]);
    expect(lookup(reading({ number: "OP01-077" }))).toEqual(["optcg:OP01-077"]);
  });
});
