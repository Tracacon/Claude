/**
 * Zufallsgenerator für die Bühne: Losfarben mit Nummernbereich und Gewinne werden vorher festgelegt, gezogen wird
 * auf dem Gerät des Teams (ohne Server, damit es auch bei schlechtem Hallen-WLAN läuft).
 */
export const DRAW_COLORS = {
  red: { background: "#d6223a", text: "#ffffff" },
  blue: { background: "#1f5fd0", text: "#ffffff" },
  green: { background: "#157a42", text: "#ffffff" },
  yellow: { background: "#ffd51f", text: "#120d17" },
  orange: { background: "#ff8a1f", text: "#120d17" },
  pink: { background: "#ff9ec7", text: "#120d17" },
  purple: { background: "#7434b8", text: "#ffffff" },
  turquoise: { background: "#3fd6d0", text: "#120d17" },
  brown: { background: "#7a4a24", text: "#ffffff" },
  grey: { background: "#c3c5cb", text: "#120d17" },
  white: { background: "#ffffff", text: "#120d17" },
  black: { background: "#120d17", text: "#ffffff" },
} as const;
export type DrawColor = keyof typeof DRAW_COLORS;
export const COLOR_KEYS = Object.keys(DRAW_COLORS) as DrawColor[];
export const isDrawColor = (v: unknown): v is DrawColor => typeof v === "string" && Object.hasOwn(DRAW_COLORS, v);

/** Lose einer Farbe von–bis. Dieselbe Farbe darf mehrere Bereiche haben, aber kein Los doppelt. */
export type DrawRange = { id: string; color: DrawColor; from: number; to: number };
export type DrawPrize = { id: string; name: string; count: number };
export type NumberDraw = { id: string; prizeId: string; color: DrawColor; number: number; status: "called" | "claimed" | "absent" };
export type DrawSetup = { ranges: DrawRange[]; prizes: DrawPrize[]; draws: NumberDraw[]; roundColor?: DrawColor };

export const DRAW_STORAGE_KEY = "tracacon-zufallsgenerator-v1";
export const MAX_NUMBER = 99_999;
export const MAX_PRIZE_COUNT = 100;
export const EMPTY_SETUP: DrawSetup = { ranges: [], prizes: [], draws: [] };

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

export function validRange(from: unknown, to: unknown): boolean {
  return isInt(from, 1, MAX_NUMBER) && isInt(to, 1, MAX_NUMBER) && from <= to;
}
export const validPrize = (name: string, count: number) => name.trim().length > 0 && name.trim().length <= 90 && isInt(count, 1, MAX_PRIZE_COUNT);

export const overlaps = (ranges: DrawRange[], next: Pick<DrawRange, "color" | "from" | "to">) =>
  ranges.some((r) => r.color === next.color && r.from <= next.to && next.from <= r.to);
export const rangeUsed = (s: DrawSetup, r: DrawRange) => s.draws.some((d) => d.color === r.color && d.number >= r.from && d.number <= r.to);

/** Gespeicherter Stand; unbrauchbare Teile werden verworfen statt die Seite zu blockieren */
export function parseSetup(raw: string | null): DrawSetup {
  if (!raw) return EMPTY_SETUP;
  try {
    const d = JSON.parse(raw) as Partial<DrawSetup> | null;
    const ranges: DrawRange[] = [];
    for (const r of Array.isArray(d?.ranges) ? d.ranges : []) {
      if (r && typeof r.id === "string" && isDrawColor(r.color) && validRange(r.from, r.to) && !overlaps(ranges, r)) ranges.push(r);
    }
    const prizes = (Array.isArray(d?.prizes) ? d.prizes : []).filter(
      (p) => p && typeof p.id === "string" && typeof p.name === "string" && validPrize(p.name, p.count));
    const ids = new Set(prizes.map((p) => p.id));
    const draws = (Array.isArray(d?.draws) ? d.draws : []).filter(
      (x) => x && typeof x.id === "string" && ids.has(x.prizeId) && isDrawColor(x.color) && isInt(x.number, 1, MAX_NUMBER) && ["called", "claimed", "absent"].includes(x.status));
    return { ranges, prizes, draws, ...(isDrawColor(d?.roundColor) ? { roundColor: d.roundColor } : {}) };
  } catch {
    return EMPTY_SETUP;
  }
}

export const poolSize = (s: DrawSetup) => s.ranges.reduce((sum, r) => sum + r.to - r.from + 1, 0);
export const totalPrizes = (s: DrawSetup) => s.prizes.reduce((sum, p) => sum + p.count, 0);
export const activeDraw = (s: DrawSetup) => s.draws.find((d) => d.status === "called") ?? null;
export const prizeLeft = (s: DrawSetup, p: DrawPrize) => p.count - s.draws.filter((d) => d.prizeId === p.id && d.status !== "absent").length;

/** Lose, die noch nie gezogen wurden. Wer nicht da war, kommt nicht noch einmal dran. */
export function openTickets(s: DrawSetup, color: DrawColor | null = s.roundColor ?? null): { color: DrawColor; number: number }[] {
  const used = new Set(s.draws.map((d) => `${d.color}:${d.number}`));
  const open: { color: DrawColor; number: number }[] = [];
  for (const range of s.ranges) {
    if (color && range.color !== color) continue;
    for (let number = range.from; number <= range.to; number++) if (!used.has(`${range.color}:${number}`)) open.push({ color: range.color, number });
  }
  return open;
}

/** Übersicht ohne große Ticket-Arrays aufzubauen; zählt denselben offenen Farbtopf wie openTickets. */
export function countOpenTickets(s: DrawSetup, color: DrawColor | null = s.roundColor ?? null): number {
  const ranges = color ? s.ranges.filter((r) => r.color === color) : s.ranges;
  const size = ranges.reduce((sum, r) => sum + r.to - r.from + 1, 0);
  const used = new Set(s.draws.filter((d) => ranges.some((r) => r.color === d.color && d.number >= r.from && d.number <= r.to)).map((d) => `${d.color}:${d.number}`));
  return size - used.size;
}

/** Gleich wahrscheinlicher Platz 0 … size−1. Werte am Rand werden verworfen, sonst wären kleine Nummern bevorzugt. */
export function randomIndex(size: number, next: () => number = () => crypto.getRandomValues(new Uint32Array(1))[0]): number {
  const limit = Math.floor(2 ** 32 / size) * size;
  let value = next();
  while (value >= limit) value = next();
  return value % size;
}

/** Zieht gleichverteilt aus der ausdrücklich gewählten Runde; ohne Auswahl aus allen Farben wie bisher. */
export function drawNumber(s: DrawSetup, prizeId: string, id: string, next?: () => number): DrawSetup {
  return drawFromColor(s, prizeId, id, s.roundColor ?? null, next);
}

function drawFromColor(s: DrawSetup, prizeId: string, id: string, color: DrawColor | null, next?: () => number): DrawSetup {
  const prize = s.prizes.find((p) => p.id === prizeId);
  if (!prize || activeDraw(s) || prizeLeft(s, prize) < 1) return s;
  const open = openTickets(s, color);
  if (!open.length) return s;
  return { ...s, draws: [...s.draws, { id, prizeId, ...open[randomIndex(open.length, next)], status: "called" }] };
}

export function finishDraw(s: DrawSetup, id: string, status: "claimed" | "absent"): DrawSetup {
  return { ...s, draws: s.draws.map((d) => (d.id === id && d.status === "called" ? { ...d, status } : d)) };
}

/** Rundenauswahl ändert nur den Filter. Eine offene Ziehung muss erst beendet sein. */
export function selectDrawRound(s: DrawSetup, color: DrawColor | null): DrawSetup {
  if (activeDraw(s) || (color && !s.ranges.some((r) => r.color === color))) return s;
  if (color) return { ...s, roundColor: color };
  const next = { ...s };
  delete next.roundColor;
  return next;
}

/** Eine explizite Abwesenheit und Neuziehung bleiben immer in der Farbe des ursprünglichen Loses. */
export function redrawAbsent(s: DrawSetup, oldId: string, id: string, next?: () => number): DrawSetup {
  const draw = activeDraw(s);
  if (!draw || draw.id !== oldId) return s;
  // Auch bei erschöpftem Farbtopf nie still mit einer anderen Farbe weitermachen.
  return drawFromColor(finishDraw(s, oldId, "absent"), draw.prizeId, id, draw.color, next);
}
