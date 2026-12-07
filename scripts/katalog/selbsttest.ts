/**
 * Selbsttest der Erkennung ohne echte Fotos: Zufällig gewählte Katalogkarten werden wie ein Handyfoto
 * verfälscht (schief, Rand, Spiegelung, unscharf, andere Helligkeit) und dann im Katalog gesucht.
 * Das ersetzt keine Tests mit echten Fotos, zeigt aber früh, ob der Bildvergleich grundsätzlich trägt.
 */
import { topMatches, type CatalogGame } from "../../src/lib/card-catalog.ts";
import type { StoredCard } from "./speicher.ts";

export type TestOutcome = {
  game: CatalogGame;
  /** Genau diese Karte auf Platz 1 */
  exact: boolean;
  /** Platz 1 ist dieselbe Karte, aber andere Sprache oder Variante (gleiche Nummer) */
  sameCard: boolean;
  /** Genau diese Karte unter den ersten 5 */
  top5: boolean;
  score: number;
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

export function evaluate(card: StoredCard, query: Float32Array, catalog: readonly StoredCard[]): TestOutcome {
  const hits = topMatches(query, catalog, 5);
  const first = hits[0]?.item;
  return {
    game: card.game,
    exact: first?.id === card.id,
    sameCard: Boolean(first && (first.ref === card.ref || (first.game === card.game && first.number === card.number && first.name === card.name))),
    top5: hits.some((h) => h.item.id === card.id),
    score: hits[0]?.score ?? 0,
  };
}

const GAME_NAMES: Record<CatalogGame, string> = { pokemon: "Pokémon", onepiece: "One Piece" };
const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)} %` : "–");

/** Ergebnis als Tabelle (Markdown) für die Zusammenfassung bei GitHub */
export function report(outcomes: readonly TestOutcome[]): string {
  const rows = (["pokemon", "onepiece"] as const)
    .map((g) => {
      const o = outcomes.filter((x) => x.game === g);
      if (o.length === 0) return null;
      return `| ${GAME_NAMES[g]} | ${o.length} | ${pct(o.filter((x) => x.exact).length, o.length)} | ${pct(o.filter((x) => x.sameCard).length, o.length)} | ${pct(o.filter((x) => x.top5).length, o.length)} |`;
    })
    .filter(Boolean);
  return [
    "| Spiel | Testbilder | Genau richtig (Platz 1) | Richtige Karte, evtl. andere Sprache/Variante | Unter den ersten 5 |",
    "|---|---|---|---|---|",
    ...rows,
  ].join("\n");
}
