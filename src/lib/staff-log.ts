/** Protokoll für Tageskasse und Einlass (Migration 20261225200000_mitarbeiter_protokoll.sql) */
export type StaffLogEntry = {
  id: number; area: "kasse" | "einlass"; action: string; number: number | null;
  detail: { cents?: number; method?: string; persons?: number; reason?: string; from?: number | null; minutes?: number; count?: number; desk?: boolean; name?: string } | null;
  name: string | null; at: string;
};
export type StaffLogPerson = { id: string | null; name: string; first: string; last: string; actions: number; sales: number; cents: number };
export type StaffLog = { people: StaffLogPerson[]; entries: StaffLogEntry[] };
/** So viele Einträge liefert die Datenbank je Seite */
export const STAFF_LOG_PAGE = 100;
