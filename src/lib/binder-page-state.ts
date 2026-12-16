import { POCKETS_PER_PAGE } from "@/lib/binder-shared";

const STORAGE_PREFIX = "tc-binder-page:";

export function binderPageStorageKey(key: string): string {
  return `${STORAGE_PREFIX}${key}`;
}

/** Begrenzt eine 0-basierte Seitennummer sicher auf den gültigen Bereich des Binders. */
export function clampBinderPage(page: number, pageCount: number, perView = 1): number {
  const safePerView = Math.max(1, Math.floor(perView));
  const maxPage = Math.max(0, Math.floor(pageCount) - safePerView);
  const safePage = Number.isFinite(page) ? Math.floor(page) : 0;
  return Math.max(0, Math.min(safePage, maxPage));
}

/** Berechnet die passende Startseite für ein Fach (auf Doppelseiten die linke, gerade Seite). */
export function pageForPocket(pocket: number, pocketsPerPage = POCKETS_PER_PAGE, perView = 1): number {
  const rawPage = Math.floor(Math.max(0, pocket) / Math.max(1, pocketsPerPage));
  const safePerView = Math.max(1, Math.floor(perView));
  if (safePerView > 1) {
    return Math.floor(rawPage / safePerView) * safePerView;
  }
  return rawPage;
}

/** Liest eine gespeicherte 0-basierte Binder-Seite (erst aus `?seite=N` [1-basiert], sonst aus sessionStorage). */
export function readSavedBinderPage(
  storageKey: string,
  search?: string,
  storage?: Pick<Storage, "getItem"> | null,
): number | null {
  if (search) {
    const rawParam = new URLSearchParams(search).get("seite");
    if (rawParam !== null && /^\d+$/.test(rawParam)) {
      const n = Number(rawParam);
      if (n >= 1) return n - 1;
    }
  }
  const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : null);
  if (!store) return null;
  try {
    const raw = store.getItem(binderPageStorageKey(storageKey));
    if (raw === null || !/^\d+$/.test(raw)) return null;
    return Number(raw);
  } catch {
    return null;
  }
}

/** Speichert die aktuelle 0-basierte Binder-Seite in sessionStorage für den Rücksprung aus Kartenansichten. */
export function writeSavedBinderPage(
  storageKey: string,
  page: number,
  storage?: Pick<Storage, "setItem"> | null,
): void {
  const store = storage ?? (typeof window !== "undefined" ? window.sessionStorage : null);
  if (!store || !Number.isFinite(page)) return;
  try {
    store.setItem(binderPageStorageKey(storageKey), String(Math.max(0, Math.floor(page))));
  } catch {
    // privater Modus / voller Speicher: still ignorieren
  }
}
