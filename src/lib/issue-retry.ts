import { newDeskCode } from "@/lib/desk-wait";

export type IssueAttempt = { request: string; handoff: string; persons: number };

/**
 * Nach einem Verbindungsabbruch wird dieselbe Ausgabe wiederholt, damit kein Platz doppelt entsteht.
 * Das gilt nur für dieselbe Personenzahl: Eine andere Zahl ist eine neue Gruppe und bekommt einen eigenen Platz und QR-Code.
 */
export function issueAttempt(previous: unknown, persons: number): IssueAttempt {
  const p = previous as Partial<IssueAttempt> | null | undefined;
  if (p && typeof p.request === "string" && typeof p.handoff === "string" && p.persons === persons) return p as IssueAttempt;
  return { request: crypto.randomUUID(), handoff: newDeskCode(), persons };
}

/** Gespeicherte offene Ausgabe lesen; Unbrauchbares zählt als keine. Ältere Fassungen der Tageskasse nannten handoff noch code. */
export function storedAttempt(raw: string | null): IssueAttempt | null {
  try {
    const p = JSON.parse(raw ?? "null") as (Partial<IssueAttempt> & { code?: unknown }) | null;
    const handoff = p?.handoff ?? p?.code;
    if (!p || typeof p.request !== "string" || typeof handoff !== "string" || typeof p.persons !== "number" || !Number.isInteger(p.persons)) return null;
    return { request: p.request, handoff, persons: p.persons };
  } catch {
    return null;
  }
}
