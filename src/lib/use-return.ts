"use client";

import { useRouter } from "@/i18n/navigation";
import { pathOf, readTrail } from "@/lib/nav-history";

/**
 * Nach dem Speichern zu einer Seite wechseln, ohne den Verlauf aufzublähen:
 * Liegt genau diese Seite schon im Verlauf vor dem Formular, springt die App dorthin zurück.
 * Sonst ersetzt die Zielseite das Formular. So landet Zurück danach nie wieder im Formular.
 */
export function useReturn() {
  const router = useRouter();
  return (href: string) => {
    const { trail, pos } = readTrail();
    const target = pathOf(href);
    const sameQuery = (entry: string) => !href.includes("?") || entry === href;
    for (let i = pos - 1; i >= 0; i--) {
      if (pathOf(trail[i]) === target && sameQuery(trail[i])) {
        window.history.go(i - pos);
        // Daten der Zielseite auffrischen (z. B. neue Fotos)
        window.setTimeout(() => router.refresh(), 300);
        return;
      }
    }
    router.replace(href);
  };
}
