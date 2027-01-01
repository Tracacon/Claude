import { describe, expect, it } from "vitest";
import { entryAnnouncements, type AnnouncementSnapshot } from "@/lib/entry-announcements";
import { parkScene } from "@/lib/park-monitor";
import type { EntryState } from "@/lib/entry-state";

const times = { early: "10:00", regular: "11:00", late: "14:00", ends: "18:00" };
const initial: EntryState = { serverNow: "", stopUntil: null, initialSeconds: 0, adjustmentMinutes: 0, revision: 1, hasQueue: false, calledThrough: 0, lastCallFrom: 0 };
function snapshot(kind: "open" | "pause" | "closed" | "before" | "over" | "check" | "countdown", state: Partial<EntryState> = {}, changes: Partial<AnnouncementSnapshot> = {}): AnnouncementSnapshot {
  const sec = kind === "before" ? 9 * 3600 : kind === "over" ? 18 * 3600 : kind === "countdown" ? 11 * 3600 - 5 : 12 * 3600;
  const scene = parkScene(times, sec, { hold: kind === "pause", closed: kind === "closed" });
  return { scene: { ...scene, kind }, state: { ...initial, ...state }, offline: false, manual: false, handoff: null, ...changes };
}
const spoken = (cues: ReturnType<typeof entryAnnouncements>) => cues.flatMap(cue => typeof cue === "object" && "speech" in cue ? [cue.speech] : []).join(" ");
describe("Einlass-Durchsagen", () => {
  for (const reason of ["spread", "wardrobe", "full", "short", null] as const) {
    it(`sagt Pause ${reason} genau einmal und ohne falschen Grund an`, () => {
      const now = snapshot("pause", { pauseReason: reason });
      const cues = entryAnnouncements(snapshot("open"), now);
      expect(cues[0]).toEqual({ signal: "notice" });
      expect(spoken(cues)).toMatch(/Tickets bleiben gültig/);
      expect(spoken(cues).includes("Halle ist momentan voll")).toBe(reason === "full");
      expect(entryAnnouncements(now, { ...now })).toEqual([]);
      expect(entryAnnouncements(null, now)).toEqual([]);
    });
  }
  it("spricht auch vor der ersten Öffnung einen echten Pausengrund", () => {
    const now = snapshot("pause", { pauseReason: "short" }, { scene: parkScene(times, 9 * 3600, { hold: true, closed: false }) });
    expect(spoken(entryAnnouncements(snapshot("before"), now))).toContain("pausiert kurz");
    expect(spoken(entryAnnouncements(now, snapshot("before")))).toContain("wartet auf eure Einlasszeit");
  });
  it("erfasst Grundänderung, Wechsel zu manuell und Zeitkorrektur, nicht jeden Tick", () => {
    const a = snapshot("pause", { pauseReason: "spread", stopUntil: "2027-01-03T11:10:00Z" });
    const b = snapshot("pause", { pauseReason: "wardrobe", stopUntil: a.state!.stopUntil });
    expect(spoken(entryAnnouncements(a, b))).toContain("Garderobe");
    const c = { ...b, manual: true };
    expect(spoken(entryAnnouncements(b, c))).toContain("Freigabe");
    const d = snapshot("pause", { pauseReason: "wardrobe", stopUntil: "2027-01-03T11:20:00Z" });
    expect(spoken(entryAnnouncements(c, d))).toContain("Wartezeit");
    const e = snapshot("pause", { pauseReason: "wardrobe", stopUntil: "2027-01-03T11:25:00Z" }, { remainingSeconds: 950 });
    expect(spoken(entryAnnouncements(d, e))).toContain("aktualisiert");
    expect(spoken(entryAnnouncements(d, e))).toContain("16 Minuten");
    expect(entryAnnouncements(e, { ...e, state: { ...e.state!, serverNow: "2027-01-03T11:01:00Z" } })).toEqual([]);
  });
  it("nennt neue Aufrufe, keine Nummern beim Laden oder bei Wiederholung/Abwärtskorrektur", () => {
    const a = snapshot("open", { hasQueue: true, calledThrough: 3, lastCallFrom: 1 });
    const b = snapshot("open", { hasQueue: true, calledThrough: 6, lastCallFrom: 4 });
    expect(spoken(entryAnnouncements(a, b))).toContain("4 bis 6");
    expect(entryAnnouncements(null, b)).toEqual([]);
    expect(entryAnnouncements({...a, state: null}, b)).toEqual([]);
    expect(entryAnnouncements(b, b)).toEqual([]);
    expect(entryAnnouncements(b, a)).toEqual([]);
    expect(spoken(entryAnnouncements(b, snapshot("open", { calledThrough: 7, lastCallFrom: 7, hasQueue: true })))).toContain("Wartenummer E 7");
  });
  it("trennt Tageskassennummern, neuen persönlichen QR und Wartelistenmodus", () => {
    expect(spoken(entryAnnouncements(snapshot("open"), snapshot("open", { paidCalling: [12] })))).toContain("Tageskassen-Wartenummer E 12");
    expect(entryAnnouncements(snapshot("open", { paidCalling: [12] }), snapshot("open", { paidCalling: [12] }))).toEqual([]);
    expect(spoken(entryAnnouncements(snapshot("pause"), snapshot("pause", {}, { handoff: 7 })))).toContain("QR-Code");
    expect(spoken(entryAnnouncements(snapshot("open"), snapshot("open", { hasQueue: true })))).toContain("Wartenummer");
  });
  it("stoppt bei Offline und sagt nach Wiederverbindung keine alten Nummern an", () => {
    const a = snapshot("open", { hasQueue: true, calledThrough: 3 });
    const b = snapshot("open", { hasQueue: true, calledThrough: 6, lastCallFrom: 4 }, {offline: true});
    expect(spoken(entryAnnouncements(a, b))).toContain("nicht verfügbar");
    expect(spoken(entryAnnouncements(a, b))).not.toContain("Nummer 6");
    expect(entryAnnouncements(b, {...b, offline: false})).toEqual([]);
    expect(entryAnnouncements(b, b)).toEqual([]);
  });
  it("erhält Phasenfanfare und Ende, unterscheidet Schließung und Wiederöffnung", () => {
    const before = snapshot("open", {}, {scene: parkScene(times, 11 * 3600 - 20, { hold: false, closed: false })});
    const after = snapshot("open", {}, {scene: parkScene(times, 11 * 3600, { hold: false, closed: false })});
    expect(entryAnnouncements(before, after)).toEqual(["fanfare", "regular"]);
    expect(spoken(entryAnnouncements(snapshot("open"), snapshot("closed")))).toContain("geschlossen");
    expect(spoken(entryAnnouncements(snapshot("closed"), snapshot("open")))).toContain("fortgesetzt");
    expect(entryAnnouncements(snapshot("closed"), snapshot("over"))).toEqual(["fanfare", "ende"]);
  });
});
