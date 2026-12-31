"use client";

import { useEffect } from "react";
import { usePathname } from "@/i18n/navigation";
import { setBackTarget } from "@/lib/nav-history";

/**
 * Legt fest, wohin Zurück auf dieser Seite führt.
 * alias: andere Adresse derselben Seite, damit der Verlauf (mit Scrollposition) auch dort passt.
 * fixed (Standard): immer dorthin. fixed={false}: nur, wenn man nicht von einer anderen Seite kam.
 */
export function BackTarget({ href, fixed = true, alias }: { href: string; fixed?: boolean; alias?: string }) {
  const pathname = usePathname();
  useEffect(() => {
    setBackTarget({ path: pathname, href, fixed, alias });
    return () => setBackTarget(null);
  }, [pathname, href, fixed, alias]);
  return null;
}
