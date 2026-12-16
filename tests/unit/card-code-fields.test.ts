import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import deMessages from "../../messages/de.json";
import { resolveSubmittedCardHit } from "@/lib/card-hit-selection";
import type { CardHit } from "@/lib/marketplace";

vi.mock("next-intl", () => ({
  useLocale: () => "de",
  useTranslations: (ns: string) => {
    const dict = (deMessages as unknown as Record<string, Record<string, string>>)[ns] ?? {};
    return (key: string) => dict[key] ?? key;
  },
}));

vi.mock("@/components/card-scanner", () => ({
  CardScanner: () => null,
}));

vi.mock("@/lib/actions/cards", () => ({
  findCardByCode: vi.fn(),
}));

const {
  CardCodeFields,
  cardCodeReducer,
  cardHitCardmarketHref,
  createCardCodeState,
  hiddenCardIdValue,
  pickCardHit,
  resolveCardCodeView,
} = await import("@/components/card-code-fields");

describe("CardCodeFields Cardmarket-Suche & Trefferauswahl (#248/#255)", () => {
  const hits: CardHit[] = [
    {
      id: "xy1-1",
      name: "Bisaflor-EX",
      name_en: "Venusaur EX",
      set: "XY",
      number: "1/146",
      image: "https://assets.tcgdex.net/de/xy/xy1/1/low.webp",
    },
    {
      id: "xyp-XY123",
      name: "Bisaflor-EX",
      name_en: "Venusaur EX",
      set: "XY Black Star Promos",
      number: "XY123",
      image: "https://assets.tcgdex.net/en/xy/xyp/XY123/low.webp",
    },
  ];

  it("enthält im Cardmarket-Suchlink Name UND Kartennummer (z. B. Venusaur EX XY123)", () => {
    const href = cardHitCardmarketHref(hits[1], "de");
    expect(href).toBe("https://www.cardmarket.com/de/Pokemon/Products/Search?searchString=Venusaur+EX+XY123");

    const enHref = cardHitCardmarketHref(hits[0], "en");
    expect(enHref).toBe("https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=Venusaur+EX+1%2F146");
  });

  it("behält die bereits gespeicherte bzw. gewählte Karte bei mehreren Treffern", () => {
    expect(pickCardHit(hits, "tcgdex:xyp-XY123")?.id).toBe("xyp-XY123");
    expect(pickCardHit(hits, "xyp-XY123")?.id).toBe("xyp-XY123");
    expect(pickCardHit(hits, "unbekannt")?.id).toBe("xy1-1");
    expect(pickCardHit(hits, null)?.id).toBe("xy1-1");
    expect(pickCardHit([], "xyp-XY123")).toBeNull();
  });

  it("speichert beim erneuten Nachschlagen NIEMALS still Ersatztreffer 1, wenn eine gewählte Karten-ID fehlt", () => {
    expect(resolveSubmittedCardHit(hits, "xyp-XY123")?.id).toBe("xyp-XY123");
    expect(resolveSubmittedCardHit(hits, "tcgdex:xyp-XY123")?.id).toBe("xyp-XY123");
    expect(resolveSubmittedCardHit(hits, "xyp-XY999")).toBeNull();
    expect(resolveSubmittedCardHit(hits, "")?.id).toBe("xy1-1");
    expect(resolveSubmittedCardHit(hits, null)?.id).toBe("xy1-1");
    expect(resolveSubmittedCardHit([], null)).toBeNull();
  });

  it("sendet bei verzögerter oder fehlgeschlagener Vorschau-Suche für unveränderte Bestandskarten weiter initialCardId mit", () => {
    // 1. Direkter Render-Test vor Abschluss der asynchronen Suche: hidden input trägt bereits initialCardId!
    const html = renderToStaticMarkup(
      React.createElement(CardCodeFields, {
        initialCode: "PR-XY",
        initialNumber: "XY123",
        initialCardId: "tcgdex:xyp-XY123",
        lookup: true,
      }),
    );
    expect(html).toContain('type="hidden" name="card_id" value="xyp-XY123"');

    // 2. Suche fehlgeschlagen (foundId = null, selectedId = null), aber Eingaben unverändert → initialCardId bleibt erhalten!
    expect(
      hiddenCardIdValue({
        foundId: null,
        selectedId: null,
        code: "PR-XY",
        number: "XY123",
        initialCode: "PR-XY",
        initialNumber: "XY123",
        initialCardId: "tcgdex:xyp-XY123",
      }),
    ).toBe("xyp-XY123");

    // 3. Nutzer ändert Kürzel oder Nummer → alte initialCardId wird NICHT fälschlich mitgesendet
    expect(
      hiddenCardIdValue({
        foundId: null,
        selectedId: null,
        code: "SV03.5",
        number: "054/165",
        initialCode: "PR-XY",
        initialNumber: "XY123",
        initialCardId: "tcgdex:xyp-XY123",
      }),
    ).toBe("");

    // 4. Erfolgreiche Suche liefert NUR Fremdtreffer (alte ID xyp-XY123 fehlt, xy1-1 ist vorhanden):
    //    Ohne bewusste Neuauswahl (allowFallback: false) darf pickCardHit NICHT auf xy1-1 umschalten,
    //    und hiddenCardIdValue behält weiter xyp-XY123!
    const foreignOnly = [hits[0]]; // nur xy1-1, kein xyp-XY123
    const preserved = pickCardHit(foreignOnly, "xyp-XY123", { allowFallback: false });
    expect(preserved).toBeNull();
    expect(
      hiddenCardIdValue({
        foundId: preserved?.id ?? null,
        selectedId: "xyp-XY123",
        code: "PR-XY",
        number: "XY123",
        initialCode: "PR-XY",
        initialNumber: "XY123",
        initialCardId: "tcgdex:xyp-XY123",
      }),
    ).toBe("xyp-XY123");

    // 5. Erst nach bewusster Auswahl des anderen Treffers (selectedId = xy1-1) wird xy1-1 übernommen
    const consciousPick = pickCardHit(foreignOnly, "xy1-1", { allowFallback: true });
    expect(consciousPick?.id).toBe("xy1-1");
    expect(
      hiddenCardIdValue({
        foundId: consciousPick?.id ?? null,
        selectedId: "xy1-1",
        code: "PR-XY",
        number: "XY123",
        initialCode: "PR-XY",
        initialNumber: "XY123",
        initialCardId: "tcgdex:xyp-XY123",
      }),
    ).toBe("xy1-1");
  });

  it("unterbindet Fallback auch bei preferredId: null und schützt die Bestandskarte nach Ändern + Rücksetzen (#260)", () => {
    const foreignOnly = [hits[0]]; // nur xy1-1, kein xyp-XY123
    const otherSetHit: CardHit = {
      id: "sv01-054",
      name: "Enton",
      name_en: "Psyduck",
      set: "Karmesin & Purpur",
      number: "054/198",
      image: null,
    };

    // 1. pickCardHit darf bei allowFallback: false auch bei preferredId: null NICHT auf hits[0] zurückfallen
    expect(pickCardHit(foreignOnly, null, { allowFallback: false })).toBeNull();
    expect(pickCardHit(foreignOnly, undefined, { allowFallback: false })).toBeNull();

    // 2. Kürzel ändern und wieder auf den ursprünglichen Wert zurücksetzen
    let state = createCardCodeState("PR-XY", "XY123", "tcgdex:xyp-XY123");
    state = cardCodeReducer(state, { type: "input", field: "code", value: "SV01" });
    const changedSeq = state.lookupSeq;
    expect(resolveCardCodeView(state).preserveExisting).toBe(false);
    expect(resolveCardCodeView(state).submittedCardId).toBe("");

    // Zurück auf ursprüngliches Kürzel → selectedId ist null, aber Schutzpfad greift wieder mit initialCardId!
    state = cardCodeReducer(state, { type: "input", field: "code", value: "PR-XY" });
    const revertedSeq = state.lookupSeq;
    expect(revertedSeq).toBeGreaterThan(changedSeq);
    expect(state.selectedId).toBeNull();
    expect(resolveCardCodeView(state).preserveExisting).toBe(true);
    expect(resolveCardCodeView(state).preferredId).toBe("xyp-XY123");
    expect(resolveCardCodeView(state).submittedCardId).toBe("xyp-XY123");

    // 3. Verspätete Antwort vom früheren Eingabestand (SV01) trifft NACH dem Rücksetzen ein → wird ignoriert!
    const afterStale = cardCodeReducer(state, {
      type: "lookup_result",
      seq: changedSeq,
      hits: [otherSetHit],
    });
    expect(afterStale).toBe(state);
    expect(resolveCardCodeView(afterStale).submittedCardId).toBe("xyp-XY123");

    // 4. Aktuelle Antwort nach Rücksetzen enthält NUR Fremdtreffer → kein Fallback auf xy1-1, alte ID bleibt!
    const afterForeign = cardCodeReducer(state, {
      type: "lookup_result",
      seq: revertedSeq,
      hits: foreignOnly,
    });
    const foreignView = resolveCardCodeView(afterForeign);
    expect(foreignView.found).toBeNull();
    expect(foreignView.submittedCardId).toBe("xyp-XY123");

    // 5. Aktuelle Antwort nach Rücksetzen enthält sowohl Fremd- als auch Originaltreffer → Originaltreffer gewinnt!
    const afterMixed = cardCodeReducer(state, {
      type: "lookup_result",
      seq: revertedSeq,
      hits, // [xy1-1, xyp-XY123]
    });
    const mixedView = resolveCardCodeView(afterMixed);
    expect(mixedView.found?.id).toBe("xyp-XY123");
    expect(mixedView.submittedCardId).toBe("xyp-XY123");

    // 6. Verspätete Antwort vom allerersten Stand (seq 0) nach erneuter Eingabe → wird auch während Debounce ignoriert!
    const afterEditAgain = cardCodeReducer(afterMixed, { type: "input", field: "number", value: "999" });
    const afterVeryStale = cardCodeReducer(afterEditAgain, {
      type: "lookup_result",
      seq: 0,
      hits,
    });
    expect(afterVeryStale).toBe(afterEditAgain);
    expect(resolveCardCodeView(afterVeryStale).found).toBeNull();
    expect(resolveCardCodeView(afterVeryStale).submittedCardId).toBe("");

    // 7. Bewusster Klick auf den Alternativtreffer übernimmt xy1-1
    const afterPick = cardCodeReducer(afterForeign, { type: "pick", id: "xy1-1" });
    const pickedView = resolveCardCodeView(afterPick);
    expect(pickedView.found?.id).toBe("xy1-1");
    expect(pickedView.submittedCardId).toBe("xy1-1");
  });
});
