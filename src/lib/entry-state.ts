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
  closed?: boolean;
  cashManaged?: boolean;
  cashCurrent?: number | null;
  paidCalling?: number[];
  firstBatch?: number;
  missed?: number;
  replacementSlots?: number;
  waitingAtDoor?: number[];
  issued?: number;
  admitted?: number;
};

export const entryActions = ["stop", "open", "adjust", "issue", "call", "admit", "plan", "close", "miss", "unmiss"] as const;
export type EntryAction = typeof entryActions[number];
export type EntryResult = { error: string } | { state: EntryState | null; number?: number | null };
export const ENTRY_MAX_CALL = 500;

export function entryTime(state: EntryState | null, now: number) {
  const end = state?.stopUntil ? Date.parse(state.stopUntil) : 0;
  const seconds = Math.max(0, Math.ceil((end - now) / 1000));
  return { seconds, ...entryProgress(seconds, state?.initialSeconds ?? 0), stopped: seconds > 0 };
}

export function entryProgress(seconds: number, initialSeconds: number) {
  const progress = initialSeconds ? 1 - Math.min(1, Math.max(0, seconds) / initialSeconds) : 0;
  // Erst bei 0:00 grün. Bis dahin bleibt die gut lesbare Uhr rot bis gold.
  const hue = seconds <= 0 ? 141 : progress * 48;
  return { progress, hue };
}

/** Weich anlaufen, in der Mitte schnell werden, weich abbremsen. */
export function rollEntrySeconds(from: number, to: number, fraction: number) {
  const p = Math.min(1, Math.max(0, fraction));
  return Math.round(from + (to - from) * p * p * (3 - 2 * p));
}

export function printTime(seconds: number) {
  const fmt = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const s = seconds % 60;
  return h ? `${fmt(h)}:${fmt(m)}:${fmt(s)}` : `${fmt(m)}:${fmt(s)}`;
}

export function entryApiUrl(event: string, desk: boolean, number?: number) {
  const params = new URLSearchParams();
  if (desk) params.set("tageskasse", "1");
  if (number !== undefined) params.set("nummer", String(number));
  const query = params.toString();
  return `/api/einlass/${event}${query ? `?${query}` : ""}`;
}
