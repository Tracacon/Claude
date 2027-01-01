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
