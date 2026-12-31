"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { requireProfile } from "@/lib/auth";
import { CARD_ID_PATTERN, getCardInfo, searchByCode } from "@/lib/cards";
import {
  isUnchangedExistingCard,
  resolveSubmittedCardHit,
  type ExistingCardSnapshot,
} from "@/lib/card-hit-selection";
import { mapDbError, mapListingInsertError } from "@/lib/db-errors";
import { RedirectType } from "next/navigation";
import { parseEuroToCents, PHOTO_BUCKET, RETURN_PATTERN, STATUSES, TCGS_WITH_CARD_LOOKUP, UUID_PATTERN, photoPaths } from "@/lib/marketplace";
import { bringReturn } from "@/lib/bring";
import { pushSearchMatches } from "@/lib/push";
import { setsForCode } from "@/lib/set-codes";
import { safeAppPath } from "@/lib/nav-history";
import { createClient } from "@/lib/supabase/server";
import { listingSchema, removalReasonSchema, reportSchema, toFieldErrors, type FieldErrors, type ListingInput } from "@/lib/validation";

export type ListingFormState = { errors?: FieldErrors; values?: Record<string, string>; /** Gespeichert: hierhin wechseln */ done?: string };
export type SimpleState = { ok?: boolean; error?: string };

const FIELDS = [
  "title", "description", "tcg", "kind", "offer", "quantity", "price", "negotiable", "condition", "card_language", "variant",
  "grading", "city", "handover_event", "handover_pickup", "handover_shipping", "photos",
  "card_code", "card_no", "card_id", "estimated_value", "binder", "bulk_set", "bulk_count", "bulk_holo",
] as const;

function readForm(formData: FormData) {
  const values: Record<string, string> = {};
  for (const f of FIELDS) values[f] = String(formData.get(f) ?? "");
  values.events = formData.getAll("events").map(String).join(",");
  return values;
}

async function removePhotoFiles(ownerId: string, photoIds: string[]) {
  if (photoIds.length === 0) return;
  const supabase = await createClient();
  const { error } = await supabase.storage.from(PHOTO_BUCKET).remove(photoIds.flatMap((id) => photoPaths(ownerId, id)));
  if (error) console.error("Fotos konnten nicht gelöscht werden", error.message);
}

/**
 * Set-Kürzel und Kartennummer speichern. Bei Pokémon schlägt der Server die Karte in der
 * Kartendatenbank nach (Name deutsch und englisch, Set, Nummer, Bild), damit die Suche sie findet.
 * Wird nichts gefunden, bleiben Kürzel bzw. Set-Name und Nummer als Text erhalten.
 */
async function setTitleAuto(listingId: string, auto: boolean) {
  const supabase = await createClient();
  const { error } = await supabase.from("listings").update({ title_auto: auto }).eq("id", listingId);
  if (error) console.error("title_auto", error.message);
}

const MAX_ESTIMATED_VALUE_CENTS = 10_000_000;

/** Prüft das optionale Feld „Eigener Kartenwert (€)“ vor dem Speichern. */
function parseOptionalEstimatedValue(formData: FormData): {
  changed: boolean;
  cents: number | null;
  error?: string;
} {
  if (formData.get("estimated_value_field") !== "1") return { changed: false, cents: null };
  const raw = String(formData.get("estimated_value") ?? "").trim();
  const initialRaw = String(formData.get("estimated_value_initial") ?? "").trim();
  if (raw === initialRaw) return { changed: false, cents: null };
  if (raw === "") return { changed: true, cents: null };
  const cents = parseEuroToCents(raw);
  if (cents === null || cents < 1 || cents > MAX_ESTIMATED_VALUE_CENTS) {
    return { changed: true, cents: null, error: "invalid_price" };
  }
  return { changed: true, cents };
}

/** Speichert oder löscht den privaten eigenen Kartenwert (owner-only RPC). Gibt true bei Erfolg zurück. */
async function saveEstimatedValue(listingId: string, parsed: { changed: boolean; cents: number | null }): Promise<boolean> {
  if (!parsed.changed) return true;
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_listing_estimated_value", {
    p_listing_id: listingId,
    p_estimated_value_cents: parsed.cents,
  });
  if (error) {
    console.error("set_listing_estimated_value", error.message);
    return false;
  }
  return true;
}

async function readExistingCardSnapshot(listingId: string, ownerId: string): Promise<ExistingCardSnapshot | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("listings")
    .select("tcg, kind, card_ref, card_name, card_set, card_number, variant")
    .eq("id", listingId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) {
    console.error("readExistingCardSnapshot", error.message);
    return null;
  }
  return (data as ExistingCardSnapshot | null) ?? null;
}

type CardDetailsPlan =
  | { ok: false; field: "card_code"; error: "card_selection_missing" }
  | { ok: true; mode: "bulk"; payload: Record<string, unknown> }
  | {
      ok: true;
      mode: "unchanged";
      existing: ExistingCardSnapshot;
      nextVariant: string | null;
      variantChanged: boolean;
    }
  | { ok: true; mode: "details"; payload: Record<string, unknown> };

/**
 * Prüft und löst die Kartenzuordnung rein lesend auf, BEVOR irgendein Schreibvorgang
 * (`create_listing`, `update_listing`, Schätzwert, Binder, Fotos) ausgeführt wird.
 */
async function resolveCardDetailsPlan(
  tcg: string,
  kind: string,
  card: ListingInput["card"],
  bulk: ListingInput["bulk"] = null,
  selectedCardId?: string | null,
  existing?: ExistingCardSnapshot | null,
): Promise<CardDetailsPlan> {
  if (bulk) {
    return {
      ok: true,
      mode: "bulk",
      payload: { card_set: bulk.set ?? "", bulk_count: bulk.count, bulk_holo: bulk.holo },
    };
  }
  if (
    existing &&
    isUnchangedExistingCard(existing, {
      tcg,
      kind,
      isBulk: false,
      code: card.code,
      number: card.number,
      selectedCardId,
    })
  ) {
    const nextVariant = card.variant ?? null;
    const prevVariant = existing.variant ?? null;
    return {
      ok: true,
      mode: "unchanged",
      existing,
      nextVariant,
      variantChanged: nextVariant !== prevVariant,
    };
  }

  let p: Record<string, unknown> = {};
  // Japanische Karten stehen nur auf der offiziellen Seite. Antwortet sie gerade nicht, wird mit Kürzel und Nummer
  // gespeichert, aber ohne Kartenbild, statt das Speichern zu verweigern
  const japanese = !existing && /^jp-\d+$/.test(selectedCardId?.trim() ?? "");
  const hasExplicitSelection = !japanese && typeof selectedCardId === "string" && selectedCardId.trim().length > 0;
  if (card.code || card.number) {
    const known = card.code ? setsForCode(card.code) : [];
    p = { card_set: known[0]?.name ?? card.code, card_number: card.number };
    if (TCGS_WITH_CARD_LOOKUP.includes(tcg) && card.code && card.number) {
      try {
        const found = await searchByCode(card.code, card.number, selectedCardId);
        const chosen = resolveSubmittedCardHit(found.hits, selectedCardId);
        if (hasExplicitSelection && !chosen) {
          return { ok: false, field: "card_code", error: "card_selection_missing" };
        }
        const info = chosen && CARD_ID_PATTERN.test(chosen.id) ? await getCardInfo(chosen.id) : null;
        if (hasExplicitSelection && !info) {
          return { ok: false, field: "card_code", error: "card_selection_missing" };
        }
        if (info) p = info;
        else if (japanese) p = { ...p, card_set: card.code };
        else if (found.sets[0]) p = { ...p, card_set: found.sets[0].name };
      } catch (e) {
        console.error("Kartendatenbank", e instanceof Error ? e.message : e);
        if (hasExplicitSelection) {
          return { ok: false, field: "card_code", error: "card_selection_missing" };
        }
      }
    }
  }
  if (card.variant) p = { ...p, variant: card.variant };
  return { ok: true, mode: "details", payload: p };
}

/** Aktualisiert bei unveränderter Bestandskarte ausschließlich `variant` mit atomarer `card_ref`-Prüfung. */
async function updateVariantForUnchangedCard(
  listingId: string,
  ownerId: string,
  expectedCardRef: string,
  nextVariant: string | null,
): Promise<{ ok: true } | { ok: false; field: "_form" | "card_code"; error: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("listings")
    .update({ variant: nextVariant })
    .eq("id", listingId)
    .eq("owner_id", ownerId)
    .eq("card_ref", expectedCardRef)
    .select("id");
  if (error) {
    console.error("listings.update (Variante)", error.message);
    return { ok: false, field: "_form", error: mapDbError(error) };
  }
  if (!Array.isArray(data) || data.length === 0) {
    return { ok: false, field: "card_code", error: "card_selection_missing" };
  }
  return { ok: true };
}

/** Wendet den vorab geprüften Kartendetail-Plan auf das gespeicherte Inserat an. */
async function applyCardDetailsPlan(
  listingId: string,
  plan: Exclude<CardDetailsPlan, { ok: false }>,
  titleAuto = false,
): Promise<{ ok: true } | { ok: false; field: "_form" | "card_code"; error: string }> {
  const supabase = await createClient();
  if (plan.mode === "bulk") {
    const { error } = await supabase.rpc("set_listing_details", { p_id: listingId, p: plan.payload });
    if (error) {
      console.error("set_listing_details (Bulk)", error.message);
      return { ok: false, field: "_form", error: mapDbError(error) };
    }
    return { ok: true };
  }
  if (plan.mode === "unchanged") {
    if (titleAuto && plan.existing.card_name) {
      const title = [plan.existing.card_name, plan.existing.card_number].filter(Boolean).join(" ").slice(0, 100);
      const { error: e2 } = await supabase.from("listings").update({ title }).eq("id", listingId);
      if (e2) console.error("Titel aus Bestandskarte", e2.message);
    }
    return { ok: true };
  }

  const { error } = await supabase.rpc("set_listing_details", { p_id: listingId, p: plan.payload });
  if (error) {
    console.error("set_listing_details", error.message);
    return { ok: false, field: "_form", error: mapDbError(error) };
  }
  // Automatischer Titel: Kartenname aus der Kartendatenbank übernehmen, falls gefunden
  const name = typeof plan.payload.card_name === "string" ? plan.payload.card_name : null;
  if (titleAuto && name) {
    const title = [name, plan.payload.card_number].filter(Boolean).join(" ").slice(0, 100);
    const { error: e2 } = await supabase.from("listings").update({ title }).eq("id", listingId);
    if (e2) console.error("Titel aus Kartendatenbank", e2.message);
  }
  return { ok: true };
}

/** Binder der Karte setzen (Feld "binder" im Formular; leer = ohne Binder) */
async function saveBinder(listingId: string, binder: string | null, formData: FormData): Promise<string | null> {
  if (formData.get("binder_field") !== "1") return null;
  const supabase = await createClient();
  // Aus einem leeren Fach im Binder ("+") kommt das gewünschte Fach mit
  const raw = Number(formData.get("pocket"));
  const pocket = binder && Number.isInteger(raw) && raw >= 0 && raw <= 8999 && formData.get("pocket") !== "" ? raw : null;
  let { error } = await supabase.rpc("set_listing_binder", { p_listing: listingId, p_binder: binder, p_pocket: pocket });
  // Fach inzwischen belegt: ins nächste freie Fach
  if (error && pocket !== null) ({ error } = await supabase.rpc("set_listing_binder", { p_listing: listingId, p_binder: binder, p_pocket: null }));
  if (error) console.error("set_listing_binder", error.message);
  return error ? mapDbError(error) : null;
}

/** Rücksprungziel aus dem Formular, nur eigene erlaubte Seiten */
function returnTarget(formData: FormData) {
  const r = String(formData.get("return_to") ?? "");
  return RETURN_PATTERN.test(r) ? r : bringReturn(r);
}

/** Termine, zu denen die Karte mitgebracht wird (Kästchen "events" im Formular) */
async function saveListingEvents(listingId: string, formData: FormData) {
  if (formData.get("events_field") !== "1") return true;
  const ids = [...new Set(formData.getAll("events").map(String).filter((x) => UUID_PATTERN.test(x)))];
  if (ids.length > 10) return false;
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_listing_events", { p_listing: listingId, p_events: ids });
  if (error) console.error("set_listing_events", error.message);
  return !error;
}

export async function createListing(_prev: ListingFormState, formData: FormData): Promise<ListingFormState> {
  const me = await requireProfile();
  const values = readForm(formData);
  const parsed = listingSchema.safeParse(values);
  const estimated = parseOptionalEstimatedValue(formData);
  if (!parsed.success || estimated.error) {
    const errors = parsed.success ? {} : toFieldErrors(parsed.error);
    if (estimated.error) errors.estimated_value = estimated.error;
    return { errors, values };
  }

  const { card, bulk, binder, title_auto, ...listing } = parsed.data;
  const cardPlan = await resolveCardDetailsPlan(listing.tcg, listing.kind, card, bulk, values.card_id, null);
  if (!cardPlan.ok) {
    return { errors: { [cardPlan.field]: cardPlan.error }, values };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_listing", { p: listing });
  if (error || !data) {
    const target = listing.status === "collection" ? "collection" : "market";
    return { errors: { _form: error ? mapListingInsertError(error, target) : "generic" }, values };
  }
  // Erst die Karte nachschlagen: Eine erkannte Karte darf im Marktplatz ohne eigenen Titel stehen
  const cardDetails = await applyCardDetailsPlan(data as string, cardPlan, title_auto);
  if (title_auto) await setTitleAuto(data as string, true);
  const estimatedSaved = await saveEstimatedValue(data as string, estimated);
  await saveBinder(data as string, binder, formData); // neue Karten liegen noch in keinem Binder, es gibt nichts zu schützen
  const eventsSaved = await saveListingEvents(data as string, formData);
  // Passende Suchaufträge anderer Mitglieder: Mitteilung aufs Handy
  pushSearchMatches(data as string);

  revalidatePath("/", "layout");
  // Liegt die neue Karte in einem Binder, geht es zurück zum Binder. Das Formular wechselt
  // selbst dorthin (zurück bzw. ersetzend), damit "Zurück" nicht wieder im Formular landet.
  const requested = returnTarget(formData);
  const retryParams = new URLSearchParams();
  if (!eventsSaved) retryParams.set("terminfehler", "1");
  if (!estimatedSaved) retryParams.set("wertfehler", "1");
  if (!cardDetails.ok) retryParams.set("kartenfehler", "1");
  if (retryParams.size > 0) {
    if (requested) retryParams.set("zurueck", requested);
    return { done: `/marktplatz/${data as string}/bearbeiten?${retryParams.toString()}` };
  }
  const target = binder && !bringReturn(requested ?? "") ? `/u/${me.nickname}/binder/${binder}` : requested;
  return { done: target ?? `/marktplatz/${data as string}` };
}

export async function updateListing(_prev: ListingFormState, formData: FormData): Promise<ListingFormState> {
  const profile = await requireProfile();
  const id = String(formData.get("id") ?? "");
  const values = readForm(formData);
  if (!UUID_PATTERN.test(id)) return { errors: { _form: "generic" }, values };
  const parsed = listingSchema.safeParse(values);
  const estimated = parseOptionalEstimatedValue(formData);
  if (!parsed.success || estimated.error) {
    const errors = parsed.success ? {} : toFieldErrors(parsed.error);
    if (estimated.error) errors.estimated_value = estimated.error;
    return { errors, values };
  }

  const { card, bulk, binder, title_auto, ...listing } = parsed.data;
  const existingCard = await readExistingCardSnapshot(id, profile.id);
  // Kartenauswahl ZUERST prüfen, bevor irgendein Schreibvorgang auf der Datenbank passiert.
  const cardPlan = await resolveCardDetailsPlan(listing.tcg, listing.kind, card, bulk, values.card_id, existingCard);
  if (!cardPlan.ok) {
    return { errors: { [cardPlan.field]: cardPlan.error }, values };
  }

  // Variantenänderung auf unveränderter Karte VOR update_listing mit card_ref-Prüfung ausführen,
  // damit ein Variantenkonflikt (oder DB-Fehler) keinerlei andere Felder (Menge/Preis/Titel) teilspeichert.
  const variantPreUpdated = cardPlan.mode === "unchanged" && cardPlan.variantChanged;
  if (variantPreUpdated) {
    const vRes = await updateVariantForUnchangedCard(
      id,
      profile.id,
      cardPlan.existing.card_ref ?? "",
      cardPlan.nextVariant,
    );
    if (!vRes.ok) {
      return { errors: { [vRes.field]: vRes.error }, values };
    }
  }

  const supabase = await createClient();
  // Eigener Titel: zuerst als echt markieren, damit Tausch/Verkauf ihn akzeptiert
  if (!title_auto) await setTitleAuto(id, false);
  const { data, error } = await supabase.rpc("update_listing", { p_id: id, p: listing });
  if (error) {
    if (variantPreUpdated) {
      await updateVariantForUnchangedCard(id, profile.id, cardPlan.existing.card_ref ?? "", cardPlan.existing.variant);
    }
    return { errors: { _form: mapDbError(error) }, values };
  }
  const cardDetails = await applyCardDetailsPlan(id, cardPlan, title_auto);
  if (title_auto) await setTitleAuto(id, true);
  const estimatedSaved = await saveEstimatedValue(id, estimated);
  const binderError = await saveBinder(id, binder, formData);

  await removePhotoFiles(profile.id, (data as string[] | null) ?? []);
  const eventsSaved = await saveListingEvents(id, formData);
  pushSearchMatches(id);
  revalidatePath("/", "layout");
  if (!cardDetails.ok || !estimatedSaved || binderError) {
    const errors: FieldErrors = {};
    if (!cardDetails.ok) errors[cardDetails.field] = cardDetails.error;
    if (!estimatedSaved) errors.estimated_value = "estimated_value_save_failed";
    if (binderError) errors.binder = binderError;
    return { errors, values };
  }
  if (!eventsSaved) return { done: `/marktplatz/${id}/bearbeiten?terminfehler=1` };
  const target = returnTarget(formData);
  return { done: target ?? `/marktplatz/${id}` };
}

export async function setListingStatus(_prev: SimpleState, formData: FormData): Promise<SimpleState> {
  await requireProfile();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!UUID_PATTERN.test(id) || !STATUSES.includes(status as never) || status === "removed") return { error: "generic" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_listing_status", { p_id: id, p_status: status });
  if (error) return { error: mapDbError(error) };
  if (status === "active") pushSearchMatches(id);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Eine eigene Karte samt Fotos löschen, mit Grund (getauscht, verkauft, verschenkt, sonstiges) */
async function removeOwnListing(id: string, reasonInput: unknown): Promise<string | null> {
  const profile = await requireProfile();
  if (!UUID_PATTERN.test(id)) return "generic";
  const reason = removalReasonSchema.safeParse(reasonInput);
  if (!reason.success) return "removal_reason_required";
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("remove_listing", { p_id: id, p_reason: reason.data });
  if (error) return mapDbError(error);
  await removePhotoFiles(profile.id, (data as string[] | null) ?? []);
  revalidatePath("/", "layout");
  return null;
}

/** Löschen aus dem Schnellmenü im Binder: ohne Weiterleitung, man bleibt auf der Binderseite */
export async function quickDelete(listingId: string, reason: string): Promise<{ error?: string }> {
  const error = await removeOwnListing(listingId, reason);
  return error ? { error } : {};
}

/** Entfernen aus Sammlung bzw. Marktplatz auf der Kartenseite */
export async function deleteListing(_prev: SimpleState, formData: FormData): Promise<SimpleState> {
  const id = String(formData.get("id") ?? "");
  const error = await removeOwnListing(id, formData.get("reason") ?? "");
  if (error) return { error };
  // Zurück dorthin, wo die Karte geöffnet wurde (z. B. in den Binder, der seine Seite selbst wieder aufschlägt)
  const back = safeAppPath(formData.get("back"));
  const locale = await getLocale();
  return redirect({ href: back && !back.startsWith(`/marktplatz/${id}`) ? back : "/profil", locale }, RedirectType.replace);
}

export async function reportContent(_prev: SimpleState, formData: FormData): Promise<SimpleState> {
  await requireProfile();
  const listingId = String(formData.get("listingId") ?? "") || null;
  const profileId = String(formData.get("profileId") ?? "") || null;
  if ((listingId && !UUID_PATTERN.test(listingId)) || (profileId && !UUID_PATTERN.test(profileId)) || !(listingId || profileId)) {
    return { error: "generic" };
  }
  const parsed = reportSchema.safeParse({ reason: formData.get("reason") ?? "", details: String(formData.get("details") ?? "") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "generic" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("report_content", {
    p_listing_id: listingId,
    p_profile_id: profileId,
    p_reason: parsed.data.reason,
    p_details: parsed.data.details,
  });
  if (error) return { error: mapDbError(error) };
  return { ok: true };
}

/**
 * Schnell markieren aus dem Binder: Tausch, Verkauf (mit Preis), Verkauf oder Tausch, Verschenken
 * oder zurück in die Sammlung. Fehlende Angaben meldet die Datenbank (z. B. Rückseite, Titel).
 */
export async function quickMark(listingId: string, offer: string, price: string, negotiable: boolean): Promise<{ error?: string }> {
  await requireProfile();
  if (!UUID_PATTERN.test(listingId) || !["collection", "trade", "sell", "sell_or_trade", "gift"].includes(offer)) return { error: "generic" };
  let cents: number | null = null;
  if (offer === "sell" || offer === "sell_or_trade") {
    cents = parseEuroToCents(price);
    if (cents === null) return { error: "price_required" };
    if (Number.isNaN(cents) || cents < 0 || cents > 10_000_000) return { error: "invalid_price" };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("quick_mark", { p_id: listingId, p_offer: offer, p_price_cents: cents, p_negotiable: negotiable });
  if (error) return { error: mapDbError(error) };
  if (offer !== "collection") pushSearchMatches(listingId);
  revalidatePath("/", "layout");
  return {};
}
