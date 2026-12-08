/**
 * Testfotos ansehen und auswerten – auch ohne Angabe der richtigen Karte.
 * Für jedes gespeicherte Testfoto (Speicher „scan-tests“): Bildvergleich (beste 3), KI-Lesung,
 * und das Foto selbst als kleines Bild im Protokoll (Zeilen „FOTO-BILD …“), damit Claude die
 * richtige Karte auf dem Foto selbst erkennen und die Fehler nachvollziehen kann.
 * Aufruf: node scripts/scanner-messung/fotos.ts [--max=60] [--modell=…]
 */
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import { topMatches } from "../../src/lib/card-catalog.ts";
import { combinedScore, decodeDescriptor, fineCompare } from "../../src/lib/card-match.ts";
import { PHOTO_GRAY_HEIGHT, grayOf, toDataUri } from "../katalog/bild.ts";
import { createEmbedder } from "../katalog/fingerabdruck.ts";
import { loadStore } from "../katalog/speicher.ts";
import { CACHE, buildLookup, download, read, supabaseHeaders, supabaseUrl } from "./index.ts";

const option = (name: string, fallback: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const MAX = Number(option("max", "60")) || 60;
const MODEL = option("modell", "@cf/meta/llama-4-scout-17b-16e-instruct");
const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} fehlt`);
  return v;
};

type Entry = { name: string; id: string | null; created_at?: string };

async function list(prefix: string): Promise<Entry[]> {
  const res = await fetch(`${supabaseUrl()}/storage/v1/object/list/scan-tests`, {
    method: "POST",
    headers: { ...supabaseHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ prefix, limit: 1000, offset: 0, sortBy: { column: "created_at", order: "desc" } }),
  });
  if (!res.ok) throw new Error(`Speicher: Antwort ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as Entry[];
}

async function main() {
  mkdirSync(CACHE, { recursive: true });
  const store = loadStore(option("speicher", ".katalog/karten.jsonl"));
  if (store.size === 0) throw new Error("Kartenkatalog (Zwischenspeicher) fehlt");
  const catalog = [...store.values()];
  const byRef = new Map(catalog.map((c) => [c.ref, c]));
  const lookup = buildLookup(catalog);
  const describe = (ref: string) => {
    const c = byRef.get(ref);
    return c ? `${c.name} · ${c.setName} ${c.number} · ${c.lang}` : ref;
  };

  // Alle Testfotos: Ordner je Person, darin <kennung>_karte.jpg und <kennung>_rand.jpg
  const folders = (await list("")).filter((e) => e.id === null).map((e) => e.name);
  const files: { key: string; karte: string; rand: string | null; at: string }[] = [];
  for (const folder of folders) {
    const entries = await list(`${folder}/`);
    const names = new Set(entries.map((e) => e.name));
    for (const e of entries) {
      const m = /^([a-z0-9]+)_karte\.jpg$/.exec(e.name);
      if (!m) continue;
      files.push({ key: m[1], karte: `${folder}/${e.name}`, rand: names.has(`${m[1]}_rand.jpg`) ? `${folder}/${m[1]}_rand.jpg` : null, at: e.created_at ?? "" });
    }
  }
  files.sort((a, b) => b.at.localeCompare(a.at));
  console.log(`TESTFOTOS ${files.length} (ausgewertet: ${Math.min(files.length, MAX)})`);
  const embed = createEmbedder(env("CLOUDFLARE_ACCOUNT_ID"), env("CLOUDFLARE_API_TOKEN"));

  for (const f of files.slice(0, MAX)) {
    const photo = await download(f.karte);
    if (!photo) continue;
    const detail = f.rand ? await download(f.rand) : null;
    const meta = await sharp(photo).metadata();
    // Bildvergleich
    const [v] = await embed([toDataUri(photo)]);
    const pool = topMatches(v, catalog, 40);
    const gray = await grayOf(photo, PHOTO_GRAY_HEIGHT);
    const fine = fineCompare(gray, pool.map((h) => (h.item.d ? decodeDescriptor(h.item.d) : null)));
    const ranked = pool
      .map((h, j) => ({ ref: h.item.ref, emb: h.score, fine: fine[j].score, score: combinedScore(h.score, fine[j].score) }))
      .sort((a, b) => b.score - a.score);
    const seen = new Set<string>();
    const top = ranked.filter((r) => (seen.has(r.ref) ? false : (seen.add(r.ref), true))).slice(0, 3);
    // KI-Lesung
    const r = await read(MODEL, photo, detail).catch((e) => ({ reading: null, ms: 0, error: String(e) }));
    const found = r.reading ? lookup(r.reading) : [];
    console.log(`\n=== ${f.key} (${f.at}) Foto ${meta.width}×${meta.height}${detail ? " + Rand" : ""}`);
    top.forEach((t, i) => console.log(`BILD ${i + 1}: ${describe(t.ref)} (Bild ${t.emb.toFixed(3)}, Fein ${t.fine.toFixed(3)})`));
    console.log(`LESUNG: ${r.reading ? JSON.stringify(r.reading) : "nichts"} → ${found.length ? found.slice(0, 3).map(describe).join(" | ") : "keine Karte"} (${r.ms} ms)`);
    // Fotos klein ins Protokoll (für die Sichtprüfung)
    const small = await sharp(photo).resize({ height: 420 }).jpeg({ quality: 70 }).toBuffer();
    console.log(`FOTO-BILD ${f.key} ${small.toString("base64")}`);
    if (detail) {
      const strip = await sharp(detail).resize({ width: 900, withoutEnlargement: true }).jpeg({ quality: 75 }).toBuffer();
      console.log(`RAND-BILD ${f.key} ${strip.toString("base64")}`);
    }
  }
}

main().catch((e) => {
  console.log(`Fehler: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
