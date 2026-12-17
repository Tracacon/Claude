"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { requireProfile } from "@/lib/auth";
import { CARD_ID_PATTERN, getCardInfo, searchByCode } from "@/lib/cards";
import {
  isUnchangedExistingCard,
  preservedCardDetailsPayload,
  resolveSubmittedCardHit,
  type ExistingCardSnapshot,
} from "@/lib/card-hit-selection";
import { mapDbError } from "@/lib/db-errors";
import { RedirectType } from "next/navigation";
import { parseEuroToCents, PHOTO_BUCKET, RETURN_PATTERN, STATUSES, TCGS_WITH_CARD_LOOKUP, UUID_PATTERN, photoPaths } from "@/lib/marketplace";
import { bringReturn } from "@/lib/bring";
import { pushSearchMatches } from "@/lib/push";
import { setsForCode } from "@/lib/set-codes";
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
    .select(
      "tcg, kind, card_ref, card_name, card_name_en, card_set, card_number, card_rarity, card_image, variant, grading_company, grading_grade, sealed_type",
    )
    .eq("id", listingId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) {
    console.error("readExistingCardSnapshot", error.message);
    return null;
  }
  return (data as ExistingCardSnapshot | null) ?? null;
}

async function saveCardDetails(
  listingId: string,
  tcg: string,
  kind: string,
  card: ListingInput["card"],
  titleAuto = false,
  bulk: ListingInput["bulk"] = null,
  selectedCardId?: string | null,
  existing?: ExistingCardSnapshot | null,
): Promise<{ ok: true } | { ok: false; error: "card_selection_missing" }> {
  let p: Record<string, unknown> = {};
  // Bulk: Set-Name, ungefähre Anzahl Karten, mit/ohne Holos (keine einzelne Karte nachschlagen)
  if (bulk) {
    const supabase = await createClient();
    const { error } = await supabase.rpc("set_listing_details", {
      p_id: listingId,
      p: { card_set: bulk.set ?? "", bulk_count: bulk.count, bulk_holo: bulk.holo },
    });
    if (error) console.error("set_listing_details (Bulk)", error.message);
    return { ok: true };
  }
  // Bestehende Kartenzuordnung beim Bearbeiten unverändert behalten:
  // reine Mengen-, Preis-, Angebots- oder Variantenänderungen dürfen nicht an der externen Kartensuche scheitern.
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
    const supabase = await createClient();
    if (nextVariant !== prevVariant) {
      const preserved = preservedCardDetailsPayload(existing, nextVariant);
      const { error } = await supabase.rpc("set_listing_details", { p_id: listingId, p: preserved });
      if (error) console.error("set_listing_details (Variante)", error.message);
    }
    if (titleAuto && existing.card_name) {
      const title = [existing.card_name, existing.card_number].filter(Boolean).join(" ").slice(0, 100);
      const { error: e2 } = await supabase.from("listings").update({ title }).eq("id", listingId);
      if (e2) console.error("Titel aus Bestandskarte", e2.message);
    }
    return { ok: true };
  }
  const hasExplicitSelection = typeof selectedCardId === "string" && selectedCardId.trim().length > 0;
  if (card.code || card.number) {
    const known = card.code ? setsForCode(card.code) : [];
    p = { card_set: known[0]?.name ?? card.code, card_number: card.number };
    if (TCGS_WITH_CARD_LOOKUP.includes(tcg) && card.code && card.number) {
      try {
        const found = await searchByCode(card.code, card.number);
        // Wenn explizit eine Karten-ID gewählt wurde, diese beim erneuten Nachschlagen aber fehlt,
        // NICHT still Ersatztreffer 1 speichern und NICHT `set_listing_details` mit leeren Feldern aufrufen
        // (sonst würden bestehende `card_ref`/`card_image` auf NULL überschrieben).
        const chosen = resolveSubmittedCardHit(found.hits, selectedCardId);
        if (hasExplicitSelection && !chosen) {
          return { ok: false, error: "card_selection_missing" };
        }
        const info = chosen && CARD_ID_PATTERN.test(chosen.id) ? await getCardInfo(chosen.id) : null;
        if (hasExplicitSelection && !info) {
          return { ok: false, error: "card_selection_missing" };
        }
        if (info) p = info;
        else if (found.sets[0]) p = { ...p, card_set: found.sets[0].name };
      } catch (e) {
        console.error("Kartendatenbank", e instanceof Error ? e.message : e);
        if (hasExplicitSelection) {
          return { ok: false, error: "card_selection_missing" };
        }
      }
    }
  }
  if (card.variant) p = { ...p, variant: card.variant };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_listing_details", { p_id: listingId, p });
  if (error) console.error("set_listing_details", error.message);
  // Automatischer Titel: Kartenname aus der Kartendatenbank übernehmen, falls gefunden
  const name = typeof p.card_name === "string" ? p.card_name : null;
  if (titleAuto && name) {
    const title = [name, p.card_number].filter(Boolean).join(" ").slice(0, 100);
    const { error: e2 } = await supabase.from("listings").update({ title }).eq("id", listingId);
    if (e2) console.error("Titel aus Kartendatenbank", e2.message);
  }
  return { ok: true };
}

/** Binder der Karte setzen (Feld "binder" im Formular; leer = ohne Binder) */
async function saveBinder(listingId: string, binder: string | null, formData: FormData) {
  if (formData.get("binder_field") !== "1") return;
  const supabase = await createClient();
  // Aus einem leeren Fach im Binder ("+") kommt das gewünschte Fach mit
  const raw = Number(formData.get("pocket"));
  const pocket = binder && Number.isInteger(raw) && raw >= 0 && raw <= 8999 && formData.get("pocket") !== "" ? raw : null;
  let { error } = await supabase.rpc("set_listing_binder", { p_listing: listingId, p_binder: binder, p_pocket: pocket });
  // Fach inzwischen belegt: ins nächste freie Fach
  if (error && pocket !== null) ({ error } = await supabase.rpc("set_listing_binder", { p_listing: listingId, p_binder: binder, p_pocket: null }));
  if (error) console.error("set_listing_binder", error.message);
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
  await requireProfile();
  const values = readForm(formData);
  const parsed = listingSchema.safeParse(values);
  const estimated = parseOptionalEstimatedValue(formData);
  if (!parsed.success || estimated.error) {
    const errors = parsed.success ? {} : toFieldErrors(parsed.error);
    if (estimated.error) errors.estimated_value = estimated.error;
    return { errors, values };
  }

  const { card, bulk, binder, title_auto, ...listing } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_listing", { p: listing });
  if (error || !data) return { errors: { _form: error ? mapDbError(error) : "generic" }, values };
  // Erst die Karte nachschlagen: Eine erkannte Karte darf im Marktplatz ohne eigenen Titel stehen
  const cardDetails = await saveCardDetails(data as string, listing.tcg, listing.kind, card, title_auto, bulk, values.card_id);
  if (title_auto) await setTitleAuto(data as string, true);
  const estimatedSaved = await saveEstimatedValue(data as string, estimated);
  await saveBinder(data as string, binder, formData);
  const eventsSaved = await saveListingEvents(data as string, formData);
  // Passende Suchaufträge anderer Mitglieder: Mitteilung aufs Handy
  pushSearchMatches(data as string);

  revalidatePath("/", "layout");
  // Liegt die neue Karte in einem Binder, geht es zurück zum Binder. Das Formular wechselt
  // selbst dorthin (zurück bzw. ersetzend), damit "Zurück" nicht wieder im Formular landet.
  const me = await requireProfile();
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
  const supabase = await createClient();
  // Eigener Titel: zuerst als echt markieren, damit Tausch/Verkauf ihn akzeptiert
  if (!title_auto) await setTitleAuto(id, false);
  const { data, error } = await supabase.rpc("update_listing", { p_id: id, p: listing });
  if (error) return { errors: { _form: mapDbError(error) }, values };
  const cardDetails = await saveCardDetails(id, listing.tcg, listing.kind, card, title_auto, bulk, values.card_id, existingCard);
  if (title_auto) await setTitleAuto(id, true);
  const estimatedSaved = await saveEstimatedValue(id, estimated);
  await saveBinder(id, binder, formData);

  await removePhotoFiles(profile.id, (data as string[] | null) ?? []);
  const eventsSaved = await saveListingEvents(id, formData);
  pushSearchMatches(id);
  revalidatePath("/", "layout");
  if (!cardDetails.ok || !estimatedSaved) {
    const errors: FieldErrors = {};
    if (!cardDetails.ok) errors.card_code = cardDetails.error;
    if (!estimatedSaved) errors.estimated_value = "estimated_value_save_failed";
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

/** Entfernen aus Sammlung bzw. Marktplatz, mit Grund (getauscht, verkauft, verschenkt, sonstiges) */
export async function deleteListing(_prev: SimpleState, formData: FormData): Promise<SimpleState> {
  const profile = await requireProfile();
  const id = String(formData.get("id") ?? "");
  if (!UUID_PATTERN.test(id)) return { error: "generic" };
  const reason = removalReasonSchema.safeParse(formData.get("reason") ?? "");
  if (!reason.success) return { error: "removal_reason_required" };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("remove_listing", { p_id: id, p_reason: reason.data });
  if (error) return { error: mapDbError(error) };

  await removePhotoFiles(profile.id, (data as string[] | null) ?? []);
  revalidatePath("/", "layout");
  const locale = await getLocale();
  return redirect({ href: "/profil", locale }, RedirectType.replace);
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
