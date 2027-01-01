import { useState } from "react";
import { isReturning } from "@/lib/scroll-memory";

type Like = { liked: boolean; count: number };

/** Vom Server bestätigte Herzen seit dem Laden der App; nur im Browser gefüllt. */
const likes = new Map<string, Like>();

/** Anderes Konto oder andere Rolle: nichts vom vorigen behalten. */
export function clearLikes() {
  likes.clear();
}

function rememberLike(id: string, like: Like) {
  likes.set(id, like);
}

/**
 * Beim Zurückgehen zeigt Next.js die Seite von vorhin, also noch ohne das Herz von eben.
 * Nur dann gilt der gemerkte Stand; eine neu geöffnete Seite kommt frisch vom Server.
 */
function currentLike(id: string, fromPage: Like): Like {
  return (isReturning() && likes.get(id)) || fromPage;
}

/** Herz mit Anzahl: sofort umschaltbar, nach dem Zurückgehen richtig, und frische Zahlen vom Server gelten sofort. */
export function useLike(id: string, liked: boolean, count: number) {
  const [like, setLike] = useState(() => currentLike(id, { liked, count }));
  const [page, setPage] = useState({ liked, count });
  if (page.liked !== liked || page.count !== count) {
    setPage({ liked, count });
    setLike({ liked, count });
  }
  const flip = (next: boolean) => setLike((l) => ({ liked: next, count: Math.max(0, l.count + (next ? 1 : -1)) }));
  const confirm = (next: Like) => {
    setLike(next);
    rememberLike(id, next);
  };
  return { ...like, flip, confirm };
}
