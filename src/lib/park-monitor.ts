/** Freizeitpark-Monitor am Einlass: Was zeigt der Bildschirm wann? Reine Rechnung ohne Anzeige. */

import type { EntryState } from "./entry-state";

export type ParkTimes = { early: string | null; regular: string; late: string | null; late16?: string | null; ends: string };
export type ParkPhase = "early" | "regular" | "late" | "late16";
export type ParkStep = { key: ParkPhase; at: number };
/** live = das Einlass-Team steuert gerade; ohne Einlasszeiten gilt dann allein sein Stand. */
export type ParkGate = { hold: boolean; closed: boolean; live?: boolean; numbers?: "wait" | "call" | null };
export type ParkKind = "unset" | "soon" | "before" | "countdown" | "open" | "pause" | "closed" | "over" | "check";
export type ParkScene = {
  kind: ParkKind; phase: ParkPhase | null; next: ParkStep | null;
  /** Sekunden bis zur nächsten Öffnung */
  left: number;
  /** Sekunden seit Beginn der laufenden Phase */
  since: number;
  /** Fortschritt des Tages von 0 bis 1 */
  day: number;
};

export const PARK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
/** So lange zählen die großen Zahlen herunter */
export const PARK_COUNTDOWN = 10;
/** Vor der ersten Öffnung des Tages: ab einer Stunde vorher eine große Uhr, die letzten zehn Minuten bildschirmfüllend */
export const PARK_SOON = 3600;
export const PARK_BIG = 600;

export const parkSeconds = (time: string) => Number(time.slice(0, 2)) * 3600 + Number(time.slice(3, 5)) * 60;

export function parkSteps(times: ParkTimes): ParkStep[] {
  const steps: ParkStep[] = [];
  if (times.early) steps.push({ key: "early", at: parkSeconds(times.early) });
  steps.push({ key: "regular", at: parkSeconds(times.regular) });
  if (times.late) steps.push({ key: "late", at: parkSeconds(times.late) });
  if (times.late16) steps.push({ key: "late16", at: parkSeconds(times.late16) });
  return steps;
}

/** Reihenfolge der Zeiten, gleiche Regel wie in der Datenbank */
export function parkTimesValid(times: ParkTimes) {
  const all = [times.early, times.regular, times.late, times.late16, times.ends].filter((x): x is string => x != null);
  return all.every((x, i) => PARK_TIME.test(x) && (i === 0 || all[i - 1] < x));
}

/** Datum und Sekunden seit Mitternacht in der Ortszeit des Events */
export function parkClock(now: number, timeZone: string) {
  const part = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(now).map((p) => [p.type, p.value]));
  return { date: `${part.year}-${part.month}-${part.day}`, seconds: Number(part.hour) * 3600 + Number(part.minute) * 60 + Number(part.second) };
}

/**
 * @param dayOffset -1 = Event beginnt erst an einem späteren Tag, 0 = heute, 1 = vorbei
 * Sperren vom Einlass-Team gehen immer vor, auch vor der ersten Öffnung. Ein Einlassstopp gilt
 * auch nach dem geplanten Ende weiter: Der Zeitplan gibt nie Plätze frei. Ist der Einlass geschlossen, folgt die Verabschiedung.
 */
export function parkScene(times: ParkTimes | null, now: number, gate: ParkGate, dayOffset: -1 | 0 | 1 = 0): ParkScene {
  const empty = { phase: null, next: null, left: 0, since: 0, day: 0 };
  if (dayOffset > 0) return { ...empty, kind: "over", day: 1 };
  const block: ParkKind | null = gate.closed ? "closed" : gate.hold ? "pause" : null;
  if (!times || dayOffset < 0) return { ...empty, kind: block ?? (gate.numbers ? "open" : dayOffset < 0 ? "soon" : gate.live ? "open" : "unset") };
  const steps = parkSteps(times);
  const end = parkSeconds(times.ends);
  const index = steps.findLastIndex((s) => s.at <= now);
  const current = steps[index];
  const next = steps[index + 1] ?? null;
  const left = next ? next.at - now : 0;
  const scene = {
    phase: current?.key ?? null, next, left, since: current ? now - current.at : 0,
    day: Math.min(1, Math.max(0, (now - steps[0].at) / (end - steps[0].at))),
  };
  if (now >= end && block !== "pause") return { ...scene, kind: "over", next: null, left: 0 };
  if (block) return { ...scene, kind: block };
  // Ruft das Team schon vor der ersten Öffnung Nummern auf, zeigt der Monitor sie.
  if (!current && gate.numbers === "call") return { ...scene, kind: "open" };
  if (next && left <= PARK_COUNTDOWN) return { ...scene, kind: "countdown" };
  return { ...scene, kind: current ? "open" : "before" };
}

/** So lange darf die Verbindung fehlen, bevor der Monitor nur noch aufs Team verweist */
export const PARK_GRACE = 45;

/**
 * Ohne bestätigten Teamstand keine Öffnung ankündigen: im Countdown und direkt nach einer Öffnung sofort,
 * sonst nach der Schonfrist (lost). Damit ist jede Öffnung abgedeckt, die in die Unterbrechung fällt.
 */
export function parkConfirmed<T extends ParkScene>(scene: T, offline: boolean, lost: boolean): T {
  if (scene.kind === "over" || scene.kind === "soon") return scene;
  const opening = scene.kind === "countdown" || (scene.kind === "open" && scene.phase !== null && scene.since < PARK_GRACE);
  return lost || (offline && opening) ? { ...scene, kind: "check" } : scene;
}

/** Welcher Ton gehört zum Wechsel zwischen zwei Bildern? Nur beim Wechsel, nicht beim Einschalten. */
export function parkSounds(before: ParkScene | null, now: ParkScene): string[] {
  if (!before || before.kind === "unset" || (before.kind === now.kind && before.phase === now.phase)) return [];
  if (now.kind === "open") {
    if (now.phase && now.phase !== before.phase && now.since < 5) return ["fanfare", now.phase];
    return before.kind === "pause" || before.kind === "closed" ? ["fanfare"] : [];
  }
  // Die Ansage spricht von der vollen Halle, das stimmt erst nach der ersten Öffnung.
  if (now.kind === "pause") return now.phase ? ["pause"] : [];
  if (now.kind === "over" && before.kind !== "soon" && before.kind !== "closed") return ["fanfare", "ende"];
  return [];
}

/** Was sagt die Tafel zu den Wartenummern? null = Einlass ohne Nummern */
export function parkNumbers(state: EntryState | null): "wait" | "call" | null {
  return !state?.hasQueue || state.closed ? null : state.calledThrough > 0 ? "call" : "wait";
}

export function parkCountdown(seconds: number) {
  const p = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(seconds / 3600);
  const rest = `${p(Math.floor(seconds / 60) % 60)}:${p(seconds % 60)}`;
  return h ? `${h}:${rest}` : rest;
}
