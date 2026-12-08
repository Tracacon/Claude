/**
 * Selbsttest der Erkennung ohne echte Fotos: Zufällig gewählte Katalogkarten werden wie ein Handyfoto
 * verfälscht (schief, Rand, Spiegelung, unscharf, andere Helligkeit) und dann im Katalog gesucht.
 * Verglichen werden: nur Bildvergleich (Fingerabdruck), nur Feinvergleich und beides zusammen.
 * Das ersetzt keine Tests mit echten Fotos, zeigt aber früh, welches Verfahren trägt.
 */
import type { CatalogGame } from "../../src/lib/card-catalog.ts";
import type { StoredCard } from "./speicher.ts";

/** Ein Kandidat aus dem Bildvergleich mit beiden Wertungen; pos = Platz im Bildvergleich (0 = bester) */
export type Candidate = { item: StoredCard; emb: number; fine: number; pos: number };

/** limit: nur so viele Kandidaten aus dem Bildvergleich berücksichtigen */
export type Method = { label: string; rank: (c: Candidate) => number; limit?: number };

/** Verfahren, die der Selbsttest vergleicht (die App benutzt combinedScore mit CANDIDATES Kandidaten) */
export const METHODS: Method[] = [
  { label: "Nur Bildvergleich", rank: (c) => c.emb },
  { label: "Feinvergleich, 20 Kandidaten", rank: (c) => c.fine + 0.01 * c.emb, limit: 20 },
  { label: "Feinvergleich, 30 Kandidaten", rank: (c) => c.fine + 0.01 * c.emb, limit: 30 },
  { label: "Feinvergleich, 40 Kandidaten", rank: (c) => c.fine + 0.01 * c.emb, limit: 40 },
  { label: "Feinvergleich, 50 Kandidaten", rank: (c) => c.fine + 0.01 * c.emb, limit: 50 },
  { label: "Fein + 0,2 × Bild, 40 Kandidaten", rank: (c) => c.fine + 0.2 * c.emb, limit: 40 },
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
  const pool = method.limit ? candidates.filter((c) => c.pos < method.limit!) : candidates;
  const ranked = [...pool].sort((a, b) => method.rank(b) - method.rank(a));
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

/**
 * Wie verlässlich ist „sicher“? Für verschiedene Schwellen: Anteil der Fotos, die als sicher gelten,
 * und wie viele davon wirklich richtig sind. Rangfolge wie in der App (Feinvergleich, 40 Kandidaten).
 */
export function sureReport(cards: readonly StoredCard[], all: readonly Candidate[][]): string {
  const rows: string[] = ["| Mindest-Feinvergleich | Mindest-Abstand | als sicher | davon richtig |", "|---|---|---|---|"];
  for (const minFine of [0.4, 0.5, 0.6]) {
    for (const gap of [0.03, 0.05, 0.08]) {
      let sure = 0;
      let right = 0;
      all.forEach((cands, i) => {
        const ranked = cands.filter((c) => c.pos < 40).sort((a, b) => b.fine + 0.01 * b.emb - (a.fine + 0.01 * a.emb));
        const first = ranked[0];
        const rival = ranked.find((c) => c.item.ref !== first?.item.ref);
        if (first && first.fine >= minFine && (!rival || first.fine - rival.fine >= gap)) {
          sure++;
          if (first.item.id === cards[i].id || first.item.ref === cards[i].ref) right++;
        }
      });
      rows.push(`| ${minFine} | ${gap} | ${pct(sure, all.length)} | ${pct(right, sure)} |`);
    }
  }
  return rows.join("\n");
}
