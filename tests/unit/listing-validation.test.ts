// Formularprüfung für Inserate: Set-Kürzel, Kartennummer und Pflichtangaben.
import { describe, expect, it } from "vitest";
import { listingSchema } from "@/lib/validation";

const base = {
  title: "Glurak-ex 199/165 151",
  description: "",
  tcg: "pokemon",
  kind: "single",
  offer: "sell",
  price: "120",
  negotiable: "",
  condition: "near_mint",
  card_language: "de",
  grading: "",
  city: "",
  handover_event: "on",
  handover_pickup: "",
  handover_shipping: "",
  photos: JSON.stringify(["10000000-0000-0000-0000-000000000001", "10000000-0000-0000-0000-000000000002"]),
  card_code: " mew ",
  card_no: "199/165",
};

describe("Inserat prüfen", () => {
  it("übernimmt Set-Kürzel (groß geschrieben) und Kartennummer", () => {
    const r = listingSchema.parse(base);
    expect(r.card).toEqual({ code: "MEW", number: "199/165", variant: null });
    expect(r).not.toHaveProperty("card_code");
  });

  it("Kürzel und Nummer sind freiwillig", () => {
    expect(listingSchema.parse({ ...base, card_code: "", card_no: "" }).card).toEqual({ code: null, number: null, variant: null });
  });

  it("ignoriert Kürzel und Nummer bei Sealed-Ware", () => {
    expect(listingSchema.parse({ ...base, kind: "sealed", photos: "[]" }).card).toEqual({ code: null, number: null, variant: null });
  });

  it("Variante: nur bekannte Werte, nur bei Karten", () => {
    expect(listingSchema.parse({ ...base, variant: "reverse_holo" }).card.variant).toBe("reverse_holo");
    expect(listingSchema.safeParse({ ...base, variant: "gold" }).success).toBe(false);
    expect(listingSchema.parse({ ...base, kind: "sealed", photos: "[]", variant: "holo" }).card.variant).toBeNull();
  });

  it("eigene Fotos sind freiwillig, auch für Tausch und Verkauf", () => {
    expect(listingSchema.parse({ ...base, photos: "[]" })).toMatchObject({ status: "active", photos: [] });
    expect(listingSchema.parse({ ...base, offer: "trade", price: "", photos: "[]" })).toMatchObject({ offer: "trade" });
  });

  it("Einzelkarten brauchen den Zustand, Slabs und Sealed nicht", () => {
    expect(listingSchema.safeParse({ ...base, condition: "" }).error?.issues[0].message).toBe("condition_required");
    expect(listingSchema.safeParse({ ...base, offer: "collection", condition: "" }).error?.issues[0].message).toBe("condition_required");
    expect(listingSchema.safeParse({ ...base, kind: "slab", condition: "" }).success).toBe(true);
    expect(listingSchema.safeParse({ ...base, kind: "sealed", condition: "" }).success).toBe(true);
  });

  it("Marktplatz ohne Titel geht bei Pokémon mit Kürzel und Nummer (Name kommt aus der Kartendatenbank)", () => {
    expect(listingSchema.parse({ ...base, title: "" })).toMatchObject({ title_auto: true, title: "MEW 199/165" });
    expect(listingSchema.safeParse({ ...base, title: "", card_no: "" }).error?.issues[0].message).toBe("title_required");
    expect(listingSchema.safeParse({ ...base, title: "", tcg: "one_piece" }).error?.issues[0].message).toBe("title_required");
  });

  it("lehnt seltsame Zeichen ab", () => {
    expect(listingSchema.safeParse({ ...base, card_code: "<b>" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...base, card_no: "1;drop" }).success).toBe(false);
  });

  it("Verschenken braucht keinen Preis", () => {
    const r = listingSchema.parse({ ...base, offer: "gift", price: "", negotiable: "on" });
    expect(r.price_cents).toBeNull();
    expect(r.negotiable).toBe(false);
  });

  it("Nur Sammlung: ohne Preis und Übergabe, gespeichert als Tausch-Vorgabe", () => {
    const r = listingSchema.parse({
      ...base,
      offer: "collection",
      price: "",
      handover_event: "",
      quantity: "3",
      binder: "10000000-0000-0000-0000-0000000000aa",
    });
    expect(r).toMatchObject({ status: "collection", offer: "trade", price_cents: null, quantity: 3, handover_event: true, binder: "10000000-0000-0000-0000-0000000000aa" });
  });



  it("Markierte Stücke sind aktiv", () => {
    expect(listingSchema.parse(base)).toMatchObject({ status: "active", quantity: 1 });
  });

  it("prüft die Anzahl", () => {
    expect(listingSchema.safeParse({ ...base, quantity: "0" }).error?.issues[0].message).toBe("invalid_quantity");
    expect(listingSchema.safeParse({ ...base, quantity: "1000" }).error?.issues[0].message).toBe("invalid_quantity");
    expect(listingSchema.safeParse({ ...base, quantity: "zwei" }).success).toBe(false);
  });

  it("Sammlung: Titel und Spiel sind freiwillig", () => {
    const r = listingSchema.parse({ ...base, offer: "collection", title: "", tcg: "", card_code: "", card_no: "", photos: JSON.stringify(["10000000-0000-0000-0000-000000000001"]) });
    expect(r).toMatchObject({ status: "collection", title_auto: true, title: "Sammlungskarte", tcg: "other" });
  });

  it("Sammlung ohne Foto geht", () => {
    expect(listingSchema.parse({ ...base, offer: "collection", photos: "[]" })).toMatchObject({ status: "collection" });
  });

  it("Verschenken reicht mit Vorderseite", () => {
    const r = listingSchema.parse({ ...base, offer: "gift", price: "", photos: JSON.stringify(["10000000-0000-0000-0000-000000000001"]) });
    expect(r).toMatchObject({ status: "active", offer: "gift" });
  });

  it("Tausch braucht Titel (oder erkannte Karte) und Spiel", () => {
    expect(listingSchema.safeParse({ ...base, offer: "trade", title: "", card_code: "" }).error?.issues[0].message).toBe("title_required");
    expect(listingSchema.safeParse({ ...base, offer: "trade", tcg: "" }).error?.issues[0].message).toBe("tcg_required");
  });
});

describe("Bulk", () => {
  const bulk = { ...base, kind: "bulk", offer: "trade", title: "", condition: "", card_code: "", card_no: "", quantity: "3", bulk_set: "Stürmische Funken", bulk_count: "100", bulk_holo: "with" };
  it("setzt Titel aus Set und Anzahl, Anzahl im Inserat immer 1", () => {
    const r = listingSchema.parse(bulk);
    expect(r.title).toBe("Bulk · Stürmische Funken · ca. 100 Karten");
    expect(r.title_auto).toBe(false);
    expect(r.quantity).toBe(1);
    expect(r.bulk).toEqual({ set: "Stürmische Funken", count: 100, holo: true });
    expect(listingSchema.parse({ ...bulk, bulk_set: "", bulk_holo: "without" }).bulk).toEqual({ set: null, count: 100, holo: false });
  });
  it("braucht eine ungefähre Anzahl zwischen 1 und 100.000", () => {
    expect(listingSchema.safeParse({ ...bulk, bulk_count: "" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...bulk, bulk_count: "0" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...bulk, bulk_count: "100001" }).success).toBe(false);
    expect(listingSchema.safeParse({ ...bulk, bulk_count: "1.500" }).success).toBe(true);
  });
  it("andere Arten haben keine Bulk-Angaben", () => {
    expect(listingSchema.parse({ ...base, bulk_set: "X", bulk_count: "5" }).bulk).toBeNull();
  });
});
