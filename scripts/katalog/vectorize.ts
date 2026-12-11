/**
 * Katalog bei Cloudflare Vectorize anlegen und befüllen – über das Cloudflare-Werkzeug „wrangler“.
 * Zugang über CLOUDFLARE_ACCOUNT_ID und CLOUDFLARE_API_TOKEN (Berechtigung „Vectorize“).
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CATALOG_INDEX, EMBEDDING_DIMENSIONS, catalogMetadata } from "../../src/lib/card-catalog.ts";
import type { StoredCard } from "./speicher.ts";

/** Eigenschaften, nach denen der Scanner später filtern kann (z. B. nur One Piece) */
const FILTER_FIELDS = ["game", "lang", "ref"] as const;

function wrangler(args: string[], { quiet = false } = {}) {
  const r = spawnSync("npx", ["--no-install", "wrangler", ...args], { encoding: "utf8", env: process.env, maxBuffer: 64 * 1024 * 1024 });
  if (!quiet && r.status !== 0) console.error(r.stdout, r.stderr);
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}` };
}

/** Katalog anlegen, falls es ihn noch nicht gibt. Filter-Eigenschaften müssen vor dem ersten Eintrag existieren. */
export function ensureIndex() {
  if (wrangler(["vectorize", "get", CATALOG_INDEX, "--json"], { quiet: true }).ok) return false;
  const created = wrangler([
    "vectorize", "create", CATALOG_INDEX,
    `--dimensions=${EMBEDDING_DIMENSIONS}`, "--metric=cosine",
    "--description=Tracacon Kartenkatalog (Bildvergleich)",
  ]);
  if (!created.ok) throw new Error("Katalog bei Cloudflare konnte nicht angelegt werden (Berechtigung „Vectorize“ vorhanden?)");
  for (const field of FILTER_FIELDS) {
    if (!wrangler(["vectorize", "create-metadata-index", CATALOG_INDEX, `--propertyName=${field}`, "--type=string"]).ok) {
      throw new Error(`Filter „${field}“ konnte nicht angelegt werden`);
    }
  }
  return true;
}

/** Eine Zeile pro Karte im Format, das Vectorize erwartet */
export function vectorLine(c: StoredCard) {
  const values = Array.from(c.v, (x) => Math.round(x * 1e6) / 1e6);
  // Feinbild (d) mitspeichern: Der Scanner braucht es für den Feinvergleich der Kandidaten
  return JSON.stringify({ id: c.id, values, metadata: { ...catalogMetadata(c), ...(c.d ? { d: c.d } : {}) } });
}

/** Karten bei Cloudflare speichern (vorhandene werden überschrieben) */
export function upsertCards(cards: readonly StoredCard[]) {
  upsertLines(cards.map(vectorLine));
}

/** Fertige Zeilen (siehe vectorLine) bei Cloudflare speichern, z. B. gelernte Fotos (scripts/scan-lernen) */
export function upsertLines(lines: readonly string[]) {
  if (lines.length === 0) return;
  const dir = mkdtempSync(join(tmpdir(), "katalog-"));
  try {
    const file = join(dir, "karten.ndjson");
    writeFileSync(file, lines.join("\n") + "\n");
    if (!wrangler(["vectorize", "upsert", CATALOG_INDEX, `--file=${file}`, "--batch-size=1000"]).ok) {
      throw new Error("Speichern bei Cloudflare fehlgeschlagen");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Karten entfernen, die es in der Quelle nicht mehr gibt */
export function deleteCards(ids: readonly string[]) {
  for (let i = 0; i < ids.length; i += 100) {
    if (!wrangler(["vectorize", "delete-vectors", CATALOG_INDEX, "--ids", ...ids.slice(i, i + 100)]).ok) {
      throw new Error("Entfernen bei Cloudflare fehlgeschlagen");
    }
  }
}
