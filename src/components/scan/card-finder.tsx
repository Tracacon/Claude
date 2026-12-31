"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { findCards } from "@/lib/actions/cards";
import type { ScanHit } from "@/lib/card-scan";
import { HitPicker } from "./scan-review";

/** So viele Suchtreffer werden gezeigt (mit Bild) */
const MAX_SHOWN = 12;

/**
 * Karte in der Scan-Übersicht selbst suchen, wenn der Scanner sie nicht oder falsch erkannt hat:
 * Name oder Nummer eintippen, richtige Karte antippen. Kostet keinen Scan.
 */
export function CardFinder({ start, nameOf, onPick }: { start: string; nameOf: (h: ScanHit) => string; onPick: (hit: ScanHit) => void }) {
  const t = useTranslations("ScanMode");
  const id = useId();
  const [text, setText] = useState(start);
  const [hits, setHits] = useState<ScanHit[] | null>(null);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function search(e: React.FormEvent) {
    e.preventDefault();
    if (text.trim().length < 2 || state === "busy") return;
    setState("busy");
    const r = await findCards(text).catch(() => ({ error: "card_search_failed" }) as const);
    if ("error" in r) {
      setHits(null);
      setState("failed");
      return;
    }
    setHits(r.hits.slice(0, MAX_SHOWN).map((h) => ({ ...h, code: null })));
    setState("idle");
  }

  return (
    <div className="space-y-2" data-no-swipe>
      <form onSubmit={search} role="search">
        <label htmlFor={id} className="label">{t("findCard")}</label>
        <div className="flex gap-2">
          <input id={id} type="search" enterKeyHint="search" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("findPlaceholder")} className="input min-w-0 flex-1 py-2" />
          <button type="submit" disabled={state === "busy" || text.trim().length < 2} className="btn btn-ghost shrink-0 px-4 py-2">{state === "busy" ? t("finding") : t("find")}</button>
        </div>
      </form>
      <div aria-live="polite">
        {state === "failed" && <p className="error">{t("findFailed")}</p>}
        {state !== "failed" && hits?.length === 0 && <p className="text-sm text-cream/80">{t("findNone")}</p>}
      </div>
      {hits && hits.length > 0 && <HitPicker label={t("whichCard")} hits={hits} picked={-1} nameOf={nameOf} onPick={(i) => onPick(hits[i])} />}
    </div>
  );
}
