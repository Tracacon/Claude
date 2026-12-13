import { UUID_PATTERN } from "./marketplace";

/** Es gibt nur einen festen internen Rückweg, keine frei eingebbare Zieladresse. */
export function bringPath(id: unknown): string | null {
  return typeof id === "string" && UUID_PATTERN.test(id) ? `/termine/${id}/mitbringen` : null;
}

export function bringSelection(chosen: readonly string[], wanted: unknown, upcoming: readonly {id:string}[]) {
  const valid = typeof wanted === "string" && UUID_PATTERN.test(wanted) && upcoming.some(e => e.id === wanted) ? wanted : null;
  const selected = [...new Set(chosen)];
  const full = valid !== null && !selected.includes(valid) && selected.length >= 10;
  if (valid && !full && !selected.includes(valid)) selected.push(valid);
  return { selected, full, target: valid ? `/termine/${wanted}#mitbringen` : undefined };
}

export function bringReturn(path: string) {
  const id = /^\/termine\/([^/]+)#mitbringen$/.exec(path)?.[1];
  return id && UUID_PATTERN.test(id) ? path : null;
}
