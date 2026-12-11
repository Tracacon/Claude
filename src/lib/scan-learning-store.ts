import "server-only";
import { pokemonCardId } from "@/lib/card-catalog";
import type { RecognizeResult } from "@/lib/card-recognize";
import type { ScanMatch } from "@/lib/card-scan";
import type { createClient } from "@/lib/supabase/server";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

/**
 * Fotos aus dem Scan-Modus für das Lernen des Scanners speichern (nur mit Zustimmung des Mitglieds, siehe
 * Migration 20261211190000_scan_lernfotos.sql und src/lib/scan-learning.ts).
 * Gespeichert wird nur, wenn der Bildvergleich unsicher war: Sichere Scans bringen dem Scanner nichts Neues.
 * Fehler hier dürfen den Scan nie stören, deshalb gibt jede Funktion bei Fehlern still null zurück.
 */

export const LEARNING_BUCKET = "scan-lernfotos";

function randomName() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Foto in den eigenen Ordner hochladen; gibt den Pfad zurück */
export async function uploadLearningPhoto(supabase: SupabaseClient, userId: string, photo: Blob): Promise<string | null> {
  if (photo.type !== "image/jpeg") return null;
  const path = `${userId}/${randomName()}.jpg`;
  try {
    const { error } = await supabase.storage.from(LEARNING_BUCKET).upload(path, photo, { contentType: "image/jpeg", upsert: false });
    if (error) {
      console.error("Lernfoto (hochladen)", error.message);
      return null;
    }
    return path;
  } catch (e) {
    console.error("Lernfoto (hochladen)", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Kartenkennungen der vordersten Bild-Kandidaten (ohne doppelte), höchstens 5 */
export function imageCards(recognized: RecognizeResult | null): string[] {
  const ids: string[] = [];
  for (const c of recognized?.candidates ?? []) {
    const id = c.game === "pokemon" ? pokemonCardId(c.ref) : null;
    if (id && !ids.includes(id)) ids.push(id);
    if (ids.length === 5) break;
  }
  return ids;
}

/** Hochgeladenes Foto mit dem, was der Scanner gefunden hat, anmelden; gibt die Kennung für die Bestätigung zurück */
export async function registerLearningPhoto(
  supabase: SupabaseClient,
  path: string,
  recognized: RecognizeResult | null,
  reading: ScanMatch | null,
): Promise<string | null> {
  try {
    const { data, error } = await supabase.rpc("register_scan_learning_photo", {
      p_photo: path,
      p_image_cards: imageCards(recognized),
      p_image_sure: recognized?.sure ?? false,
      p_reading_card: reading?.hits[0]?.id ?? null,
    });
    if (error) {
      console.error("Lernfoto (anmelden)", error.message);
      return null;
    }
    return typeof data === "string" ? data : null;
  } catch (e) {
    console.error("Lernfoto (anmelden)", e instanceof Error ? e.message : e);
    return null;
  }
}
