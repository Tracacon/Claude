"use client";

/* eslint-disable @next/next/no-img-element -- Maskottchen sind lokale Assets */
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { entryProgress, printTime, rollEntrySeconds, type EntryState } from "@/lib/entry-state";

/** Uhr für den Einlassstopp, bei Korrekturen rollt sie sichtbar auf den neuen Stand. */
export function EntryClock({ seconds, change, hue, revision }: { seconds: number; change: number | null; hue: number; revision?: number }) {
  const t = useTranslations("Entry");
  return <div className="tc-entry-clock-slot">
    <p className={change !== null ? "tc-entry-clock tc-entry-clock-adjusting" : "tc-entry-clock"}
      data-testid="entry-timer" role="timer" style={{ "--entry-hue": hue } as CSSProperties}>{printTime(seconds)}</p>
    {change !== null && <span key={revision} className={`tc-entry-delta ${change < 0 ? "tc-entry-delta-short" : "tc-entry-delta-long"}`} role="status">
      {change < 0 ? "−" : "+"}{Math.abs(change)} {t("min")}
    </span>}
  </div>;
}

/** Fortschritt des Einlassstopps: Die Figur läuft zur Tür. */
export function EntryTrack({ progress, finished, mascot = "/tracacon-axolotl.webp" }: { progress: number; finished: boolean; mascot?: string }) {
  return <div className="tc-entry-track" aria-hidden="true" data-finished={finished}
    style={{ "--entry-progress": `${progress * 100}%` } as CSSProperties}>
    <span className="tc-entry-track-rail"><span className="tc-entry-track-fill" /></span>
    <svg className="tc-entry-door" viewBox="0 0 32 36" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 33h24M7 33V4h18v29M11 33V8l10 3v19l-10 3zM17.5 20h.1" />
    </svg>
    <img className="tc-entry-mascot" src={mascot} alt="" />
  </div>;
}

export function useStopTimer(active: boolean, actualSeconds: number, state: EntryState | null) {
  const rolling = useRollingTimer(active, actualSeconds, state);
  return { ...rolling, ...entryProgress(rolling.seconds, state?.initialSeconds ?? 0) };
}

function useRollingTimer(active: boolean, actualSeconds: number, state: EntryState | null) {
  const revision = state?.revision;
  const end = state?.stopUntil;
  const minutes = state?.adjustmentMinutes;
  const [animation, setAnimation] = useState<{ revision: number; end: string; seconds: number } | null>(null);
  const previous = useRef<{ revision: number | undefined; end: string | null | undefined; active: boolean }>({
    revision: undefined, end: undefined, active: false,
  });
  const visible = useRef(actualSeconds);
  const actual = useRef(actualSeconds);

  useLayoutEffect(() => { actual.current = actualSeconds; }, [actualSeconds]);
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { revision, end, active };
    if (!active || !before.active || revision === undefined || !end || !before.end ||
        revision === before.revision || end === before.end || !minutes) {
      setAnimation(null);
      return;
    }

    const target = { revision, end };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = reduced ? actual.current : visible.current;
    const start = performance.now();
    const hold = reduced ? 0 : 510;
    const duration = reduced ? 0 : 1360;
    // Freeze the displayed digits before paint; otherwise the next poll flashes the target time first.
    setAnimation({ ...target, seconds: from });
    let frame = 0;
    function tick(now: number) {
      const elapsed = now - start;
      if (elapsed < hold + duration || reduced && elapsed < 950) {
        const seconds = reduced ? actual.current : rollEntrySeconds(from, actual.current, (elapsed - hold) / duration);
        setAnimation({ ...target, seconds });
        frame = requestAnimationFrame(tick);
      } else {
        setAnimation(null);
      }
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, revision, end, minutes]);

  const showing = active && animation !== null && animation.revision === revision && animation.end === end;
  const seconds = showing ? animation.seconds : actualSeconds;
  useLayoutEffect(() => { visible.current = seconds; }, [seconds]);
  return { seconds, change: showing ? (minutes ?? null) : null };
}
