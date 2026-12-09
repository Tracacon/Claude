import { describe, expect, it } from "vitest";
import { numberFits, pickByNumber } from "@/lib/card-number-match";

describe("Gelesene Nummer und Bildvergleich", () => {
  it("vergleicht gedruckte Nummern tolerant (führende Nullen, Gesamtzahl nur wenn beide eine haben)", () => {
    expect(numberFits("145/128", "145/128")).toBe(true);
    expect(numberFits("35/108", "035/108")).toBe(true);
    expect(numberFits("35", "035/108")).toBe(true);
    expect(numberFits("TG01/TG30", "TG01")).toBe(true);
    expect(numberFits("145/128", "145/165")).toBe(false);
    expect(numberFits("145/128", "146/128")).toBe(false);
    expect(numberFits("SWSH020", "SWSH020")).toBe(true);
    expect(numberFits("", "1/2")).toBe(false);
  });

  it("wählt unter den vordersten fünf Bild-Kandidaten die Karte mit der gelesenen Nummer", () => {
    const c = (ref: string, number: string, name: string) => ({ ref, number, name });
    const pool = [c("a", "94/128", "Snack Choice"), c("b", "135/128", "Snack Choice"), c("c", "1/2", "x")];
    expect(pickByNumber(pool, { number: "135/128", name: "Snackwahl", name_en: null })?.ref).toBe("b");
    // Ohne Gesamtzahl nur mit passendem Pokémon-Namen
    expect(pickByNumber([c("p", "35/108", "Pikachu")], { number: "35", name: "Pikachu", name_en: null })?.ref).toBe("p");
    expect(pickByNumber([c("p", "35/108", "Glurak")], { number: "35", name: "Pikachu", name_en: null })).toBeNull();
    // Kandidaten ab Platz 6 zählen nicht
    const deep = [...["1", "2", "3", "4", "5"].map((n) => c(n, `${n}/9`, "x")), c("z", "135/128", "x")];
    expect(pickByNumber(deep, { number: "135/128", name: null, name_en: null })).toBeNull();
    expect(pickByNumber(pool, null)).toBeNull();
  });
});
