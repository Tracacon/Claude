import { eventDay } from "./event-format";
import type { EventSummary } from "./events";
import { parkClock } from "./park-monitor";

/** Messetage in der Ortszeit des Events, gleich für Monitor und Vorschau */
export function monitorDays(event: EventSummary, locale: string) {
  const timeZone = event.timezone || "Europe/Berlin";
  return { timeZone, firstDay: parkClock(Date.parse(event.starts_at), timeZone).date, lastDay: parkClock(Date.parse(event.ends_at), timeZone).date, dayLabel: eventDay(event, locale) };
}

/** Der echte Einlass lässt sich ab 4 Stunden vor Beginn bis 4 Stunden nach Ende steuern (so prüft es auch die Datenbank). */
export function entryControllable(event: EventSummary, now: number) {
  return now >= Date.parse(event.starts_at) - 4 * 3600_000 && now <= Date.parse(event.ends_at) + 4 * 3600_000;
}
