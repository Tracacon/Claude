"use server";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getMyProfile } from "@/lib/auth";
import { bandaiJapanImage, pokemonCardId, CATALOG_GAMES, type CatalogGame } from "@/lib/card-catalog";
import { recognizeCard, validGray, withReading, type AiRunner, type CatalogIndex, type Recognized } from "@/lib/card-recognize";
import { DEFAULT_SCAN_MODEL, readAndMatch } from "@/lib/card-scan";
import { getCardImageIn } from "@/lib/cards";
import { claimScanFor } from "@/lib/scan-quota";
import { createClient } from "@/lib/supabase/server";

/**
 * Bilderkennung per Bildvergleich – vorerst nur für das Team auf der Testseite (/team/scan-test).
 * Die Ergebnisse dort zeigen, wie gut die eigene Erkennung mit echten Fotos ist.
 */

export type RecognizeCandidate = Recognized & { image: string | null };
export type RecognizeActionResult =
  | {
      candidates: RecognizeCandidate[];
      sure: boolean;
      via: "image" | "reading" | "both";
      ms: number;
      /** Dauer der Schritte in ms (Bildvergleich, KI-Lesung samt Suche – null, wenn nicht gebraucht –, Kartenbilder) */
      steps: { image: number; reading: number | null; pictures: number };
    }
  | { error: "not_allowed" | "scan_image_invalid" | "scan_unavailable" | "scan_failed" | "scan_limit_reached"; detail?: string };

const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_PHOTO_BYTES = 2_200_000;
/** So viele Kandidaten zeigt die Testseite (mit Bild) */
const SHOWN = 6;

async function isTeam() {
  const profile = await getMyProfile();
  return Boolean(profile?.nickname && (profile.role === "team" || profile.role === "admin"));
}

function bindings(): { ai: AiRunner; index: CatalogIndex } | null {
  try {
    const env = getCloudflareContext().env as unknown as { AI?: AiRunner; KARTEN?: CatalogIndex };
    return env.AI && env.KARTEN ? { ai: env.AI, index: env.KARTEN } : null;
  } catch {
    return null; // lokal ohne Cloudflare
  }
}

/** Bild einer Katalogkarte zur Anzeige */
async function imageOf(c: Recognized): Promise<string | null> {
  const pokemonId = pokemonCardId(c.ref);
  if (c.game === "pokemon" && pokemonId && (c.lang === "de" || c.lang === "en" || c.lang === "ja")) return getCardImageIn(c.lang, pokemonId).catch(() => null);
  const optcgId = c.ref.match(/^optcg:([A-Za-z0-9_-]+)$/)?.[1];
  if (optcgId) return `https://optcgapi.com/media/static/Card_Images/${optcgId}.jpg`;
  return bandaiJapanImage(c.ref);
}

/**
 * Foto erkennen. Felder: photo (JPEG des Kartenrahmens), gray (Graustufen-Bytes desselben Bildes),
 * gw/gh (Breite/Höhe des Graustufenbildes), game (optional: nur dieses Kartenspiel).
 */
export async function recognizePhoto(formData: FormData): Promise<RecognizeActionResult> {
  const profile = await getMyProfile();
  if (!profile?.nickname || (profile.role !== "team" && profile.role !== "admin")) return { error: "not_allowed" };
  const photo = formData.get("photo");
  const grayBlob = formData.get("gray");
  if (!(photo instanceof Blob) || !PHOTO_TYPES.has(photo.type) || photo.size === 0 || photo.size > MAX_PHOTO_BYTES) return { error: "scan_image_invalid" };
  if (!(grayBlob instanceof Blob) || grayBlob.size > 480 * 480) return { error: "scan_image_invalid" };
  const gray = validGray(new Uint8Array(await grayBlob.arrayBuffer()), Number(formData.get("gw")), Number(formData.get("gh")));
  const detailEntry = formData.get("detail");
  const detail = detailEntry instanceof Blob && detailEntry.type === "image/jpeg" && detailEntry.size > 0 && detailEntry.size <= 1_500_000 ? detailEntry : null;
  if (!gray) return { error: "scan_image_invalid" };
  const gameRaw = formData.get("game");
  const game = typeof gameRaw === "string" && (CATALOG_GAMES as readonly string[]).includes(gameRaw) ? (gameRaw as CatalogGame) : undefined;

  const env = bindings();
  if (!env) return { error: "scan_unavailable" };

  // Zählt wie ein normaler Scan (Schutz vor Missbrauch und unerwarteten Kosten)
  const { error: limitError } = await claimScanFor(profile.id);
  if (limitError) return { error: /scan_limit_reached/.test(limitError.message) ? "scan_limit_reached" : "scan_failed", detail: `Tagesgrenze: ${limitError.message}`.slice(0, 300) };

  const started = Date.now();
  try {
    const base64 = Buffer.from(await photo.arrayBuffer()).toString("base64");
    // Wie im Scan-Modus: KI-Lesung (nur Pokémon) gleichzeitig mit dem Bildvergleich starten; gebraucht wird sie nur,
    // wenn der Bildvergleich unsicher ist
    let readMs = 0;
    const readingTask =
      game === "onepiece"
        ? Promise.resolve(null)
        : readAndMatch(
            env.ai,
            { base64, mime: photo.type },
            process.env.CARD_SCAN_MODEL || DEFAULT_SCAN_MODEL,
            detail ? { base64: Buffer.from(await detail.arrayBuffer()).toString("base64"), mime: detail.type } : null,
          )
            .catch(() => null)
            .finally(() => (readMs = Date.now() - started));
    const image = await recognizeCard(env, { base64, mime: photo.type }, gray, { game });
    const imageMs = Date.now() - started;
    const reading = image.sure ? null : await readingTask;
    const result = withReading(image, reading);
    const top = result.candidates.slice(0, SHOWN);
    const imagesStarted = Date.now();
    const images = await Promise.all(top.map(imageOf));
    return {
      candidates: top.map((c, i) => ({ ...c, image: images[i] })),
      sure: result.sure,
      via: result.via,
      ms: Date.now() - started,
      steps: { image: imageMs, reading: image.sure ? null : readMs, pictures: Date.now() - imagesStarted },
    };
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    console.error("Bilderkennung", detail);
    // Nur das Team sieht diese Seite: genaue Fehlermeldung zeigen, damit sich Fehler schnell finden lassen
    return { error: "scan_failed", detail: detail.slice(0, 300) };
  }
}

export type ScanFeedback = {
  /** Kennungen der gezeigten Kandidaten in der gezeigten Reihenfolge */
  shown: string[];
  /** Die richtige Karte (Kennung im Katalog) oder null = nicht dabei */
  chosen: string | null;
  game: CatalogGame | null;
  /** Wertungen der Kandidaten (zum Nachjustieren der Gewichte) */
  scores: { emb: number; fine: number }[];
  /** Gespeicherte Testfotos (Speicher „scan-tests“, eigener Ordner) */
  photo?: string | null;
  detail?: string | null;
  /** Richtige Karte als Verweis, z. B. "tcgdex:sv03.5-199" */
  truth?: string | null;
  /** Freitext, falls die richtige Karte nicht auswählbar war */
  note?: string | null;
};

/** Rückmeldung von der Testseite speichern: Welche Karte war richtig? */
export async function saveScanFeedback(input: ScanFeedback): Promise<{ ok: true } | { error: "not_allowed" | "invalid" | "failed" }> {
  if (!(await isTeam())) return { error: "not_allowed" };
  const idOk = (s: unknown) => typeof s === "string" && s.length > 0 && s.length <= 64;
  if (!Array.isArray(input?.shown) || input.shown.length > 20 || !input.shown.every(idOk)) return { error: "invalid" };
  if (input.chosen !== null && !idOk(input.chosen)) return { error: "invalid" };
  const scores = Array.isArray(input.scores)
    ? input.scores.slice(0, 20).map((s) => ({ emb: Number(s?.emb) || 0, fine: Number(s?.fine) || 0 }))
    : [];
  const pathOk = (p: unknown) => typeof p === "string" && /^[0-9a-f-]{36}\/[a-z0-9]{8,16}_(karte|rand)\.jpg$/.test(p);
  const refOk = (r: unknown) => typeof r === "string" && /^(tcgdex|optcg):[A-Za-z0-9._-]{1,60}$/.test(r);
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_scan_feedback", {
    p_game: input.game && (CATALOG_GAMES as readonly string[]).includes(input.game) ? input.game : null,
    p_shown: input.shown,
    p_chosen: input.chosen,
    p_scores: scores,
    p_photo: pathOk(input.photo) ? input.photo : null,
    p_detail: pathOk(input.detail) ? input.detail : null,
    p_truth: refOk(input.truth) ? input.truth : null,
    p_note: typeof input.note === "string" ? input.note.slice(0, 200) : null,
  });
  if (error) {
    console.error("Rückmeldung Bilderkennung", error.message);
    return { error: "failed" };
  }
  return { ok: true };
}
