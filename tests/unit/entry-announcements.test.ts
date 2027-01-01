import { describe, expect, it } from "vitest";
import { advanceAnnouncements, entryAnnouncements, type AnnouncementSnapshot } from "@/lib/entry-announcements";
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
    expect(spoken(entryAnnouncements(snapshot("open"), snapshot("open", { paidCalling: [12] })))).toContain("Tageskassen-Wartenummer K 12");
    expect(entryAnnouncements(snapshot("open", { paidCalling: [12] }), snapshot("open", { paidCalling: [12] }))).toEqual([]);
    expect(spoken(entryAnnouncements(snapshot("pause"), snapshot("pause", {}, { handoff: 7 })))).toContain("QR-Code");
    expect(spoken(entryAnnouncements(snapshot("open"), snapshot("open", { hasQueue: true })))).toContain("Wartenummer");
  });
  it("stoppt bei Offline und sagt nach Wiederverbindung keine alten Nummern an", () => {
    const a = snapshot("open", { hasQueue: true, calledThrough: 3 });
    const b = snapshot("check", { hasQueue: true, calledThrough: 6, lastCallFrom: 4 }, {offline: true});
    expect(spoken(entryAnnouncements(a, b))).toContain("nicht verfügbar");
    expect(spoken(entryAnnouncements(a, b))).not.toContain("Nummer 6");
    expect(entryAnnouncements(b, snapshot("open", { hasQueue: true, calledThrough: 6, lastCallFrom: 4 }))).toEqual([]);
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

describe("Bestätigte Aufrufreihenfolge",()=>{
  function step(before:AnnouncementSnapshot|null, now:AnnouncementSnapshot){return advanceAnnouncements(before,now);}
  const open=(calledThrough:number,lastCallFrom=1,paidCalling:number[]=[])=>snapshot("open",{hasQueue:true,calledThrough,lastCallFrom,paidCalling});
  it("kurzer Netzaussetzer überspringt keine E-Nummern, echte Check-Phase meldet nur einmal",()=>{
    const a=step(null,open(3)).next;
    const b=step(a,{...open(3),offline:true});
    expect(b.next).toBe(a);expect(b.cues).toEqual([]);expect(b.replace).toBe(false);
    const c=step(b.next,open(9,7));
    expect(spoken(c.cues)).toContain("E 4 bis 9");expect(c.replace).toBe(false);
    const d=step(c.next,snapshot("check",{calledThrough:9},{offline:true}));
    expect(d.replace).toBe(true);expect(spoken(d.cues)).toContain("nicht verfügbar");
    expect(step(d.next,snapshot("check",{calledThrough:9},{offline:true})).cues).toEqual([]);
    expect(step(d.next,open(12,10)).cues).toEqual([]);
  });
  it("Aufrufe im Countdown werden nach der bestätigten Öffnung vollständig angesagt",()=>{
    const a=step(null,open(3)).next;
    let b=step(a,snapshot("countdown",{hasQueue:true,calledThrough:6,lastCallFrom:4}));
    expect(spoken(b.cues)).not.toContain("E 4");expect(b.replace).toBe(false);
    b=step(b.next,snapshot("countdown",{hasQueue:true,calledThrough:9,lastCallFrom:7}));
    expect(b.cues).toEqual([]);
    const c=step(b.next,open(9,7));
    expect(spoken(c.cues)).toContain("E 4 bis 9");
    expect(step(c.next,open(9,7)).cues).toEqual([]);
  });
  it("alte K-Gruppen nach Pause nicht erneut aufrufen, neue K-Nummern korrekt ansagen",()=>{
    const a=step(null,open(3,1,[12])).next;
    const b=step(a,snapshot("pause",{hasQueue:true,calledThrough:3,paidCalling:[],pauseReason:"full"}));
    expect(b.replace).toBe(true);
    const c=step(b.next,open(3,1,[12,13]));
    expect(spoken(c.cues)).not.toContain("K 12");expect(spoken(c.cues)).toContain("K 13");expect(c.replace).toBe(true);
    const q=step(c.next,{...open(3,1,[12,13]),handoff:7});
    expect(q.replace).toBe(false);expect(spoken(q.cues)).toContain("QR-Code");
  });
  it("bei Abwärtskorrektur werden die alten ausstehenden Aufrufe verworfen",()=>{
    const a=step(null,open(9)).next;const b=step(a,open(3));
    expect(b.replace).toBe(true);expect(b.cues).toEqual([]);
    expect(spoken(step(b.next,open(4,4)).cues)).toContain("E 4");
  });
});

it("Freigabe verdrängt jede alte Pausenansage und alle alten Zeitkorrekturen",()=>{
  const open = snapshot("open",{hasQueue:true,calledThrough:0});
  let p = advanceAnnouncements(null,open).next;
  const paused = snapshot("pause",{hasQueue:true,calledThrough:0,pauseReason:"full",stopUntil:"2027-01-03T11:10:00Z"});
  let step = advanceAnnouncements(p,paused);
  expect(step.replace).toBe(true);p=step.next;
  for (const minutes of [15,20,25,30]) {
    step=advanceAnnouncements(p,{...paused,state:{...paused.state!,stopUntil:`2027-01-03T11:${minutes}:00Z`},remainingSeconds:minutes*60});
    expect(step.replace).toBe(false);
    expect(step.cues.every(c=>typeof c!=="string"&&c.tag==="wait-time")).toBe(true);
    p=step.next;
  }
  const release=advanceAnnouncements(p,open);
  expect(release.replace).toBe(true);
  expect(spoken(release.cues)).toContain("Einlass wird fortgesetzt");
  expect(spoken(release.cues)).not.toContain("Wartezeit");
  const call=advanceAnnouncements(release.next,snapshot("open",{hasQueue:true,calledThrough:5,lastCallFrom:1}));
  expect(call.replace).toBe(false);expect(spoken(call.cues)).toContain("E 1 bis 5");
  for(const kind of ["closed","check"] as const) {
    const blocked=advanceAnnouncements(p,snapshot(kind)).next;
    expect(advanceAnnouncements(blocked,open).replace).toBe(true);
  }
});
