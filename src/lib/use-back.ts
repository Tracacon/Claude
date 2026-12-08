"use client";

import { usePathname, useRouter } from "@/i18n/navigation";
import { decideBack, getBackTarget, readTrail, TOP_LEVEL } from "@/lib/nav-history";

/**
 * Zurück zur übergeordneten Seite – für den Pfeil oben links, das Wischen vom linken Rand
 * und die „← Zurück“-Links auf einzelnen Seiten. Alle nutzen dieselbe Regel (siehe nav-history.ts).
 */
export function useBack() {
  const pathname = usePathname();
  const router = useRouter();
  const canGoBack = !TOP_LEVEL.has(pathname);
  const goBack = (fallback?: string) => {
    const { trail, pos } = readTrail();
    const declared = getBackTarget(pathname) ?? (fallback ? { href: fallback, fixed: false } : null);
    const d = decideBack(trail, pos, pathname, declared);
    if (d.kind === "go") window.history.go(d.delta);
    else if (d.kind === "replace") router.replace(d.href);
  };
  return { canGoBack, goBack };
}
