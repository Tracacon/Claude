/**
 * Selbsttest der Erkennung ohne echte Fotos: Zufällig gewählte Katalogkarten werden wie ein Handyfoto
 * verfälscht (schief, Rand, Spiegelung, unscharf, andere Helligkeit) und dann im Katalog gesucht.
 * Verglichen werden: nur Bildvergleich (Fingerabdruck), nur Feinvergleich und beides zusammen.
 * Das ersetzt keine Tests mit echten Fotos, zeigt aber früh, welches Verfahren trägt.
 */
import type { CatalogGame } from "../../src/lib/card-catalog.ts";
import type { StoredCard } from "./speicher.ts";

/** Ein Kandidat aus dem Bildvergleich mit beiden Wertungen */
export type Candidate = { item: StoredCard; emb: number; fine: number };

export type Method = { label: string; rank: (c: Candidate) => number };

/** Verfahren, die der Selbsttest vergleicht */
export const METHODS: Method[] = [
  { label: "Nur Bildvergleich", rank: (c) => c.emb },
  { label: "Nur Feinvergleich", rank: (c) => c.fine + c.emb * 1e-3 },
  { label: "Beides (Fein × 0,5)", rank: (c) => c.emb + 0.5 * c.fine },
  { label: "Beides (Fein × 1)", rank: (c) => c.emb + c.fine },
  { label: "Beides (Fein × 2)", rank: (c) => c.emb + 2 * c.fine },
];

export type TestOutcome = {
  game: CatalogGame;
  /** Genau diese Karte auf Platz 1 */
  exact: boolean;
  /** Genau diese Karte unter den ersten 5 */
  top5: boolean;
  /** Was auf Platz 1 lag */
  first: StoredCard | null;
};

/** Testkarten gleichmäßig über die Spiele verteilt auswählen */
export function pickTestCards(cards: readonly StoredCard[], count: number, rand: () => number): StoredCard[] {
  const byGame = new Map<CatalogGame, StoredCard[]>();
  for (const c of cards) byGame.set(c.game, [...(byGame.get(c.game) ?? []), c]);
  const games = [...byGame.keys()];
  const out: StoredCard[] = [];
  for (let i = 0; i < count && games.length > 0; i++) {
    const list = byGame.get(games[i % games.length])!;
    out.push(list[Math.floor(rand() * list.length)]);
  }
  return out;
}

/** Kandidaten nach einem Verfahren ordnen und das Ergebnis für die gesuchte Karte bewerten */
export function evaluate(card: StoredCard, candidates: readonly Candidate[], method: Method): TestOutcome {
  const ranked = [...candidates].sort((a, b) => method.rank(b) - method.rank(a));
  return {
    game: card.game,
    exact: ranked[0]?.item.id === card.id,
    top5: ranked.slice(0, 5).some((c) => c.item.id === card.id),
    first: ranked[0]?.item ?? null,
  };
}

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)} %` : "–");
const GAMES: [CatalogGame, string][] = [
  ["pokemon", "Pokémon"],
  ["onepiece", "One Piece"],
];

/** Ergebnis aller Verfahren als Tabelle (Markdown) für die Zusammenfassung bei GitHub */
export function report(results: readonly { method: Method; outcomes: readonly TestOutcome[] }[]): string {
  const games = GAMES.filter(([g]) => results.some((r) => r.outcomes.some((o) => o.game === g)));
  const head = `| Verfahren | ${games.map(([, n]) => `${n}: Platz 1 | ${n}: unter ersten 5`).join(" | ")} |`;
  const line = `|---|${games.map(() => "---|---").join("|")}|`;
  const rows = results.map(({ method, outcomes }) => {
    const cells = games.map(([g]) => {
      const o = outcomes.filter((x) => x.game === g);
      return `${pct(o.filter((x) => x.exact).length, o.length)} | ${pct(o.filter((x) => x.top5).length, o.length)}`;
    });
    return `| ${method.label} | ${cells.join(" | ")} |`;
  });
  const count = results[0]?.outcomes.length ?? 0;
  return [`Testbilder: ${count}`, "", head, line, ...rows].join("\n");
}

const describe = (c: StoredCard) => `${c.name} (${c.lang}, ${c.setName || c.set} ${c.number})`;

/** Verwechslungen als Liste, damit gezielt nachgebessert werden kann */
export function misses(cards: readonly StoredCard[], outcomes: readonly TestOutcome[], max = 15): string {
  const lines: string[] = [];
  outcomes.forEach((o, i) => {
    if (!o.exact && lines.length < max) lines.push(`- ${describe(cards[i])} → erkannt als ${o.first ? describe(o.first) : "nichts"}`);
  });
  return lines.join("\n");
}
