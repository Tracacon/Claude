export type EntryState = {
  serverNow: string;
  confirmedAt?: string;
  stopUntil: string | null;
  initialSeconds: number;
  adjustmentMinutes: number;
  revision: number;
  hasQueue: boolean;
  calledThrough: number;
  lastCallFrom: number;
  issued?: number;
  admitted?: number;
};

export const entryActions = ["stop", "open", "adjust", "issue", "call", "admit"] as const;
export type EntryAction = typeof entryActions[number];
export type EntryResult = { error: string } | { state: EntryState | null; number?: number | null };
export const ENTRY_MAX_CALL = 500;

export function entryTime(state: EntryState | null, now: number) {
  const end = state?.stopUntil ? Date.parse(state.stopUntil) : 0;
  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  const progress = state?.initialSeconds ? 1 - Math.min(1, seconds / state.initialSeconds) : 0;
  // 0 (rot), 0.5 (orange), 1 (grün); eine Korrektur startet nicht bei Rot neu.
  const hue = progress <= .5 ? 7 + progress * 2 * 29 : 36 + (progress - .5) * 2 * 105;
  return { seconds, progress, hue, stopped: seconds > 0 };
}

export function printTime(seconds: number) {
  const fmt = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const s = seconds % 60;
  return h ? `${fmt(h)}:${fmt(m)}:${fmt(s)}` : `${fmt(m)}:${fmt(s)}`;
}
