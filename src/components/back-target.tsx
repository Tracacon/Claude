"use client";

import { useEffect } from "react";
import { usePathname } from "@/i18n/navigation";
import { setBackTarget } from "@/lib/nav-history";

/**
 * Legt fest, wohin Zurück auf dieser Seite führt.
 * fixed (Standard): immer dorthin. fixed={false}: nur, wenn man nicht von einer anderen Seite kam.
 */
export function BackTarget({ href, fixed = true }: { href: string; fixed?: boolean }) {
  const pathname = usePathname();
  useEffect(() => {
    setBackTarget({ path: pathname, href, fixed });
    return () => setBackTarget(null);
  }, [pathname, href, fixed]);
  return null;
}
