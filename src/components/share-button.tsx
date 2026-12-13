"use client";

import { useState } from "react";

/** Teilen über das Handy-Menü, sonst Link kopieren */
export function ShareButton({ title, path, label, copied }: { title: string; path: string; label: string; copied: string }) {
  const [done, setDone] = useState(false);
  const [manual, setManual] = useState("");
  async function share() {
    const url = `${window.location.origin}/${document.documentElement.lang}${path}`;
    if (navigator.share) {
      try { await navigator.share({ title, url }); return; }
      catch (error) { if (error instanceof Error && error.name === "AbortError") return; }
    }
    try {
      if (!navigator.clipboard) throw new Error();
      await navigator.clipboard.writeText(url);
      setManual("");
    } catch {
      setManual(url);
      return;
    }
    setDone(true);
    setTimeout(() => setDone(false), 2000);
  }
  if (manual) return <input className="input w-full" aria-label={label} readOnly onFocus={(e) => e.target.select()} value={manual} />;
  return (
    <button type="button" onClick={share} className="btn-ghost">
      ↗ {done ? copied : label}
    </button>
  );
}
