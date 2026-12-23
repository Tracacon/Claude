/**
 * Zufallsgenerator für die Bühne: Nummernbereich und Gewinne werden vorher festgelegt, gezogen wird
 * auf dem Gerät des Teams (ohne Server, damit es auch bei schlechtem Hallen-WLAN läuft).
 */
export type DrawPrize = { id: string; name: string; count: number };
export type NumberDraw = { id: string; prizeId: string; number: number; status: "called" | "claimed" | "absent" };
export type DrawSetup = { from: number | null; to: number | null; prizes: DrawPrize[]; draws: NumberDraw[] };

export const DRAW_STORAGE_KEY = "tracacon-zufallsgenerator-v1";
export const MAX_NUMBER = 99_999;
export const MAX_PRIZE_COUNT = 100;
export const EMPTY_SETUP: DrawSetup = { from: null, to: null, prizes: [], draws: [] };

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

export function validRange(from: unknown, to: unknown): boolean {
  return isInt(from, 1, MAX_NUMBER) && isInt(to, 1, MAX_NUMBER) && from <= to;
}
export const validPrize = (name: string, count: number) => name.trim().length > 0 && name.trim().length <= 90 && isInt(count, 1, MAX_PRIZE_COUNT);

/** Gespeicherter Stand; unbrauchbare Teile werden verworfen statt die Seite zu blockieren */
export function parseSetup(raw: string | null): DrawSetup {
  if (!raw) return EMPTY_SETUP;
  try {
    const d = JSON.parse(raw) as Partial<DrawSetup> | null;
    const range = validRange(d?.from, d?.to);
    const prizes = (Array.isArray(d?.prizes) ? d.prizes : []).filter(
      (p) => p && typeof p.id === "string" && typeof p.name === "string" && validPrize(p.name, p.count));
    const ids = new Set(prizes.map((p) => p.id));
    const draws = (Array.isArray(d?.draws) ? d.draws : []).filter(
      (x) => x && typeof x.id === "string" && ids.has(x.prizeId) && isInt(x.number, 1, MAX_NUMBER) && ["called", "claimed", "absent"].includes(x.status));
    return { from: range ? d!.from! : null, to: range ? d!.to! : null, prizes, draws };
  } catch {
    return EMPTY_SETUP;
  }
}

export const poolSize = (s: DrawSetup) => (s.from === null || s.to === null ? 0 : s.to - s.from + 1);
export const totalPrizes = (s: DrawSetup) => s.prizes.reduce((sum, p) => sum + p.count, 0);
export const activeDraw = (s: DrawSetup) => s.draws.find((d) => d.status === "called") ?? null;
export const prizeLeft = (s: DrawSetup, p: DrawPrize) => p.count - s.draws.filter((d) => d.prizeId === p.id && d.status !== "absent").length;

/** Nummern, die noch nie gezogen wurden. Wer nicht da war, kommt nicht noch einmal dran. */
export function openNumbers(s: DrawSetup): number[] {
  if (s.from === null || s.to === null) return [];
  const used = new Set(s.draws.map((d) => d.number));
  const open: number[] = [];
  for (let n = s.from; n <= s.to; n++) if (!used.has(n)) open.push(n);
  return open;
}

/** Gleich wahrscheinlicher Platz 0 … size−1. Werte am Rand werden verworfen, sonst wären kleine Nummern bevorzugt. */
export function randomIndex(size: number, next: () => number = () => crypto.getRandomValues(new Uint32Array(1))[0]): number {
  const limit = Math.floor(2 ** 32 / size) * size;
  let value = next();
  while (value >= limit) value = next();
  return value % size;
}

/** Zieht eine Nummer. Unverändert, wenn noch jemand aufgerufen ist oder nichts mehr zu ziehen ist. */
export function drawNumber(s: DrawSetup, prizeId: string, id: string, next?: () => number): DrawSetup {
  const prize = s.prizes.find((p) => p.id === prizeId);
  const open = openNumbers(s);
  if (!prize || activeDraw(s) || prizeLeft(s, prize) < 1 || !open.length) return s;
  return { ...s, draws: [...s.draws, { id, prizeId, number: open[randomIndex(open.length, next)], status: "called" }] };
}

export function finishDraw(s: DrawSetup, id: string, status: "claimed" | "absent"): DrawSetup {
  return { ...s, draws: s.draws.map((d) => (d.id === id && d.status === "called" ? { ...d, status } : d)) };
}
