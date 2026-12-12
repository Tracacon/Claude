"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { LABEL_CODE_PATTERN, SALE_OUTCOMES } from "@/lib/labels-shared";
import { parseEuroToCents, UUID_PATTERN } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";

const LABEL_ERRORS = ["not_dealer", "not_found", "already_sold", "invalid_quantity", "price"] as const;
export type LabelError = (typeof LABEL_ERRORS)[number] | "generic";
const known = (message?: string): LabelError => LABEL_ERRORS.find((e) => message?.includes(e)) ?? "generic";

/** Betrag aus dem Formular: leer → null, ungültig → undefined */
function amount(raw: FormDataEntryValue | null): number | null | undefined {
  const cents = parseEuroToCents(String(raw ?? ""));
  if (cents === null) return null;
  return Number.isNaN(cents) || cents < 0 || cents > 10_000_000 ? undefined : cents;
}

/** Codes für die gewählten Inserate holen (legt fehlende Etiketten an) */
export async function makeLabels(ids: string[]): Promise<{ labels?: { id: string; code: string }[]; error?: LabelError }> {
  await requireProfile();
  const clean = [...new Set(ids)].filter((id) => UUID_PATTERN.test(id)).slice(0, 1000);
  if (clean.length === 0) return { error: "generic" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("make_labels", { p_ids: clean });
  if (error) {
    console.error("make_labels", error.message);
    return { error: known(error.message) };
  }
  return { labels: (data as { id: string; code: string }[] | null) ?? [] };
}

export type SellState = { error?: LabelError; done?: { saleId: string; left: number; outcome: string; cents: number | null } };

/** Etikett abbuchen: verkauft oder getauscht, Betrag freiwillig */
export async function sellLabel(_prev: SellState, fd: FormData): Promise<SellState> {
  await requireProfile();
  const code = String(fd.get("code") ?? "");
  const outcome = String(fd.get("outcome") ?? "");
  const quantity = Number.parseInt(String(fd.get("quantity") ?? "1"), 10);
  const cents = amount(fd.get("price"));
  if (!LABEL_CODE_PATTERN.test(code) || !(SALE_OUTCOMES as readonly string[]).includes(outcome)) return { error: "generic" };
  if (cents === undefined) return { error: "price" };
  if (!Number.isInteger(quantity) || quantity < 1) return { error: "invalid_quantity" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("label_sell", { p_code: code, p_outcome: outcome, p_price_cents: cents, p_quantity: quantity });
  if (error) {
    console.error("label_sell", error.message);
    return { error: known(error.message) };
  }
  const r = data as { sale_id: string; left: number };
  revalidatePath("/", "layout");
  return { done: { saleId: r.sale_id, left: r.left, outcome, cents } };
}

export type SaleState = { ok?: "restored" | "removed" | "price"; error?: LabelError };

/** Abbuchung rückgängig machen */
export async function undoSale(_prev: SaleState, fd: FormData): Promise<SaleState> {
  await requireProfile();
  const id = String(fd.get("id") ?? "");
  if (!UUID_PATTERN.test(id)) return { error: "generic" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("sale_undo", { p_id: id });
  if (error) {
    console.error("sale_undo", error.message);
    return { error: known(error.message) };
  }
  revalidatePath("/", "layout");
  return { ok: data === "restored" ? "restored" : "removed" };
}

/** Betrag in der Verkaufsliste nachtragen oder ändern */
export async function setSalePrice(_prev: SaleState, fd: FormData): Promise<SaleState> {
  await requireProfile();
  const id = String(fd.get("id") ?? "");
  const cents = amount(fd.get("price"));
  if (!UUID_PATTERN.test(id)) return { error: "generic" };
  if (cents === undefined) return { error: "price" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("sale_set_price", { p_id: id, p_price_cents: cents });
  if (error) {
    console.error("sale_set_price", error.message);
    return { error: known(error.message) };
  }
  revalidatePath("/[locale]/haendler/verkaeufe", "page");
  return { ok: "price" };
}
