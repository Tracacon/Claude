/**
 * Vollständigkeit des Kartenkatalogs prüfen (Pokémon deutsch und englisch).
 *
 * Vergleicht den Katalog (.katalog/karten.jsonl) mit
 * 1. TCGdex (englisch und deutsch, auch Karten ohne Bild) und
 * 2. pokemontcg.io (größte englische Kartendatenbank, alle Karten mit Bild).
 *
 * Ergebnis: welche Karten fehlen, warum (kein Bild, ganzes Set fehlt, Karte fehlt bei TCGdex) und je Set wie viele.
 * Schreibt zusätzlich .katalog/fehlend.json für die Ergänzung.
 *
 *   node scripts/katalog/abgleich.ts [--suche=Ancient Mew,Gengar]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { isPocketSet } from "../../src/lib/card-catalog.ts";
import { fetchWithRetry, tcgdexSets, type TcgdexSet } from "./quellen.ts";
import { loadStore } from "./speicher.ts";

function option(name: string, fallback: string) {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg ? arg.slice(name.length + 3) : fallback;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log = (s = "") => console.log(s);

/** Nummer ohne Gesamtzahl und führende Nullen: "035/119" → "35", "SWSH020" → "SWSH20", "TG06" → "TG6" */
export const localNo = (n: string) => n.split("/")[0].toUpperCase().replace(/^([A-Z]*)0*(\d+)([A-Z]?)$/, "$1$2$3");
/** Name zum Vergleichen: klein, ohne Akzente und Zeichen ("M Gengar-EX" → "mgengarex") */
export const simple = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");

type PtcgCard = { id: string; name: string; number: string; set: { id: string; name: string; series: string; printedTotal?: number; releaseDate?: string }; images?: { small?: string; large?: string } };

/** Alle Karten von pokemontcg.io (seitenweise, mit Pausen; Schlüssel optional über POKEMONTCG_API_KEY) */
async function ptcgAll(): Promise<PtcgCard[]> {
  const out: PtcgCard[] = [];
  const key = process.env.POKEMONTCG_API_KEY;
  for (let page = 1; page < 200; page++) {
    const url = `https://api.pokemontcg.io/v2/cards?page=${page}&pageSize=250&orderBy=set.releaseDate,number&select=id,name,number,set,images`;
    let data: { data: PtcgCard[]; totalCount: number } | null = null;
    for (let i = 0; i < 6 && !data; i++) {
      try {
        const res = key ? await fetch(url, { headers: { "X-Api-Key": key }, signal: AbortSignal.timeout(60_000) }) : await fetchWithRetry(url);
        if (res.ok) data = (await res.json()) as { data: PtcgCard[]; totalCount: number };
        else await sleep(3000 * (i + 1));
      } catch {
        await sleep(3000 * (i + 1));
      }
    }
    if (!data) throw new Error(`pokemontcg.io Seite ${page} nicht erreichbar`);
    out.push(...data.data);
    if (out.length >= data.totalCount || data.data.length === 0) break;
    await sleep(300);
  }
  return out;
}

async function main() {
  const store = loadStore(option("speicher", ".katalog/karten.jsonl"));
  if (store.size === 0) throw new Error("Kartenkatalog (Zwischenspeicher) fehlt");
  const catalog = [...store.values()].filter((c) => c.game === "pokemon" && (c.lang === "en" || c.lang === "de"));
  const refs = new Set(catalog.map((c) => c.ref));
  // Schlüssel Name + Nummer (beide Sprachen; deutsche Karten haben deutsche Namen, deshalb zusätzlich die englischen über die Kennung)
  const byNameNo = new Set<string>();
  for (const c of catalog) byNameNo.add(`${simple(c.name)}|${localNo(c.number)}`);
  log(`## Katalog-Abgleich Pokémon (deutsch und englisch)`);
  log(`Im Katalog: ${catalog.length} Einträge (en ${catalog.filter((c) => c.lang === "en").length}, de ${catalog.filter((c) => c.lang === "de").length}), ${refs.size} verschiedene Karten`);

  // --- 1. TCGdex: Karten, die TCGdex kennt, aber nicht im Katalog sind ---
  const tcg: Record<"en" | "de", TcgdexSet[]> = { en: await tcgdexSets("en"), de: await tcgdexSets("de") };
  const tcgIds = new Set<string>();
  const tcgEnName = new Map<string, string>();
  const missingTcg: { id: string; set: string; setName: string; localId: string; name: string; lang: string; image: boolean }[] = [];
  for (const lang of ["en", "de"] as const) {
    for (const set of tcg[lang]) {
      for (const c of set.cards ?? []) {
        if (lang === "en") tcgEnName.set(c.id, c.name);
        if (tcgIds.has(c.id)) continue;
        tcgIds.add(c.id);
      }
    }
  }
  const listed = new Set<string>();
  for (const lang of ["en", "de"] as const) {
    for (const set of tcg[lang]) {
      for (const c of set.cards ?? []) {
        if (refs.has(`tcgdex:${c.id}`) || listed.has(c.id)) continue;
        listed.add(c.id);
        missingTcg.push({ id: c.id, set: set.id, setName: set.name, localId: c.localId, name: c.name, lang, image: Boolean(c.image) });
      }
    }
  }
  log(`\n### TCGdex`);
  log(`Verschiedene Karten bei TCGdex (en + de): ${tcgIds.size} · davon nicht im Katalog: ${missingTcg.length} (mit Bild bei TCGdex: ${missingTcg.filter((m) => m.image).length})`);
  const perSet = new Map<string, { name: string; n: number }>();
  for (const m of missingTcg) {
    const e = perSet.get(m.set) ?? { name: m.setName, n: 0 };
    e.n++;
    perSet.set(m.set, e);
  }
  log(`| Set | Name | fehlt |`);
  log(`| --- | --- | --- |`);
  for (const [id, e] of [...perSet].sort((a, b) => b[1].n - a[1].n)) log(`| ${id} | ${e.name} | ${e.n} |`);

  // --- 2. pokemontcg.io: alle englischen Karten ---
  const ptcg = (await ptcgAll()).filter((c) => !isPocketSet(c.set.id));
  // Englische Namen der Katalogkarten (deutsche Einträge über die gleiche TCGdex-Kennung)
  for (const c of catalog) {
    const id = c.ref.startsWith("tcgdex:") ? c.ref.slice(7) : null;
    const en = id ? tcgEnName.get(id) : null;
    if (en) byNameNo.add(`${simple(en)}|${localNo(c.number)}`);
  }
  const missingPtcg = ptcg.filter((c) => !byNameNo.has(`${simple(c.name)}|${localNo(c.number)}`));
  log(`\n### pokemontcg.io`);
  log(`Karten bei pokemontcg.io: ${ptcg.length} · nicht im Katalog (Name + Nummer): ${missingPtcg.length}`);
  const ptcgPerSet = new Map<string, { name: string; series: string; total: number; miss: number }>();
  for (const c of ptcg) {
    const e = ptcgPerSet.get(c.set.id) ?? { name: c.set.name, series: c.set.series, total: 0, miss: 0 };
    e.total++;
    ptcgPerSet.set(c.set.id, e);
  }
  for (const c of missingPtcg) ptcgPerSet.get(c.set.id)!.miss++;
  log(`| Set | Name | Serie | fehlt | von |`);
  log(`| --- | --- | --- | --- | --- |`);
  for (const [id, e] of [...ptcgPerSet].filter(([, e]) => e.miss > 0).sort((a, b) => b[1].miss - a[1].miss)) log(`| ${id} | ${e.name} | ${e.series} | ${e.miss} | ${e.total} |`);

  // --- 3. Gesuchte Karten ---
  const wanted = option("suche", "").split(",").map((s) => s.trim()).filter(Boolean);
  for (const w of wanted) {
    const q = simple(w);
    log(`\n### Suche „${w}“`);
    const inCat = catalog.filter((c) => simple(c.name).includes(q));
    log(`Im Katalog (${inCat.length}): ${inCat.slice(0, 40).map((c) => `${c.name} ${c.setName} ${c.number} ${c.lang}`).join(" · ")}`);
    const inPtcg = ptcg.filter((c) => simple(c.name).includes(q));
    log(`pokemontcg.io (${inPtcg.length}), davon fehlend: ${inPtcg.filter((c) => missingPtcg.includes(c)).map((c) => `${c.name} ${c.set.name} ${c.number}`).join(" · ") || "keine"}`);
  }

  mkdirSync(".katalog", { recursive: true });
  writeFileSync(".katalog/fehlend.json", JSON.stringify({ tcgdex: missingTcg, pokemontcg: missingPtcg }, null, 1));
  log(`\nAlle fehlenden Karten: .katalog/fehlend.json`);
  log(`\nFEHLEND-PTCG-LISTE`);
  for (const c of missingPtcg) log(`PTCG ${c.set.id} | ${c.set.name} | ${c.number} | ${c.name} | ${c.images?.large ?? ""}`);
  log(`\nFEHLEND-TCGDEX-LISTE`);
  for (const m of missingTcg) log(`TCGDEX ${m.id} | ${m.setName} | ${m.localId} | ${m.name} | ${m.lang} | Bild ${m.image ? "ja" : "nein"}`);
}

main().catch((e) => {
  console.log(`Fehler: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
