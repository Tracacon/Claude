/**
 * Der Scanner lernt aus bestätigten Fotos der Mitglieder (nächtlicher GitHub-Ablauf .github/workflows/scan-lernen.yml).
 *
 * 1. Holt alle Lernfotos aus Supabase (scan_learning_job, Migration 20261211190000_scan_lernfotos.sql).
 * 2. Entscheidet nach den Regeln in src/lib/scan-learning.ts: lernen, warten oder löschen.
 * 3. Löschen: Katalogeintrag (Cloudflare Vectorize) und Foto (Supabase-Speicher) entfernen, dann den Eintrag.
 * 4. Lernen: Fingerabdruck (Workers AI, wie in der App) und Feinbild aus dem Foto berechnen, mit den Angaben der Karte
 *    aus dem Katalog als eigenen Eintrag „lern:<Kennung>“ speichern, dann das Foto löschen.
 * 5. Aufräumen: Fotos im Speicher, zu denen es keinen Eintrag gibt (älter als 1 Tag), löschen.
 *
 * Braucht: SUPABASE_URL, SUPABASE_SECRET_KEY, CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN und den Zwischenspeicher des
 * Kartenkatalogs (.katalog/karten.jsonl) für die Angaben der Karten.
 * Optionen: --speicher=.katalog/karten.jsonl  --max=2000 (höchstens so viele Fotos lernen)  --probelauf (nichts ändern)
 */
import { appendFileSync } from "node:fs";
import { catalogMetadata, pokemonCardRef } from "../../src/lib/card-catalog.ts";
import { cardDescriptor, encodeDescriptor } from "../../src/lib/card-match.ts";
import { UNRELIABLE_DAYS, learningVectorId, planLearning, type LearningRow } from "../../src/lib/scan-learning.ts";
import { CARD_GRAY_HEIGHT, grayOf, toDataUri } from "../katalog/bild.ts";
import { EMBED_BATCH, createEmbedder } from "../katalog/fingerabdruck.ts";
import { mapLimit } from "../katalog/quellen.ts";
import { loadStore, type StoredCard } from "../katalog/speicher.ts";
import { deleteCards, upsertLines } from "../katalog/vectorize.ts";

const option = (name: string, fallback: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const STORE = option("speicher", ".katalog/karten.jsonl");
const MAX = Number(option("max", "2000")) || 2000;
const DRY = process.argv.includes("--probelauf");
const BUCKET = "scan-lernfotos";
const DAY = 24 * 60 * 60 * 1000;

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} fehlt`);
  return v;
};

const summary: string[] = [];
const log = (line = "") => {
  console.log(line);
  summary.push(line);
};

// --- Supabase ------------------------------------------------------------------------------

const base = () => env("SUPABASE_URL").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
function headers(): Record<string, string> {
  const key = env("SUPABASE_SECRET_KEY");
  // Neue Schlüssel (sb_secret_…) nur als apikey, alte (JWT) zusätzlich als Bearer
  return key.startsWith("eyJ") ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}

async function rpc<T>(name: string, body: unknown): Promise<T> {
  const res = await fetch(`${base()}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Supabase ${name}: Antwort ${res.status} ${(await res.text()).slice(0, 200)}`);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

async function download(path: string): Promise<Buffer | null> {
  const res = await fetch(`${base()}/storage/v1/object/${BUCKET}/${path}`, { headers: headers() });
  if (!res.ok) return null;
  return Buffer.from(await res.arrayBuffer());
}

/** Fotos löschen (je Anfrage höchstens 1.000) */
async function removePhotos(paths: readonly string[]) {
  for (let i = 0; i < paths.length; i += 1000) {
    const res = await fetch(`${base()}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: paths.slice(i, i + 1000) }),
    });
    if (!res.ok) throw new Error(`Fotos löschen: Antwort ${res.status} ${(await res.text()).slice(0, 200)}`);
  }
}

type StorageEntry = { name: string; id: string | null; created_at: string | null };
async function list(prefix: string): Promise<StorageEntry[]> {
  const out: StorageEntry[] = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await fetch(`${base()}/storage/v1/object/list/${BUCKET}`, {
      method: "POST",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!res.ok) throw new Error(`Fotos auflisten: Antwort ${res.status} ${(await res.text()).slice(0, 200)}`);
    const page = (await res.json()) as StorageEntry[];
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

// --- Ablauf --------------------------------------------------------------------------------

async function main() {
  const now = new Date();
  const rows = await rpc<LearningRow[]>("scan_learning_job", {});
  const plan = planLearning(rows, now);
  log(`## Scanner lernt aus Nutzerfotos${DRY ? " (Probelauf, nichts geändert)" : ""}`);
  log();
  log(`Einträge: ${rows.length} · zu lernen: ${plan.learn.length} · zu löschen: ${plan.remove.length}`);

  // Angaben der Karten aus dem Katalog (Zwischenspeicher)
  const store = loadStore(STORE);
  if (store.size === 0 && plan.learn.length > 0) throw new Error(`Kartenkatalog (${STORE}) fehlt oder ist leer`);
  const byRef = new Map<string, StoredCard[]>();
  for (const c of store.values()) (byRef.get(c.ref) ?? byRef.set(c.ref, []).get(c.ref)!).push(c);
  /** Katalogkarte zum gespeicherten Foto: bevorzugt in der Sprache, die das Mitglied gewählt hat */
  const cardOf = (r: LearningRow) => {
    const all = byRef.get(pokemonCardRef(r.card_id!)) ?? [];
    return all.find((c) => c.lang === r.card_lang) ?? all.find((c) => c.lang === "en") ?? all[0] ?? null;
  };

  // Gründe zählen (für die Zusammenfassung)
  const reasons = new Map<string, number>();
  const count = (k: string) => reasons.set(k, (reasons.get(k) ?? 0) + 1);
  const removals = plan.remove.map(({ row, reason }) => (count(reason), row));

  // Fotos zum Lernen laden; nicht ladbare Fotos und Karten, die es im Katalog nicht (mehr) gibt, kommen weg
  const learnRows = plan.learn.slice(0, MAX);
  const ready: { row: LearningRow; card: StoredCard; photo: Buffer }[] = [];
  await mapLimit(learnRows, 6, async (row) => {
    const card = cardOf(row);
    if (!card) {
      // Neue Karte, die noch nicht im Katalog steht: warten (der Katalog läuft jede Nacht), sonst löschen
      if (now.getTime() - new Date(row.created_at).getTime() > UNRELIABLE_DAYS * DAY) {
        count("nicht-im-katalog");
        removals.push(row);
      } else count("wartet-auf-katalog");
      return;
    }
    const photo = row.photo ? await download(row.photo) : null;
    if (!photo) {
      count("foto-fehlt");
      removals.push(row);
      return;
    }
    ready.push({ row, card, photo });
  });

  // Fingerabdrücke (gleiches Modell und gleiche Anfrage wie in der App) und Feinbilder
  const lines: string[] = [];
  const learned: { id: string; vector_id: string }[] = [];
  if (ready.length > 0 && !DRY) {
    const embed = createEmbedder(env("CLOUDFLARE_ACCOUNT_ID"), env("CLOUDFLARE_API_TOKEN"));
    for (let i = 0; i < ready.length; i += EMBED_BATCH) {
      const batch = ready.slice(i, i + EMBED_BATCH);
      const vectors = await embed(batch.map((x) => toDataUri(x.photo)));
      for (let k = 0; k < batch.length; k++) {
        const { row, card, photo } = batch[k];
        const d = encodeDescriptor(cardDescriptor(await grayOf(photo, CARD_GRAY_HEIGHT)));
        const id = learningVectorId(row.id);
        const values = Array.from(vectors[k], (x) => Math.round(x * 1e6) / 1e6);
        // Gleiche Angaben wie die Katalogkarte, dazu „card“: Der Scanner zählt den Eintrag als diese Karte
        lines.push(JSON.stringify({ id, values, metadata: { ...catalogMetadata(card), d, card: card.id } }));
        learned.push({ id: row.id, vector_id: id });
      }
    }
  }

  if (DRY) {
    log(`Probelauf: ${ready.length} Fotos wären gelernt, ${removals.length} gelöscht worden.`);
  } else {
    // Erst in den Katalog, dann eintragen (mit Kennung, damit ein Widerruf ihn findet), dann das Foto löschen
    upsertLines(lines);
    if (learned.length) await rpc("scan_learning_done", { p_learned: learned, p_deleted: null });
    await removePhotos(ready.map((x) => x.row.photo!));

    // Löschen: Katalogeinträge, Fotos, dann die Einträge selbst
    const vectorIds = removals.map((r) => r.vector_id).filter((v): v is string => Boolean(v));
    if (vectorIds.length) deleteCards(vectorIds);
    const photos = removals.map((r) => r.photo).filter((p): p is string => Boolean(p));
    if (photos.length) await removePhotos(photos);
    if (removals.length) await rpc("scan_learning_done", { p_learned: null, p_deleted: removals.map((r) => r.id) });
  }

  // Aufräumen: Fotos ohne Eintrag (z. B. Hochladen geklappt, Anmelden nicht), älter als 1 Tag
  const known = new Set(rows.map((r) => r.photo).filter(Boolean));
  const orphans: string[] = [];
  for (const folder of await list("")) {
    if (folder.id !== null) continue; // nur Ordner (je Mitglied)
    for (const f of await list(`${folder.name}/`)) {
      const path = `${folder.name}/${f.name}`;
      if (f.id && !known.has(path) && f.created_at && now.getTime() - new Date(f.created_at).getTime() > DAY) orphans.push(path);
    }
  }
  if (orphans.length && !DRY) await removePhotos(orphans);

  log(`Gelernt: ${DRY ? 0 : learned.length} · gelöscht: ${DRY ? 0 : removals.length} · Fotos ohne Eintrag gelöscht: ${DRY ? 0 : orphans.length}`);
  if (reasons.size) {
    log();
    log("| Grund | Anzahl |");
    log("| --- | --- |");
    for (const [k, v] of [...reasons].sort((a, b) => b[1] - a[1])) log(`| ${k} | ${v} |`);
  }
  if (plan.learn.length > learnRows.length) log(`\nNoch ${plan.learn.length - learnRows.length} Fotos offen (Obergrenze ${MAX} je Lauf).`);
}

main()
  .catch((e) => {
    log(`**Fehler:** ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  })
  .finally(() => {
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join("\n") + "\n");
  });
