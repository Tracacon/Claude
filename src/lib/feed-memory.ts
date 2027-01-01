import type { FeedItem, PostItem } from "@/lib/feed-shared";

const MAX_AGE_MS = 30 * 60_000;
const keyOf = (x: FeedItem) => `${x.type}:${x.id}`;

export type FeedMemory = { viewer: string; items: FeedItem[]; done: boolean; at: number };

/** Zuletzt gezeigter Feed mit allem Nachgeladenen; nur im Browser gefüllt, nie auf dem Server. */
let memory: FeedMemory | null = null;

export const readFeed = () => memory;
/** Anderes Konto oder andere Rolle: nichts vom vorigen behalten. */
export function clearFeed() {
  memory = null;
}
export function rememberFeed(next: FeedMemory) {
  memory = next;
}
/** Gelöschter Beitrag: darf auch nach dem Zurückgehen nicht wieder auftauchen. */
export function forgetPost(id: string) {
  if (memory) memory = { ...memory, items: memory.items.filter((x) => x.type !== "post" || x.id !== id) };
}

/**
 * Nach dem Zurückgehen: frische erste Seite plus die schon nachgeladenen älteren Beiträge.
 * Nur für dasselbe Konto. Was auf der ersten Seite inzwischen fehlt (z. B. gelöscht), bleibt weg.
 */
export function restoreFeed(fresh: FeedItem[], memory: FeedMemory | null, viewer: string, now: number): { items: FeedItem[]; done: boolean } | null {
  const last = fresh.at(-1);
  if (!memory || !last || memory.viewer !== viewer || now - memory.at > MAX_AGE_MS) return null;
  const seen = new Set(fresh.map(keyOf));
  // Ohne Anschluss an die neue erste Seite würde eine Lücke entstehen.
  if (!memory.items.some((x) => seen.has(keyOf(x)))) return null;
  const older = memory.items.filter((x) => !seen.has(keyOf(x)) && x.sort_at <= last.sort_at);
  return older.length ? { items: [...fresh, ...older], done: memory.done } : null;
}

/**
 * Nachgeladene Beiträge mit frisch geholten Seiten abgleichen: Was dort fehlt (gelöscht, ausgeblendet, nur noch für
 * Follower), fällt weg, der Rest wird aktualisiert. Geprüft ist alles vor `from` bis einschließlich `to` (null = bis zum Ende).
 */
export function dropGone(items: FeedItem[], fresh: FeedItem[], from: string, to: string | null): FeedItem[] {
  const now = new Map(fresh.map((x) => [keyOf(x), x]));
  return items.flatMap((x) => {
    if (x.sort_at >= from || (to !== null && x.sort_at < to)) return [x];
    const current = now.get(keyOf(x));
    return current ? [current] : [];
  });
}

/** Beitragsstrom nach frischen Daten: neuer Anfang, Nachgeladenes nur, wenn es noch zur Liste gehört. */
export function mergeStream(initial: PostItem[], rest: string[], shown: PostItem[]) {
  const first = new Set(initial.map((x) => x.id));
  const allowed = new Set(rest);
  const older = shown.filter((x) => !first.has(x.id) && allowed.has(x.id));
  const loaded = new Set(older.map((x) => x.id));
  return { items: [...initial, ...older], queue: rest.filter((id) => !loaded.has(id)) };
}
