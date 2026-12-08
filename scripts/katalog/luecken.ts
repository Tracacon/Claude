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
  for (const lang of ["en", "de", "ja", "fr"]) {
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

  // Pokémon Japan (offizielle Kartensuche)
  for (const url of [
    "https://www.pokemon-card.com/card-search/resultAPI.php?keyword=&se_ta=&regulation_sidebar_form=all&pg=&illust=&sm_and_keyword=true&page=1",
    "https://www.pokemon-card.com/card-search/details.php/card/46488/regu/all",
  ]) {
    try {
      const res = await fetchWithRetry(url);
      const text = await res.text();
      out.push(`PCJ ${res.status} ${url}\n${text.slice(0, 3000)}`);
      const m = text.match(/<h2[^>]*>[\s\S]{0,400}/g);
      if (m) out.push(`PCJ h2: ${m.slice(0, 5).join(" | ").replace(/\s+/g, " ")}`);
      const num = text.match(/\d{3}\s*\/\s*\d{3}/g);
      if (num) out.push(`PCJ nummern: ${num.slice(0, 5).join(",")}`);
    } catch (e) {
      out.push(`PCJ Fehler ${url}: ${e}`);
    }
  }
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
