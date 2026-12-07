"use client";

import dynamic from "next/dynamic";
import type { ScanModeProps } from "./scan-mode";

/** Der Scan-Modus braucht Kamera und Browser-Speicher: nur im Browser laden */
const ScanMode = dynamic(() => import("./scan-mode").then((m) => m.ScanMode), {
  ssr: false,
  loading: () => <p className="text-cream/70">…</p>,
});

export function ScanModeLoader(props: ScanModeProps) {
  return <ScanMode {...props} />;
}
