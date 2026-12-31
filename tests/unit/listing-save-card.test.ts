import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cardCodeReducer,
  createCardCodeState,
  resolveCardCodeView,
  type ExistingCardSnapshot,
} from "@/lib/card-hit-selection";

const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
const updateCalls: { patch: Record<string, unknown>; filters: [string, string][] }[] = [];
let rpcBehavior: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> =
  async () => ({ data: null, error: null });
let variantUpdateResult: { data: { id: string }[] | null; error: { message: string } | null } = {
  data: [{ id: "00000000-0000-4000-8000-000000000123" }],
  error: null,
};
let existingListing: ExistingCardSnapshot | null = null;

const searchByCodeMock = vi.fn();
const getCardInfoMock = vi.fn();

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn(async () => "de") }));
vi.mock("@/i18n/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  requireProfile: vi.fn(async () => ({ id: "00000000-0000-4000-8000-000000000001", nickname: "Dani" })),
}));
vi.mock("@/lib/push", () => ({ pushSearchMatches: vi.fn() }));
vi.mock("@/lib/cards", () => ({
  CARD_ID_PATTERN: /^[A-Za-z0-9._-]{1,60}$/,
  searchByCode: (...args: unknown[]) => searchByCodeMock(...args),
  getCardInfo: (...args: unknown[]) => getCardInfoMock(...args),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    rpc: vi.fn(async (fn: string, args: Record<string, unknown>) => {
      rpcCalls.push({ fn, args });
      return rpcBehavior(fn, args);
    }),
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: existingListing, error: null })),
          })),
        })),
      })),
      update: vi.fn((patch: Record<string, unknown>) => {
        const entry = { patch, filters: [] as [string, string][] };
        updateCalls.push(entry);
        const chain: Record<string, unknown> = {
          eq: (col: string, val: string) => {
            entry.filters.push([col, val]);
            return chain;
          },
          select: vi.fn(async () => variantUpdateResult),
          then: (resolve: (v: { error: null }) => void) => resolve({ error: null }),
        };
        return chain;
      }),
    })),
    storage: { from: vi.fn(() => ({ remove: vi.fn(async () => ({ error: null })) })) },
  })),
}));

const { createListing, updateListing } = await import("@/lib/actions/listings");

const LISTING_ID = "00000000-0000-4000-8000-000000000123";

function makeFormData(overrides: Record<string, string> = {}) {
  const fd = new FormData();
  const base: Record<string, string> = {
    id: LISTING_ID,
    title: "Bisaflor EX XY123",
    description: "",
    tcg: "pokemon",
    kind: "single",
    offer: "collection",
    quantity: "1",
    price: "",
    condition: "near_mint",
    card_language: "de",
    variant: "",
    grading: "",
    city: "",
    photos: "[]",
    card_code: "PR-XY",
    card_no: "XY123",
    card_id: "xyp-XY999",
    estimated_value_field: "1",
    estimated_value_initial: "",
    estimated_value: "",
    binder: "",
    ...overrides,
  };
  for (const [k, v] of Object.entries(base)) fd.set(k, v);
  return fd;
}

beforeEach(() => {
  rpcCalls.length = 0;
  updateCalls.length = 0;
  existingListing = null;
  variantUpdateResult = { data: [{ id: LISTING_ID }], error: null };
  searchByCodeMock.mockReset();
  getCardInfoMock.mockReset();
  rpcBehavior = async (fn) => {
    if (fn === "create_listing") return { data: LISTING_ID, error: null };
    if (fn === "update_listing") return { data: [], error: null };
    return { data: null, error: null };
  };
});

describe("Speichervorgang Karte bearbeiten / anlegen (#250/#253)", () => {
  it("bricht VOR jedem Schreibvorgang ab und meldet Fehler, wenn explizit neu gewählter Treffer beim Nachschlagen fehlt", async () => {
    searchByCodeMock.mockResolvedValue({
      sets: [{ id: "xy1", code: "XY", name: "XY" }],
      hits: [
        { id: "xy1-1", name: "Bisaflor-EX", name_en: "Venusaur EX", set: "XY", number: "1/146", image: null },
      ],
    });

    const result = await updateListing({}, makeFormData({ quantity: "5", card_id: "xyp-XY999" }));

    expect(result.done).toBeUndefined();
    expect(result.errors?.card_code).toBe("card_selection_missing");
    // Kritisch: Auswahl wird ZUERST geprüft → weder update_listing noch set_listing_details noch title_auto werden geschrieben!
    expect(rpcCalls).toEqual([]);
    expect(updateCalls).toEqual([]);
    expect(getCardInfoMock).not.toHaveBeenCalled();
  });

  it("meldet fehlgeschlagenes Speichern des eigenen Kartenwerts beim Bearbeiten sichtbar ohne stillen Redirect", async () => {
    searchByCodeMock.mockResolvedValue({
      sets: [{ id: "xyp", code: "PR-XY", name: "XY Black Star Promos" }],
      hits: [
        { id: "xyp-XY123", name: "Bisaflor-EX", name_en: "Venusaur EX", set: "XY Black Star Promos", number: "XY123", image: null },
      ],
    });
    getCardInfoMock.mockResolvedValue({
      card_ref: "tcgdex:xyp-XY123",
      card_name: "Bisaflor-EX",
      card_name_en: "Venusaur EX",
      card_set: "XY Black Star Promos",
      card_number: "XY123",
      card_rarity: "Promo",
      card_image: null,
    });
    rpcBehavior = async (fn) => {
      if (fn === "update_listing") return { data: [], error: null };
      if (fn === "set_listing_estimated_value") return { data: null, error: { message: "db error" } };
      return { data: null, error: null };
    };

    const result = await updateListing(
      {},
      makeFormData({ card_id: "xyp-XY123", estimated_value: "65,00" }),
    );

    expect(result.done).toBeUndefined();
    expect(result.errors?.estimated_value).toBe("estimated_value_save_failed");
    expect(rpcCalls.some((c) => c.fn === "set_listing_details")).toBe(true);
    expect(rpcCalls.some((c) => c.fn === "set_listing_estimated_value")).toBe(true);
  });

  it("speichert eine japanische Karte auch, wenn die offizielle Seite gerade nicht antwortet", async () => {
    searchByCodeMock.mockResolvedValue({ sets: [{ code: "SVP", name: "Fremdes Set" }], hits: [{ id: "svp-1", name: "Fremd", name_en: null, set: "Fremdes Set", number: "1", image: null }] });
    const result = await createListing({}, makeFormData({ card_id: "jp-46207", card_code: "SVP", card_no: "001" }));
    expect(result.errors).toBeUndefined();
    // Keine fremde Karte zuordnen, nur Kürzel und Nummer
    expect(rpcCalls.find((c) => c.fn === "set_listing_details")?.args).toMatchObject({ p: { card_set: "SVP", card_number: "001" } });
    expect(getCardInfoMock).not.toHaveBeenCalled();
  });

  it("wechselt beim Erstellen auf die Bearbeiten-Seite mit ?wertfehler=1 statt doppeltes Inserat zu riskieren", async () => {
    searchByCodeMock.mockResolvedValue({ sets: [], hits: [] });
    rpcBehavior = async (fn) => {
      if (fn === "create_listing") return { data: LISTING_ID, error: null };
      if (fn === "set_listing_estimated_value") return { data: null, error: { message: "db error" } };
      return { data: null, error: null };
    };

    const result = await createListing(
      {},
      makeFormData({ card_id: "", estimated_value: "65,00" }),
    );

    expect(result.done).toBe(`/marktplatz/${LISTING_ID}/bearbeiten?wertfehler=1`);
  });

  it("bestätigt Mengen- und Preisänderungen bei unveränderter Bestandskarte sauber, auch wenn die externe Suche nur Fremdtreffer liefert (#248)", async () => {
    existingListing = {
      tcg: "pokemon",
      kind: "single",
      card_ref: "tcgdex:xyp-XY123",
      card_name: "Bisaflor-EX",
      card_set: "XY Promokarten",
      card_number: "XY123",
      variant: null,
    };
    const foreignHits = [
      { id: "xy1-1", name: "Bisaflor-EX", name_en: "Venusaur EX", set: "XY", number: "1/146", image: null },
    ];
    searchByCodeMock.mockResolvedValue({
      sets: [{ id: "xy1", code: "XY", name: "XY" }],
      hits: foreignHits,
    });

    // Kürzel erst ändern, wieder auf Ursprungswert zurücksetzen und Antwort mit rein fremden Treffern erhalten
    let state = createCardCodeState("XYP", "XY123", "tcgdex:xyp-XY123");
    state = cardCodeReducer(state, { type: "input", field: "code", value: "SVI" });
    state = cardCodeReducer(state, { type: "input", field: "code", value: "XYP" });
    state = cardCodeReducer(state, { type: "lookup_result", seq: state.lookupSeq, hits: foreignHits });

    const { submittedCardId } = resolveCardCodeView(state);
    expect(submittedCardId).toBe("xyp-XY123");

    const result = await updateListing(
      {},
      makeFormData({
        offer: "sell",
        price: "19,50",
        quantity: "3",
        handover_event: "on",
        card_code: state.code,
        card_no: state.number,
        card_id: submittedCardId,
      }),
    );

    expect(result.errors).toBeUndefined();
    expect(result.done).toBe(`/marktplatz/${LISTING_ID}`);
    expect(searchByCodeMock).not.toHaveBeenCalled();
    expect(getCardInfoMock).not.toHaveBeenCalled();
    expect(rpcCalls.some((c) => c.fn === "set_listing_details")).toBe(false);
    const updateCall = rpcCalls.find((c) => c.fn === "update_listing");
    expect((updateCall?.args.p as Record<string, unknown>)?.quantity).toBe(3);
    expect((updateCall?.args.p as Record<string, unknown>)?.price_cents).toBe(1950);
  });

  it("ändert bei unveränderter Bestandskarte nur die Variante mit card_ref-Prüfung und meldet DB- oder Konfliktfehler sichtbar (#248)", async () => {
    existingListing = {
      tcg: "pokemon",
      kind: "single",
      card_ref: "tcgdex:xyp-XY123",
      card_name: "Bisaflor-EX",
      card_set: "XY Promokarten",
      card_number: "XY123",
      variant: null,
    };

    // 1. Erfolgsfall: nur variant wird geändert, mit Prüfung auf id + owner_id + card_ref (kein set_listing_details!)
    const okResult = await updateListing(
      {},
      makeFormData({
        card_code: "XYP",
        card_no: "XY123",
        card_id: "xyp-XY123",
        variant: "reverse_holo",
      }),
    );

    expect(okResult.errors).toBeUndefined();
    expect(okResult.done).toBe(`/marktplatz/${LISTING_ID}`);
    expect(searchByCodeMock).not.toHaveBeenCalled();
    expect(rpcCalls.some((c) => c.fn === "set_listing_details")).toBe(false);
    const variantUpdate = updateCalls.find((u) => "variant" in u.patch);
    expect(variantUpdate?.patch).toEqual({ variant: "reverse_holo" });
    expect(variantUpdate?.filters).toEqual([
      ["id", LISTING_ID],
      ["owner_id", "00000000-0000-4000-8000-000000000001"],
      ["card_ref", "tcgdex:xyp-XY123"],
    ]);

    // 2. Datenbankfehler beim Schreiben der Variante bricht VOR update_listing ab (keine Teilspeicherung!)
    rpcCalls.length = 0;
    updateCalls.length = 0;
    variantUpdateResult = { data: null, error: { message: "db error" } };
    const dbErrResult = await updateListing(
      {},
      makeFormData({
        quantity: "4",
        card_code: "XYP",
        card_no: "XY123",
        card_id: "xyp-XY123",
        variant: "reverse_holo",
      }),
    );
    expect(dbErrResult.done).toBeUndefined();
    expect(dbErrResult.errors?._form).toBe("generic");
    expect(rpcCalls).toEqual([]);

    // 3. Parallele Änderung der Kartenzuordnung (0 betroffene Zeilen für card_ref) bricht ebenfalls VOR update_listing ab
    rpcCalls.length = 0;
    updateCalls.length = 0;
    variantUpdateResult = { data: [], error: null };
    const staleCardResult = await updateListing(
      {},
      makeFormData({
        quantity: "4",
        card_code: "XYP",
        card_no: "XY123",
        card_id: "xyp-XY123",
        variant: "reverse_holo",
      }),
    );
    expect(staleCardResult.done).toBeUndefined();
    expect(staleCardResult.errors?.card_code).toBe("card_selection_missing");
    expect(rpcCalls).toEqual([]);
  });

  it("schlägt bei bewusster Wahl eines anderen Treffers die neue Karte regulär nach und speichert sie (#248)", async () => {
    existingListing = {
      tcg: "pokemon",
      kind: "single",
      card_ref: "tcgdex:xyp-XY123",
      card_name: "Bisaflor-EX",
      card_set: "XY Promokarten",
      card_number: "XY123",
      variant: null,
    };
    const foreignHits = [
      { id: "xy1-1", name: "Bisaflor-EX", name_en: "Venusaur EX", set: "XY", number: "1/146", image: null },
    ];
    searchByCodeMock.mockResolvedValue({
      sets: [{ id: "xy1", code: "XY", name: "XY" }],
      hits: foreignHits,
    });
    getCardInfoMock.mockResolvedValue({
      card_ref: "tcgdex:xy1-1",
      card_name: "Bisaflor-EX",
      card_name_en: "Venusaur EX",
      card_set: "XY",
      card_number: "1/146",
      card_rarity: "Ultra Rare",
      card_image: "https://assets.tcgdex.net/de/xy/xy1/1/low.webp",
    });

    const result = await updateListing(
      {},
      makeFormData({
        card_code: "PR-XY",
        card_no: "XY123",
        card_id: "xy1-1",
      }),
    );

    expect(result.errors).toBeUndefined();
    expect(result.done).toBe(`/marktplatz/${LISTING_ID}`);
    expect(searchByCodeMock).toHaveBeenCalledWith("PR-XY", "XY123", "xy1-1");
    expect(getCardInfoMock).toHaveBeenCalledWith("xy1-1");
    const detailsCall = rpcCalls.find((c) => c.fn === "set_listing_details");
    expect((detailsCall?.args.p as Record<string, unknown>)?.card_ref).toBe("tcgdex:xy1-1");
  });
});
