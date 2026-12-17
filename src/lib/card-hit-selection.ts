import type { CardHit } from "@/lib/marketplace";
import { SET_CODES } from "@/lib/set-codes";

/** Set-Kürzel fürs Formular und den Server-Abgleich: aus der gespeicherten Karte (Pokémon) oder dem Set-Text. */
export function cardCodeOf(ref: string | null, set: string | null): string {
  const setId = ref?.replace(/^tcgdex:/, "").replace(/-[^-]+$/, "");
  const known = setId ? SET_CODES.find((s) => s.id === setId) : SET_CODES.find((s) => s.name === set);
  return known?.code ?? set ?? "";
}

export interface ExistingCardSnapshot {
  tcg: string | null;
  kind: string | null;
  card_ref: string | null;
  card_name: string | null;
  card_name_en: string | null;
  card_set: string | null;
  card_number: string | null;
  card_rarity: string | null;
  card_image: string | null;
  variant: string | null;
  grading_company?: string | null;
  grading_grade?: number | string | null;
  sealed_type?: string | null;
}

function normalizeCode(value: string | null | undefined): string {
  return (value ?? "").trim().toUpperCase().replace(/\s+/g, "");
}

function normalizeNumber(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/\s+/g, "");
}

function normalizeCardId(value: string | null | undefined): string {
  return (value ?? "").trim().replace(/^tcgdex:/, "");
}

/**
 * Prüft beim Bearbeiten, ob die bestehende Kartenzuordnung unverändert beibehalten werden soll
 * (gleiche `card_ref`, gleiches TCG/Art sowie unverändertes Set-Kürzel und unveränderte Nummer).
 * In diesem Fall darf eine reine Mengen-, Preis- oder Variantenänderung nicht an einem erneuten
 * Nachschlagen in der Kartendatenbank scheitern.
 */
export function isUnchangedExistingCard(
  existing: ExistingCardSnapshot | null | undefined,
  next: {
    tcg: string;
    kind: string;
    isBulk: boolean;
    code: string | null;
    number: string | null;
    selectedCardId: string | null | undefined;
  },
): boolean {
  if (!existing || next.isBulk) return false;
  const existingId = normalizeCardId(existing.card_ref);
  const submittedId = normalizeCardId(next.selectedCardId);
  if (!existingId || submittedId !== existingId) return false;
  if (existing.tcg !== next.tcg || existing.kind !== next.kind) return false;
  const expectedCode = normalizeCode(cardCodeOf(existing.card_ref, existing.card_set));
  const expectedNumber = normalizeNumber(existing.card_number);
  return normalizeCode(next.code) === expectedCode && normalizeNumber(next.number) === expectedNumber;
}

/** Baut die vollständige `set_listing_details`-Nutzlast mit erhaltenen Kartenfeldern und neuer Variante. */
export function preservedCardDetailsPayload(
  existing: ExistingCardSnapshot,
  variant: string | null,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (existing.card_ref) payload.card_ref = existing.card_ref;
  if (existing.card_name) payload.card_name = existing.card_name;
  if (existing.card_name_en) payload.card_name_en = existing.card_name_en;
  if (existing.card_set) payload.card_set = existing.card_set;
  if (existing.card_number) payload.card_number = existing.card_number;
  if (existing.card_rarity) payload.card_rarity = existing.card_rarity;
  if (existing.card_image) payload.card_image = existing.card_image;
  if (existing.grading_company) payload.grading_company = existing.grading_company;
  if (existing.grading_grade !== null && existing.grading_grade !== undefined && existing.grading_grade !== "") {
    payload.grading_grade = String(existing.grading_grade);
  }
  if (existing.sealed_type) payload.sealed_type = existing.sealed_type;
  if (variant) payload.variant = variant;
  return payload;
}

/**
 * Wählt den passenden Kartentreffer beim Speichern aus:
 * - Ohne explizite `selectedCardId`: erster Treffer (`hits[0]`) oder `null`.
 * - Mit explizit gewählter `selectedCardId`: ausschließlich exakter Treffer –
 *   fehlt diese Kennung beim erneuten Nachschlagen, wird NICHT still Ersatztreffer 1 gespeichert.
 */
export function resolveSubmittedCardHit(
  hits: readonly CardHit[],
  selectedCardId: string | null | undefined,
): CardHit | null {
  const clean = typeof selectedCardId === "string" ? selectedCardId.trim().replace(/^tcgdex:/, "") : "";
  if (!clean) return hits[0] ?? null;
  return hits.find((h) => h.id === clean) ?? null;
}

/**
 * Wählt aus den Suchtreffern den zuletzt gewählten bzw. bereits gespeicherten Treffer.
 * Bei `allowFallback = false` (Bestandskarte mit unverändertem Kürzel/Nummer ohne bewusste Neuauswahl)
 * wird NIEMALS still auf einen fremden ersten Treffer zurückgefallen — auch nicht bei `preferredId: null`.
 */
export function pickCardHit(
  hits: CardHit[],
  preferredId?: string | null,
  options?: { allowFallback?: boolean },
): CardHit | null {
  if (hits.length === 0) return null;
  if (preferredId) {
    const clean = preferredId.replace(/^tcgdex:/, "");
    const exact = hits.find((h) => h.id === clean);
    if (exact) return exact;
  }
  if (options?.allowFallback === false) return null;
  return hits[0];
}

/**
 * Wert für das versteckte `card_id`-Feld:
 * - Sobald ein Treffer vorliegt, dessen ID.
 * - Solange die asynchrone Vorschau-Suche noch läuft oder fehlschlägt, bleibt bei unverändertem
 *   Set-Kürzel und unveränderter Nummer die bestehende `initialCardId` erhalten (schnelles Speichern
 *   umgeht den Schutz in `saveCardDetails` nicht).
 */
export function hiddenCardIdValue(opts: {
  foundId: string | null;
  selectedId: string | null;
  code: string;
  number: string;
  initialCode: string;
  initialNumber: string;
  initialCardId?: string;
}): string {
  if (opts.foundId) return opts.foundId;
  const sameInputs =
    opts.code.trim() === opts.initialCode.trim() &&
    opts.number.trim() === opts.initialNumber.trim();
  if (sameInputs) {
    if (opts.selectedId) return opts.selectedId;
    if (opts.initialCardId) return opts.initialCardId.replace(/^tcgdex:/, "");
  }
  return "";
}

export interface CardCodeState {
  code: string;
  number: string;
  initialCode: string;
  initialNumber: string;
  initialCardId: string | null;
  hits: CardHit[];
  selectedId: string | null;
  userPicked: boolean;
  searched: boolean;
  /** Wird synchron bei jeder Eingabe/Scan-Änderung erhöht, damit verspätete Antworten verworfen werden. */
  lookupSeq: number;
}

export type CardCodeAction =
  | { type: "input"; field: "code" | "number"; value: string }
  | { type: "scan"; code: string; number: string }
  | { type: "pick"; id: string }
  | { type: "lookup_result"; seq: number; hits: CardHit[] }
  | { type: "lookup_error"; seq: number };

export function createCardCodeState(
  initialCode: string,
  initialNumber: string,
  initialCardId?: string,
): CardCodeState {
  const cleanInitialId = initialCardId ? initialCardId.replace(/^tcgdex:/, "") : null;
  return {
    code: initialCode,
    number: initialNumber,
    initialCode,
    initialNumber,
    initialCardId: cleanInitialId,
    hits: [],
    selectedId: cleanInitialId,
    userPicked: false,
    searched: false,
    lookupSeq: 0,
  };
}

export function shouldPreserveExistingCard(state: CardCodeState): boolean {
  const sameInitialInputs =
    state.code.trim() === state.initialCode.trim() &&
    state.number.trim() === state.initialNumber.trim();
  return Boolean(state.initialCardId && sameInitialInputs && !state.userPicked);
}

export function resolveCardCodeView(state: CardCodeState) {
  const preserveExisting = shouldPreserveExistingCard(state);
  const preferredId = state.selectedId ?? (preserveExisting ? state.initialCardId : null);
  const found = pickCardHit(state.hits, preferredId, { allowFallback: !preserveExisting });
  const submittedCardId = hiddenCardIdValue({
    foundId: found?.id ?? null,
    selectedId: preferredId,
    code: state.code,
    number: state.number,
    initialCode: state.initialCode,
    initialNumber: state.initialNumber,
    initialCardId: state.initialCardId ?? undefined,
  });
  return { preserveExisting, preferredId, found, submittedCardId };
}

export function cardCodeReducer(state: CardCodeState, action: CardCodeAction): CardCodeState {
  switch (action.type) {
    case "input":
      return {
        ...state,
        [action.field]: action.value,
        hits: [],
        selectedId: null,
        userPicked: false,
        searched: false,
        lookupSeq: state.lookupSeq + 1,
      };
    case "scan":
      return {
        ...state,
        code: action.code,
        number: action.number,
        hits: [],
        selectedId: null,
        userPicked: true,
        searched: false,
        lookupSeq: state.lookupSeq + 1,
      };
    case "pick":
      return {
        ...state,
        selectedId: action.id,
        userPicked: true,
      };
    case "lookup_result": {
      if (action.seq !== state.lookupSeq) return state;
      const preserveExisting = shouldPreserveExistingCard(state);
      const preferredId = state.selectedId ?? (preserveExisting ? state.initialCardId : null);
      const matched = pickCardHit(action.hits, preferredId, { allowFallback: !preserveExisting });
      return {
        ...state,
        hits: action.hits,
        selectedId: matched ? matched.id : preserveExisting ? preferredId : null,
        searched: true,
      };
    }
    case "lookup_error":
      if (action.seq !== state.lookupSeq) return state;
      return {
        ...state,
        hits: [],
        searched: false,
      };
  }
}
