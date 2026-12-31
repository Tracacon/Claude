/**
 * Erneuert src/lib/card-images-extra.json: Bilder für Karten, die bei TCGdex weder auf Deutsch noch auf Englisch
 * eins haben. Die App zeigt sie in Sammlung, Binder und Scan-Übersicht. Bei neuen Sets oder Promos von Hand starten:
 *   node --experimental-strip-types scripts/katalog/kartenbilder.ts
 * (dauert etwa 3 Minuten, braucht keine Zugangsdaten)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { findImages } from "./bildsuche.ts";
import { tcgdexSets, type TcgdexSet } from "./quellen.ts";

const FILE = new URL("../../src/lib/card-images-extra.json", import.meta.url);

/** Adresse des großen Bildes → Kurzform (Quelle und Pfad), null bei unbekannter Quelle */
export function shortForm(url: string): string | null {
  const rules: [string, RegExp][] = [
    ["p", /^https:\/\/images\.pokemontcg\.io\/([\w./-]+)_hires\.png$/],
    ["s", /^https:\/\/images\.scrydex\.com\/pokemon\/([\w.-]+)\/large$/],
    ["l", /^https:\/\/limitlesstcg\.nyc3\.digitaloceanspaces\.com\/tpci\/([\w/]+)_LG\.png$/],
    ["t", /^https:\/\/assets\.tcgdex\.net\/([\w./-]+)\/high\.webp$/],
  ];
  for (const [key, re] of rules) {
    const m = url.match(re);
    if (m) return `${key}:${m[1]}`;
  }
  return null;
}

async function main() {
  const [de, en] = await Promise.all([tcgdexSets("de"), tcgdexSets("en")]);
  const known = new Set([...de, ...en].flatMap((s) => (s.cards ?? []).filter((c) => c.image?.startsWith("https://assets.tcgdex.net/")).map((c) => c.id)));
  const without = (sets: TcgdexSet[], skip: Set<string>) =>
    sets.map((s) => ({ ...s, cards: (s.cards ?? []).filter((c) => c.id && !known.has(c.id) && !skip.has(c.id)) })).filter((s) => s.cards.length > 0);
  const german = without(de, new Set());
  const english = without(en, new Set(german.flatMap((s) => s.cards.map((c) => c.id))));
  const [a, b] = await Promise.all([findImages(german, "de"), findImages(english, "en")]);

  // Bekannte Einträge bleiben, falls eine Quelle heute nicht antwortet
  const list: Record<string, string> = JSON.parse(readFileSync(FILE, "utf8"));
  for (const c of [...a.cards, ...b.cards]) {
    const id = c.ref.replace(/^tcgdex:/, "");
    const short = shortForm(c.image);
    if (short && /^[A-Za-z0-9._-]{1,60}$/.test(id)) list[id] = short;
  }
  writeFileSync(FILE, `${JSON.stringify(Object.fromEntries(Object.entries(list).sort(([x], [y]) => (x < y ? -1 : 1))), null, 0).replace(/","/g, '",\n"').replace("{", "{\n").replace(/}$/, "\n}")}\n`);
  console.log(`${Object.keys(list).length} Bilder · weiter ohne Bild: ${a.missing.length} deutsch, ${b.missing.length} nur englisch`);
}

if (process.argv[1]?.endsWith("kartenbilder.ts")) await main();
