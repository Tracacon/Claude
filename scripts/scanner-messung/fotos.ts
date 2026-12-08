/**
 * Testfotos ansehen und auswerten – auch ohne Angabe der richtigen Karte.
 * Für jedes gespeicherte Testfoto (Speicher „scan-tests“): Bildvergleich (beste 3), KI-Lesung,
 * und das Foto selbst als kleines Bild im Protokoll (Zeilen „FOTO-BILD …“), damit Claude die
 * richtige Karte auf dem Foto selbst erkennen und die Fehler nachvollziehen kann.
 * Aufruf: node scripts/scanner-messung/fotos.ts [--max=60] [--modell=…]
 */
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { isPocketSet, topMatches } from "../../src/lib/card-catalog.ts";
import { combinedScore, decodeDescriptor, fineCompare } from "../../src/lib/card-match.ts";
import { PHOTO_GRAY_HEIGHT, grayOf, toDataUri } from "../katalog/bild.ts";
import { createEmbedder } from "../katalog/fingerabdruck.ts";
import { loadStore, type StoredCard } from "../katalog/speicher.ts";
import { filterByName } from "../../src/lib/card-name-match.ts";
import { findCard } from "../../src/lib/scan-detect.ts";
import { CACHE, buildLookup, download, read, supabaseHeaders, supabaseUrl } from "./index.ts";

const option = (name: string, fallback: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const MAX = Number(option("max", "60")) || 60;
const SHOW_IMAGES = option("bilder", "ja") !== "nein";
const FOLDER = option("ordner", "");
const SHOW_CROP = option("zuschnitt", "nein") === "ja";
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


/** Wie das Handy: Kartenumriss im Foto suchen (kleines Graustufenbild, 120 Punkte hoch) und ausschneiden */
async function cropLikePhone(photo: Buffer): Promise<{ jpeg: Buffer; found: boolean }> {
  const g = await grayOf(photo, 120);
  const f = findCard(g.data, g.width, g.height);
  if (!f.found || !f.box) return { jpeg: photo, found: false };
  const meta = await sharp(photo).metadata();
  const W = meta.width ?? 0;
  const H = meta.height ?? 0;
  const left = Math.max(0, Math.round(f.box.left * W));
  const top = Math.max(0, Math.round(f.box.top * H));
  const width = Math.min(W - left, Math.round((f.box.right - f.box.left) * W));
  const height = Math.min(H - top, Math.round((f.box.bottom - f.box.top) * H));
  if (width < 40 || height < 40) return { jpeg: photo, found: false };
  return { jpeg: await sharp(photo).extract({ left, top, width, height }).jpeg({ quality: 90 }).toBuffer(), found: true };
}

type Ranked = { ref: string; emb: number; fine: number; score: number };

async function main() {
  mkdirSync(CACHE, { recursive: true });
  const store = loadStore(option("speicher", ".katalog/karten.jsonl"));
  if (store.size === 0) throw new Error("Kartenkatalog (Zwischenspeicher) fehlt");
  // Pokémon TCG Pocket (nur im Handyspiel) wie in der App nicht berücksichtigen
  const catalog = [...store.values()].filter((c) => !(c.game === "pokemon" && isPocketSet(c.set)));
  const byRef = new Map(catalog.map((c) => [c.ref, c]));
  const lookup = buildLookup(catalog);
  const describe = (ref: string) => {
    const c = byRef.get(ref);
    return c ? `${c.name} · ${c.setName} ${c.number} · ${c.lang}` : ref;
  };

  // Testfotos: aus einem Ordner (--ordner=…, z. B. Kamerafotos, Rand = unterer Teil der Karte) oder aus dem Speicher
  // „scan-tests“ (Ordner je Person, darin <kennung>_karte.jpg und <kennung>_rand.jpg)
  const files: { key: string; karte: string; rand: string | null; at: string }[] = [];
  if (FOLDER) {
    for (const name of readdirSync(FOLDER).filter((n) => n.endsWith(".jpg")).sort()) files.push({ key: name.replace(/\.jpg$/, ""), karte: join(FOLDER, name), rand: null, at: name });
  } else {
    const folders = (await list("")).filter((e) => e.id === null).map((e) => e.name);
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
  }
  console.log(`TESTFOTOS ${files.length} (ausgewertet: ${Math.min(files.length, MAX)})`);
  const embed = createEmbedder(env("CLOUDFLARE_ACCOUNT_ID"), env("CLOUDFLARE_API_TOKEN"));

  for (const f of files.slice(0, MAX)) {
    const photo = FOLDER ? readFileSync(f.karte) : await download(f.karte);
    if (!photo) continue;
    const meta = await sharp(photo).metadata();
    // Ordner: Rand wie in der App aus dem unteren Teil der Karte (ab 78 %)
    const edgeTop = Math.round((meta.height ?? 0) * 0.78);
    const detail = FOLDER
      ? await sharp(photo).extract({ left: 0, top: edgeTop, width: meta.width ?? 1, height: (meta.height ?? 1) - edgeTop }).jpeg({ quality: 90 }).toBuffer()
      : f.rand
        ? await download(f.rand)
        : null;
    const rank = async (jpeg: Buffer): Promise<Ranked[]> => {
      const [v] = await embed([toDataUri(jpeg)]);
      const pool = topMatches(v, catalog, 50);
      const gray = await grayOf(jpeg, PHOTO_GRAY_HEIGHT);
      const fine = fineCompare(gray, pool.map((h) => (h.item.d ? decodeDescriptor(h.item.d) : null)));
      return pool
        .map((h, j) => ({ ref: h.item.ref, emb: h.score, fine: fine[j].score, score: combinedScore(h.score, fine[j].score) }))
        .sort((a, b) => b.score - a.score);
    };
    const firstThree = (list: Ranked[]) => {
      const seen = new Set<string>();
      return list.filter((r) => (seen.has(r.ref) ? false : (seen.add(r.ref), true))).slice(0, 3);
    };
    const raw = await rank(photo);
    const crop = await cropLikePhone(photo);
    const cropped = crop.found && SHOW_CROP ? await rank(crop.jpeg) : raw;
    // KI-Lesung
    const r = await read(MODEL, photo, detail).catch((e) => ({ reading: null, ms: 0, error: String(e) }));
    const found = r.reading ? lookup(r.reading) : [];
    console.log(`\n=== ${f.key} (${f.at}) Foto ${meta.width}×${meta.height}${detail ? " + Rand" : ""} · Umriss ${crop.found ? "gefunden" : "nicht gefunden"}`);
    firstThree(raw).forEach((t, i) => console.log(`BILD ${i + 1}: ${describe(t.ref)} (Bild ${t.emb.toFixed(3)}, Fein ${t.fine.toFixed(3)})`));
    if (crop.found && SHOW_CROP) firstThree(cropped).forEach((t, i) => console.log(`ZUGESCHNITTEN ${i + 1}: ${describe(t.ref)} (Bild ${t.emb.toFixed(3)}, Fein ${t.fine.toFixed(3)})`));
    console.log(`LESUNG: ${r.reading ? JSON.stringify(r.reading) : "nichts"} → ${found.length ? found.slice(0, 3).map(describe).join(" | ") : "keine Karte"} (${r.ms} ms)`);
    // Wie in der App: Bildvergleich des Fotos, dazu der Namensabgleich mit der Lesung
    const asCandidates = raw.map((c) => ({ ...c, name: (byRef.get(c.ref) as StoredCard | undefined)?.name ?? "" }));
    const named = filterByName({ candidates: asCandidates, sure: false }, r.reading);
    const final = named ? named.candidates : asCandidates;
    console.log(`ERGEBNIS${named ? " (mit Name)" : ""}: ${firstThree(final).map((t) => describe(t.ref)).join(" | ")}`);
    // Wie in der App (withReading): Über Kürzel + Nummer gefundene Karte unter den Bild-Kandidaten → vorn und sicher;
    // eindeutig gelesen, aber nicht unter den Kandidaten → trotzdem vorn
    const viaBoth = found.find((ref) => raw.some((c) => c.ref === ref));
    const app = viaBoth ? `${describe(viaBoth)} [Bild+Nummer]` : found.length === 1 ? `${describe(found[0])} [Nummer]` : `${describe(final[0].ref)} [${named ? "Bild+Name" : "Bild"}]`;
    console.log(`APP: ${app}`);
    // Fotos klein ins Protokoll (für die Sichtprüfung)
    if (!SHOW_IMAGES) continue;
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
