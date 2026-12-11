import type { PublicDraw } from "./model";

export type WinnerWindow = { startsAt: string; endsAt: string };
export type WinnerCopy = { headline: string; next: string; number: string; dismiss: string };

export function matchWinner(number: string, value: unknown): PublicDraw | null {
  if (!value || typeof value !== "object" || !("draw" in value)) return null;
  const draw = value.draw;
  if (!draw || typeof draw !== "object" || !("number" in draw) || draw.number !== number ||
    !("id" in draw) || typeof draw.id !== "string" || !draw.id ||
    !("prize" in draw) || typeof draw.prize !== "string") return null;
  return { id: draw.id, number, prize: draw.prize };
}

export function winnerPollStart(window: WinnerWindow, rehearsal: boolean, now = Date.now()): number | null {
  if (rehearsal) return 0;
  const start = Date.parse(window.startsAt);
  const end = Date.parse(window.endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end || now >= end + 20_000) return null;
  // Kein Dauerpolling vom Einlass bis zur Ziehung. Ein kurzer Puffer toleriert leicht falsche Handyuhren.
  return Math.min(60 * 60_000, Math.max(0, start - now - 20_000));
}
