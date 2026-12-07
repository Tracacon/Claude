"use client";

import dynamic from "next/dynamic";

/** Die Testseite braucht Kamera und Browser-Speicher: nur im Browser laden */
const ScanTest = dynamic(() => import("./scan-test").then((m) => m.ScanTest), {
  ssr: false,
  loading: () => <p className="text-cream/70">…</p>,
});

export function ScanTestLoader() {
  return <ScanTest />;
}
