/**
 * Lückenbericht: Wie vollständig sind die Quellen? (nur lesen, schreibt nichts)
 * node scripts/katalog/luecken.ts
 */
import { mapLimit, fetchWithRetry } from "./quellen.ts";

const TCGDEX = "https://api.tcgdex.net/v2";
type Brief = { id: string; name: string; cardCount?: { total?: number; official?: number } };
type Full = Brief & { releaseDate?: string; serie?: { id: string }; cards?: { id: string; localId: string; name: string; image?: string }[] };

async function json<T>(url: string): Promise<T | null> {
  const res = await fetchWithRetry(url);
  if (!res.ok) return null;
  return (await res.json()) as T;
}

async function tcgdex(lang: string) {
  const sets = (await json<Brief[]>(`${TCGDEX}/${lang}/sets`)) ?? [];
  const full = await mapLimit(sets, 4, (s) => json<Full>(`${TCGDEX}/${lang}/sets/${encodeURIComponent(s.id)}`).catch(() => null));
  return full.filter((s): s is Full => !!s);
}

async function main() {
  const out: string[] = [];
  const by: Record<string, Map<string, Full>> = {};
  for (const lang of process.env.NUR_PCJ ? [] : ["en", "de", "ja", "fr"]) {
    const sets = await tcgdex(lang);
    by[lang] = new Map(sets.map((s) => [s.id, s]));
    let cards = 0, img = 0, declared = 0;
    for (const s of sets) {
      cards += s.cards?.length ?? 0;
      img += s.cards?.filter((c) => c.image).length ?? 0;
      declared += s.cardCount?.total ?? 0;
    }
    out.push(`TCGDEX ${lang}: sets=${sets.length} karten=${cards} mitBild=${img} angegeben=${declared}`);
  }
  // Pokémon Japan: Aufbau der Detailseite (Nummer, Set, Bild)
  for (const id of ["46488", "50856", "36718"]) {
    const url = `https://www.pokemon-card.com/card-search/details.php/card/${id}/regu/all`;
    try {
      const text = await (await fetchWithRetry(url)).text();
      const body = text.slice(text.indexOf("<body")).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<(?:svg|noscript)[\s\S]*?<\/(?:svg|noscript)>/g, "");
      const i = body.search(/card_images/);
      out.push(`PCJ ${id} um Bild:\n${body.slice(Math.max(0, i - 1500), i + 2500).replace(/\n\s*\n/g, "\n")}`);
      const j = body.search(/subtext|collector|number|regulation|illustrator|イラストレーター/i);
      out.push(`PCJ ${id} um Nummer:\n${body.slice(Math.max(0, j - 800), j + 1200).replace(/\n\s*\n/g, "\n")}`);
    } catch (e) {
      out.push(`PCJ Fehler ${url}: ${e}`);
    }
  }
  // Suche nach Set einschränken?
  for (const q of ["pg=", "se_ta=&pg=SV8"]) {
    try {
      const t = await (await fetchWithRetry(`https://www.pokemon-card.com/card-search/resultAPI.php?keyword=&regulation_sidebar_form=all&${q}&sm_and_keyword=true&page=607`)).text();
      out.push(`PCJ letzte Seite (${q}): ${t.slice(0, 1200)}`);
    } catch (e) { out.push(`PCJ Fehler ${e}`); }
  }
  if (process.env.NUR_PCJ) { console.log(out.join("\n")); return; }
  // Deutsch gegen Englisch: gleiche Kartenkennung
  const en = new Map<string, { image?: string; set: string }>();
  for (const s of by.en.values()) for (const c of s.cards ?? []) en.set(c.id, { image: c.image, set: s.id });
  const de = new Map<string, { image?: string; set: string }>();
  for (const s of by.de.values()) for (const c of s.cards ?? []) de.set(c.id, { image: c.image, set: s.id });
  let deNoImgEnImg = 0, enOnly = 0, enOnlyImg = 0;
  const perSet = new Map<string, number>();
  for (const [id, d] of de) if (!d.image && en.get(id)?.image) { deNoImgEnImg++; perSet.set(d.set, (perSet.get(d.set) ?? 0) + 1); }
  const enOnlySets = new Map<string, number>();
  for (const [id, e] of en) if (!de.has(id)) { enOnly++; if (e.image) { enOnlyImg++; enOnlySets.set(e.set, (enOnlySets.get(e.set) ?? 0) + 1); } }
  out.push(`DE ohne Bild, EN mit Bild (gleiche Kennung): ${deNoImgEnImg}`);
  out.push(`DE-Lücke je Set: ${[...perSet].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([s, n]) => `${s}:${n}`).join(" ")}`);
  out.push(`Nur EN (Kennung fehlt in DE): ${enOnly}, davon mit Bild ${enOnlyImg}`);
  out.push(`Nur-EN je Set: ${[...enOnlySets].sort((a, b) => b[1] - a[1]).slice(0, 80).map(([s, n]) => `${s}:${n}`).join(" ")}`);
  const deSets = [...by.de.values()].map((s) => `${s.id}(${s.cards?.length ?? 0}/${s.cards?.filter((c) => c.image).length ?? 0})`);
  out.push(`DE-Sets: ${deSets.join(" ")}`);
  const jaSets = [...by.ja.values()].map((s) => `${s.id}(${s.cards?.length ?? 0}/${s.cards?.filter((c) => c.image).length ?? 0})`);
  out.push(`JA-Sets: ${jaSets.join(" ")}`);
  // Beispiel einer englischen Karte mit Bild in einem Set, das in DE fehlt
  const sample = [...en].find(([id, e]) => !de.has(id) && e.image);
  out.push(`Beispiel Nur-EN: ${sample?.[0]} ${sample?.[1].image}`);

  // One Piece englisch offiziell
  try {
    const res = await fetchWithRetry("https://en.onepiece-cardgame.com/cardlist/?series=569101");
    const t = await res.text();
    out.push(`OPEN ${res.status} len=${t.length} bilder=${(t.match(/images\/cardlist\/card\/[A-Za-z0-9_-]+\.png/g) ?? []).length}`);
    out.push(`OPEN serien: ${(t.match(/<option value="(\d+)"[^>]*>[^<]+/g) ?? []).slice(0, 80).join(" | ")}`);
  } catch (e) {
    out.push(`OPEN Fehler ${e}`);
  }
  console.log(out.join("\n"));
}

await main();
