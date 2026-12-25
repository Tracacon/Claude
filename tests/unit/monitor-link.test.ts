import { describe, expect, it } from "vitest";
import { activeShift, isMonitorUrl, MONITOR_DEFAULTS, parseMonitorSettings, pickScreen } from "@/lib/monitor-link";
import { entryControllable } from "@/lib/monitor-days";
import type { EventSummary } from "@/lib/events";

const id = "11111111-2222-4333-8444-555555555555";
describe("Verbindung zum Monitor", () => {
  it("wechselt nur auf Einlassseiten der App", () => {
    expect(isMonitorUrl(`/de/einlass/${id}?bildschirm=1&probe=1`)).toBe(true);
    for (const url of [`https://example.com/de/einlass/${id}?a=1`, `//example.com/de/einlass/${id}?a`, "/de/profil", "javascript:alert(1)", null]) expect(isMonitorUrl(url)).toBe(false);
  });
  it("übersteht kaputte Einstellungen", () => {
    expect(parseMonitorSettings("{")).toEqual(MONITOR_DEFAULTS);
    expect(parseMonitorSettings(null)).toEqual(MONITOR_DEFAULTS);
    expect(parseMonitorSettings('{"volume":900,"sound":"ja","shift":{"event":"x"}}')).toEqual(MONITOR_DEFAULTS);
  });
  it("verstellt die Probenuhr nur für dieses Event und nur ein paar Stunden", () => {
    const settings = { ...MONITOR_DEFAULTS, shift: { event: id, seconds: 90, at: 1000 } };
    expect(activeShift(settings, id, 2000)).toBe(90);
    expect(activeShift(settings, "anderes", 2000)).toBeNull();
    expect(activeShift(settings, id, 1000 + 5 * 3600_000)).toBeNull();
  });
  it("verteilt zwei Monitore auf zwei Bildschirme", () => {
    expect([pickScreen(["a", "b"], "einlass"), pickScreen(["a", "b"], "kasse")]).toEqual(["a", "b"]);
    expect(pickScreen(["a"], "kasse")).toBe("a");
    expect(pickScreen(["a", "b"], "einlass", 1)).toBe("b");
    expect(pickScreen([], "einlass")).toBeNull();
  });
  it("kennt den Zeitraum des echten Einlasses", () => {
    const event = { starts_at: "2027-01-03T09:00:00Z", ends_at: "2027-01-03T17:00:00Z" } as EventSummary;
    const at = (t: string) => entryControllable(event, Date.parse(t));
    expect([at("2026-12-25T12:00:00Z"), at("2027-01-03T05:00:00Z"), at("2027-01-03T21:00:01Z")]).toEqual([false, true, false]);
  });
});
