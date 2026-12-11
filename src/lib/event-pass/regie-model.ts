export const regieFields = [
  "early_open", "early_cutoff", "early_draw", "early_end",
  "late_open", "late_cutoff", "late_draw", "late_end",
] as const;
export type RegieField = (typeof regieFields)[number];
export type RegieForm = Record<RegieField, string> & { date: string };
export type RegieStatus = "idle" | "ok" | "times" | "locked" | "not_ready" | "unavailable";

const berlinClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function berlinFields(value: Date) {
  const part = Object.fromEntries(berlinClock.formatToParts(value).map(x => [x.type, x.value]));
  return { date: `${part.year}-${part.month}-${part.day}`, time: `${part.hour}:${part.minute}` };
}

/** Lässt nicht existierende und doppelte Uhrzeiten bei der Zeitumstellung nicht durch. */
export function berlinIso(day: string, time: string) {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const wall = Date.parse(`${day}T${time}:00Z`);
  if (!Number.isFinite(wall)) return null;
  const matches = [60, 120].map(offset => new Date(wall - offset * 60_000)).filter(date => {
    const parts = berlinFields(date);
    return parts.date === day && parts.time === time;
  });
  return matches.length === 1 ? matches[0].toISOString() : null;
}

export function parseRegieSchedule(data: RegieForm) {
  const entries = regieFields.map(field => [`p_${field}`, berlinIso(data.date, data[field])] as const);
  if (entries.some(([,value]) => value === null)) return null;
  const values = entries.map(([,value]) => Date.parse(value!));
  const [eo, ec, ed, ee, lo, lc, ld, le] = values;
  if (!(eo < ec && ec <= ed && ed < ee && lo < lc && lc <= ld && ld < le && ec <= lo && ee <= ld)) return null;
  return Object.fromEntries(entries) as Record<`p_${RegieField}`, string>;
}
