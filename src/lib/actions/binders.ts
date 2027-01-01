"use server";

import { RedirectType } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { requireProfile } from "@/lib/auth";
import { BINDER_COLORS, BINDER_EFFECTS, BINDER_VISIBILITIES } from "@/lib/binder-shared";
import { mapDbError } from "@/lib/db-errors";
import { PHOTO_BUCKET, photoPaths, UUID_PATTERN } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";

export type BinderFormState = { error?: string; values?: Record<string, string> };

const binderSchema = z.object({
  name: z.string().trim().min(1, { message: "binder_name_required" }).max(40, { message: "too_long" }),
  color: z.enum(BINDER_COLORS),
  visibility: z.enum(BINDER_VISIBILITIES),
  effect: z.enum(BINDER_EFFECTS),
});

export type BinderAutosave = {
  id: string | null;
  name: string;
  color: string;
  visibility: string;
  effect: string;
  /** Titelbild-ID oder null (entfernt) */
  cover: string | null;
};

/**
 * Automatisch speichern (ohne Weiterleitung): legt den Binder beim ersten Mal an und gibt die ID
 * zurück. Wird bei jeder Änderung im Formular aufgerufen.
 */
export async function autosaveBinder(input: BinderAutosave): Promise<{ id?: string; error?: string }> {
  await requireProfile();
  if (input.id && !UUID_PATTERN.test(input.id)) return { error: "generic" };
  const parsed = binderSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "generic" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_binder", {
    p_id: input.id,
    p_name: parsed.data.name,
    p_color: parsed.data.color,
    p_visibility: parsed.data.visibility,
    p_effect: parsed.data.effect,
  });
  if (error || !data) return { error: error ? mapDbError(error) : "generic" };
  // Titelbild setzen; frühere Bilder bleiben in der Bildersammlung
  const image = input.cover && UUID_PATTERN.test(input.cover) ? input.cover : null;
  const { error: e2 } = await supabase.rpc("set_binder_cover", { p_binder: data as string, p_image: image });
  if (e2) {
    console.error("set_binder_cover", e2.message);
    return { id: data as string, error: mapDbError(e2) };
  }
  revalidatePath("/", "layout");
  return { id: data as string };
}

/** Sichtbare Karten eines Binders; erledigte und vom Team entfernte bleiben wie bisher ohne Binder erhalten */
const BINDER_CARDS = ["collection", "active", "reserved"];

/** Alle Karten eines eigenen Binders endgültig löschen: in einem Schritt, also alle oder keine */
async function deleteBinderCards(ownerId: string, binderId: string): Promise<string | null> {
  const supabase = await createClient();
  // Fotos vorher merken: mit den Karten verschwinden auch ihre Einträge
  const cardIds: string[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await supabase.from("listings").select("id").eq("binder_id", binderId).eq("owner_id", ownerId)
      .in("status", BINDER_CARDS).order("id").range(from, from + 499);
    if (error) return mapDbError(error);
    cardIds.push(...(data ?? []).map((x) => x.id as string));
    if ((data ?? []).length < 500) break;
  }
  if (cardIds.length === 0) return null;
  const photos: string[] = [];
  for (let i = 0; i < cardIds.length; i += 100) {
    const { data, error } = await supabase.from("listing_photos").select("id").in("listing_id", cardIds.slice(i, i + 100));
    if (error) return mapDbError(error);
    photos.push(...(data ?? []).map((x) => x.id as string));
  }
  const { data: gone, error } = await supabase.from("listings").delete().eq("binder_id", binderId).eq("owner_id", ownerId)
    .in("status", BINDER_CARDS).select("tcg, kind");
  if (error) return mapDbError(error);
  // Statistik wie beim Löschen einer einzelnen Karte
  const { error: e2 } = await supabase.from("collection_removals").insert((gone ?? []).map((x) => ({ reason: "other", tcg: x.tcg, kind: x.kind })));
  if (e2) console.error("collection_removals", e2.message);
  for (let i = 0; i < photos.length; i += 400) {
    const { error: e3 } = await supabase.storage.from(PHOTO_BUCKET).remove(photos.slice(i, i + 400).flatMap((p) => photoPaths(ownerId, p)));
    if (e3) console.error("Fotos konnten nicht gelöscht werden", e3.message);
  }
  return null;
}

/** Binder löschen. Die Karten bleiben in der Sammlung (Ohne Binder), außer mit cards=delete: dann verschwinden auch sie. */
export async function deleteBinder(_prev: BinderFormState, formData: FormData): Promise<BinderFormState> {
  const me = await requireProfile();
  const id = String(formData.get("id") ?? "");
  if (!UUID_PATTERN.test(id)) return { error: "generic" };
  const supabase = await createClient();
  if (formData.get("cards") === "delete") {
    const failed = await deleteBinderCards(me.id, id);
    if (failed) {
      revalidatePath("/", "layout");
      return { error: failed };
    }
  }
  const { error } = await supabase.from("binders").delete().eq("id", id).eq("owner_id", me.id);
  if (error) return { error: mapDbError(error) };
  revalidatePath("/", "layout");
  const locale = await getLocale();
  return redirect({ href: "/profil?tab=sammlung", locale }, RedirectType.replace);
}

/** Karte im Binder in ein anderes Fach legen (belegtes Fach: beide tauschen) */
export async function moveToPocket(listingId: string, pocket: number): Promise<{ error?: string }> {
  await requireProfile();
  if (!UUID_PATTERN.test(listingId) || !Number.isInteger(pocket) || pocket < 0 || pocket > 8999) return { error: "generic" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("move_listing_pocket", { p_listing: listingId, p_pocket: pocket });
  if (error) return { error: mapDbError(error) };
  revalidatePath("/", "layout");
  return {};
}

/**
 * Vorhandene Karten in einen Binder legen (aus "Ohne Binder" oder aus einem anderen Binder).
 * Mit Fach: genau dorthin (nur eine Karte). Ohne Fach: in die nächsten freien Fächer.
 */
export async function addToBinder(binderId: string, listingIds: string[], pocket: number | null): Promise<{ error?: string }> {
  await requireProfile();
  const ids = [...new Set(listingIds)].filter((x) => UUID_PATTERN.test(x)).slice(0, 100);
  if (!UUID_PATTERN.test(binderId) || ids.length === 0) return { error: "generic" };
  if (pocket !== null && (ids.length !== 1 || !Number.isInteger(pocket) || pocket < 0 || pocket > 8999)) return { error: "generic" };
  const supabase = await createClient();
  for (const id of ids) {
    const { error } = await supabase.rpc("set_listing_binder", { p_listing: id, p_binder: binderId, p_pocket: pocket });
    if (error) return { error: mapDbError(error) };
  }
  revalidatePath("/", "layout");
  return {};
}

/** Karten wieder herausnehmen (zurück zu „Ohne Binder“) */
export async function takeOutOfBinder(listingIds: string[]): Promise<{ error?: string }> {
  await requireProfile();
  const ids = [...new Set(listingIds)].filter((x) => UUID_PATTERN.test(x)).slice(0, 100);
  if (ids.length === 0) return { error: "generic" };
  const supabase = await createClient();
  for (const id of ids) {
    const { error } = await supabase.rpc("set_listing_binder", { p_listing: id, p_binder: null, p_pocket: null });
    if (error) return { error: mapDbError(error) };
  }
  revalidatePath("/", "layout");
  return {};
}

export type LibraryImage = { image_id: string; kind: "cover" | "card"; created_at: string };

/** Eigene Bilder zur Auswahl: frühere Titelbilder und Vorderseiten der eigenen Karten */
export async function getMyImages(): Promise<{ images: LibraryImage[]; error?: string }> {
  await requireProfile();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_image_library");
  if (error) {
    console.error("my_image_library", error.message);
    return { images: [], error: mapDbError(error) };
  }
  return { images: (data ?? []) as LibraryImage[] };
}

/** Ein fertig hochgeladenes Cover sofort merken, auch wenn der Binder noch keinen Namen hat. */
export async function rememberBinderCover(imageId: string): Promise<{ error?: string }> {
  await requireProfile();
  if (!UUID_PATTERN.test(imageId)) return { error: "generic" };
  const supabase = await createClient();
  // owner_id wird von auth.uid() gesetzt; die RLS erlaubt nur die eigene Sammlung.
  const { error } = await supabase.from("image_library").upsert(
    { image_id: imageId },
    { onConflict: "owner_id,image_id", ignoreDuplicates: true },
  );
  return error ? { error: mapDbError(error) } : {};
}

/** Früheres Titelbild aus der Bildersammlung entfernen (Datei wird gelöscht, wenn kein Binder es nutzt) */
export async function removeLibraryImage(imageId: string): Promise<{ error?: string }> {
  const me = await requireProfile();
  if (!UUID_PATTERN.test(imageId)) return { error: "generic" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("remove_library_image", { p_image: imageId });
  if (error) return { error: mapDbError(error) };
  if (data === true) {
    const { error: e2 } = await supabase.storage.from(PHOTO_BUCKET).remove(photoPaths(me.id, imageId));
    if (e2) console.error("Bild löschen", e2.message);
  }
  return {};
}
