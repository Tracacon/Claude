import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cardCodeReducer,
  createCardCodeState,
  resolveCardCodeView,
} from "@/lib/card-hit-selection";

const rpcCalls: { fn: string; args: Record<string, unknown> }[] = [];
let rpcBehavior: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }> =
  async () => ({ data: null, error: null });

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
      update: vi.fn(() => ({ eq: vi.fn(async () => ({ error: null })) })),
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
  searchByCodeMock.mockReset();
  getCardInfoMock.mockReset();
  rpcBehavior = async (fn) => {
    if (fn === "create_listing") return { data: LISTING_ID, error: null };
    if (fn === "update_listing") return { data: [], error: null };
    return { data: null, error: null };
  };
});

describe("Speichervorgang Karte bearbeiten / anlegen (#250/#253)", () => {
  it("lässt bestehende Kartenzuordnung unverändert (kein set_listing_details!) und meldet Fehler, wenn explizit gewählter Treffer beim Nachschlagen fehlt", async () => {
    searchByCodeMock.mockResolvedValue({
      sets: [{ id: "xy1", code: "XY", name: "XY" }],
      hits: [
        { id: "xy1-1", name: "Bisaflor-EX", name_en: "Venusaur EX", set: "XY", number: "1/146", image: null },
      ],
    });

    const result = await updateListing({}, makeFormData({ card_id: "xyp-XY999" }));

    expect(result.done).toBeUndefined();
    expect(result.errors?.card_code).toBe("card_selection_missing");
    // Kritisch: set_listing_details darf NICHT mit Teilobjekt gerufen werden (würde card_ref/card_image auf NULL setzen!)
    expect(rpcCalls.some((c) => c.fn === "set_listing_details")).toBe(false);
    // Und Ersatztreffer 1 (xy1-1) darf NICHT still nachgeladen werden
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

  it("schützt nach Kürzel-Änderung + Rücksetzen auf den Ursprungswert die bestehende Zuordnung bis ins Speichern (#260)", async () => {
    const foreignHits = [
      { id: "xy1-1", name: "Bisaflor-EX", name_en: "Venusaur EX", set: "XY", number: "1/146", image: null },
    ];
    searchByCodeMock.mockResolvedValue({
      sets: [{ id: "xy1", code: "XY", name: "XY" }],
      hits: foreignHits,
    });

    // Eingabe ändern, auf Ursprungswert zurücksetzen und Antwort mit rein fremden Treffern erhalten
    let state = createCardCodeState("PR-XY", "XY123", "tcgdex:xyp-XY123");
    state = cardCodeReducer(state, { type: "input", field: "code", value: "SV01" });
    state = cardCodeReducer(state, { type: "input", field: "code", value: "PR-XY" });
    state = cardCodeReducer(state, { type: "lookup_result", seq: state.lookupSeq, hits: foreignHits });

    const { submittedCardId } = resolveCardCodeView(state);
    expect(submittedCardId).toBe("xyp-XY123");

    const result = await updateListing(
      {},
      makeFormData({ card_code: state.code, card_no: state.number, card_id: submittedCardId }),
    );
    expect(result.done).toBeUndefined();
    expect(result.errors?.card_code).toBe("card_selection_missing");
    expect(rpcCalls.some((c) => c.fn === "set_listing_details")).toBe(false);
    expect(getCardInfoMock).not.toHaveBeenCalled();
  });
});
