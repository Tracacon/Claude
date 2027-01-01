import { isReturning } from "@/lib/scroll-memory";

type Like = { liked: boolean; count: number };

/** Vom Server bestätigte Herzen seit dem Laden der App; nur im Browser gefüllt. */
const likes = new Map<string, Like>();

export function rememberLike(id: string, like: Like) {
  likes.set(id, like);
}

/**
 * Beim Zurückgehen zeigt Next.js die Seite von vorhin, also noch ohne das Herz von eben.
 * Nur dann gilt der gemerkte Stand; eine neu geöffnete Seite kommt frisch vom Server.
 */
export function currentLike(id: string, fromPage: Like): Like {
  return (isReturning() && likes.get(id)) || fromPage;
}
