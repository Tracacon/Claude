"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getMyProfile, usesScanCredit } from "@/lib/auth";
import { getCardPrices } from "@/lib/card-prices";
import type { CardPrices } from "@/lib/card-prices-shared";
import { CARD_ID_PATTERN, getCardInfo } from "@/lib/cards";
import { mapListingInsertError } from "@/lib/db-errors";
import { CARD_LANGUAGES, CONDITIONS, UUID_PATTERN, VARIANTS, type CardInfo } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";
import { MAX_SCAN_BATCH, arrangeBinderCopies } from "@/lib/scan-binder-placement";

/** Höchstens so viele Karten auf einmal speichern */
const MAX_SAVE = 300;
const CHUNK = MAX_SCAN_BATCH;

const cardSchema = z.object({
  id: z.string().regex(CARD_ID_PATTERN),
  language: z.enum(CARD_LANGUAGES).nullable(),
  variant: z.enum(VARIANTS).nullable(),
  condition: z.enum(CONDITIONS, { message: "condition_required" }),
  quantity: z.number().int().min(1).max(999),
  pocket: z.number().int().min(0).max(8999).nullable(),
  /** Kennung des gespeicherten Scan-Fotos (Lernen aus Nutzerfotos), falls vorhanden */
  learn: z.string().regex(UUID_PATTERN).nullish(),
});

const saveSchema = z.object({
  binder: z.string().regex(UUID_PATTERN).nullable(),
  separateCopies: z.boolean().optional(),
  cards: z.array(cardSchema).min(1).max(MAX_SAVE),
});

export type ScannedCardInput = z.input<typeof cardSchema>;
export type SaveScannedResult = { ok: true; count: number; target: string } | { error: string };

/** Mehrere Aufgaben gleichzeitig, aber nicht zu viele auf einmal */
async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/**
 * Gescannte Karten in die Sammlung (und auf Wunsch in einen Binder) legen.
 * Gleiche Karten in gleicher Sprache, Variante und Zustand werden zusammengefasst (Anzahl),
 * außer sie sollen in ein bestimmtes Fach.
 */
export async function saveScannedCards(input: { binder: string | null; cards: ScannedCardInput[]; separateCopies?: boolean }): Promise<SaveScannedResult> {
  const profile = await getMyProfile();
  if (!profile?.nickname) return { error: "not_authenticated" };
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) {
    const conditionMissing = parsed.error.issues.some((i) => i.path.at(-1) === "condition");
    return { error: conditionMissing ? "condition_required" : "generic" };
  }
  const { binder, cards, separateCopies } = parsed.data;
  const spread = !!(binder && separateCopies);
  if (spread && cards.reduce((sum, card) => sum + card.quantity, 0) > MAX_SCAN_BATCH) {
    return { error: "scan_spread_limit" };
  }

  // Zusammenfassen
  const merged: typeof cards = [];
  for (const c of cards) {
    const same = c.pocket === null && merged.find((m) => m.pocket === null && m.id === c.id && m.language === c.language && m.variant === c.variant && m.condition === c.condition);
    if (same) same.quantity = Math.min(999, same.quantity + c.quantity);
    else merged.push({ ...c });
  }

  // Kartendaten (Name deutsch und englisch, Set, Nummer, Bild) aus der Kartendatenbank
  const ids = [...new Set(merged.map((c) => c.id))];
  const infos = await mapLimit(ids, 6, (id) => getCardInfo(id).catch(() => null));
  const infoById = new Map<string, CardInfo | null>(ids.map((id, i) => [id, infos[i]]));
  if (merged.some((c) => !infoById.get(c.id))) return { error: "card_search_failed" };

  const rows = merged.map((c) => ({
    ...infoById.get(c.id)!,
    card_language: c.language ?? "",
    variant: c.variant ?? "",
    condition: c.condition,
    quantity: c.quantity,
    pocket: c.pocket,
  }));

  const placement = arrangeBinderCopies(rows, spread);
  const supabase = await createClient();
  for (let i = 0; i < placement.length; i += CHUNK) {
    const { error } = await supabase.rpc("add_scanned_cards", { p_binder: binder, p_cards: placement.slice(i, i + CHUNK) });
    if (error) return { error: mapListingInsertError(error, "collection") };
  }

  // Lernen aus Nutzerfotos: Zu welchem gespeicherten Foto gehört welche Karte? (Fehler stören das Speichern nicht)
  const learned = cards.filter((c) => c.learn).map((c) => ({ id: c.learn, card: c.id, lang: c.language ?? "" }));
  if (learned.length > 0) {
    const { error } = await supabase.rpc("confirm_scan_learning_photos", { p_items: learned });
    if (error) console.error("Lernfotos (bestätigt)", error.message);
  }

  // Bestätigte Scans belohnen: je 5 Karten 1 Scan zurück (zählt nie mehr Karten als gescannt)
  if (usesScanCredit(profile)) {
    const { error } = await supabase.rpc("confirm_scanned_cards", { p_count: cards.length });
    if (error) console.error("Scan-Guthaben (bestätigt)", error.message);
  }

  revalidatePath("/", "layout");
  return {
    ok: true,
    count: rows.reduce((n, r) => n + r.quantity, 0),
    target: binder ? `/u/${profile.nickname}/binder/${binder}` : "/profil",
  };
}

/** Cardmarket-Preise für mehrere Karten (für die Übersicht nach dem Scannen) */
export async function cardPricesMany(ids: string[]): Promise<Record<string, CardPrices | null>> {
  const profile = await getMyProfile();
  if (!profile?.nickname || !Array.isArray(ids)) return {};
  const wanted = [...new Set(ids.filter((x) => typeof x === "string" && CARD_ID_PATTERN.test(x)))].slice(0, MAX_SAVE);
  const prices = await mapLimit(wanted, 6, (id) => getCardPrices(id));
  return Object.fromEntries(wanted.map((id, i) => [id, prices[i]]));
}
