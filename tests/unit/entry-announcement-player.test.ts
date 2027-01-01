import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ParkSound } from "@/lib/park-sound";

class FakeAudio {
  static items: FakeAudio[] = [];
  paused = true; ended = false; duration = 100; currentTime = 0; volume = 0; preload = "";
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public src: string) { FakeAudio.items.push(this); }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
}
class FakeUtterance {
  lang = ""; rate = 1; volume = 1; voice: unknown = null;
  onend: (() => void) | null = null; onerror: (() => void) | null = null;
  constructor(public text: string) {}
}
class FakeContext {
  currentTime = 0;
  destination = {};
  resume() { return Promise.resolve(); }
  close() { return Promise.resolve(); }
  createOscillator() {
    return { type: "", frequency: { value: 0 }, connect: () => ({ connect: () => {} }), start: () => {}, stop: () => {} };
  }
  createGain() { return { gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} } }; }
}
const spoken: FakeUtterance[] = [];
const cancel = vi.fn();
const synth = { getVoices: () => [{ lang: "de-DE", localService: true, default: true }], speak: (u: FakeUtterance) => spoken.push(u), cancel };
beforeEach(() => {
  vi.useFakeTimers();
  spoken.length = 0;
  FakeAudio.items.length = 0;
  cancel.mockClear();
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  vi.stubGlobal("window", { speechSynthesis: synth, SpeechSynthesisUtterance: FakeUtterance });
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
describe("Durchsage-Warteschlange", () => {
  it("spielt Signal, gesprochene Nachricht und vorhandene MP3 ohne Überlagerung", async () => {
    const player = new ParkSound();
    await player.start();
    player.say([{signal:"notice"}, {speech:"Einlasspause"}, "regular"]);
    expect(spoken).toHaveLength(0);
    vi.advanceTimersByTime(600);
    expect(spoken.map(u=>u.text)).toEqual(["Einlasspause"]);
    expect(spoken[0].lang).toBe("de-DE");
    expect(FakeAudio.items.some(a=>a.src.endsWith("/regular.mp3"))).toBe(false);
    spoken[0].onend?.();
    expect(FakeAudio.items.at(-1)?.src).toBe("/park/regular.mp3");
    player.dispose();
  });
  it("ersetzt veraltete Ansage, stoppt bei Stummschalten und erkennt hängen gebliebene Stimme", async () => {
    const player = new ParkSound();
    await player.start();
    player.say([{speech:"Wartenummer 1"},"regular"]);
    player.say([{speech:"Einlasspause"}]);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(spoken[0].onend).toBeNull();
    expect(spoken.at(-1)?.text).toBe("Einlasspause");
    player.add("kasse-zu");
    vi.advanceTimersByTime(20_000);
    expect(FakeAudio.items.at(-1)?.src).toBe("/park/kasse-zu.mp3");
    player.stop();
    expect(FakeAudio.items.at(-1)?.paused).toBe(true);
    player.say([{speech:"Nicht spielen"}]);
    expect(spoken).toHaveLength(2);
    player.dispose();
  });
  it("hängt Kassen- und QR-Meldungen hinter Nummern an, dedupliziert QR", async () => {
    const player = new ParkSound(); await player.start();
    player.say([{speech:"Wartenummern E 4 bis 6"}]);
    player.add("kasse-zu");
    const qr = "Euer Warteplatz ist erstellt. Bitte scannt den angezeigten QR-Code.";
    player.append([{signal:"notice"},{speech:qr}]);
    player.append([{signal:"notice"},{speech:qr}]);
    expect(cancel).not.toHaveBeenCalled();expect(spoken.map(u=>u.text)).toEqual(["Wartenummern E 4 bis 6"]);
    spoken[0].onend?.();expect(FakeAudio.items.at(-1)?.src).toBe("/park/kasse-zu.mp3");
    FakeAudio.items.at(-1)?.onended?.();vi.advanceTimersByTime(600);
    expect(spoken.map(u=>u.text)).toEqual(["Wartenummern E 4 bis 6",qr]);spoken[1].onend?.();
    expect(spoken).toHaveLength(2);player.dispose();
  });
  it("nutzt bei fehlender Stimme nur den sachlich passenden vorhandenen Fallback", async () => {
    vi.stubGlobal("window", {}); const player=new ParkSound();await player.start();
    player.say([{speech:"Halle voll",fallback:"pause"},"ende"]);
    expect(FakeAudio.items.at(-1)?.src).toBe("/park/pause.mp3");
    FakeAudio.items.at(-1)?.onended?.();expect(FakeAudio.items.at(-1)?.src).toBe("/park/ende.mp3");
    player.dispose();
  });
  it("überspringt fehlende Sprachausgabe ohne die vorhandene MP3 zu blockieren", async () => {
    vi.stubGlobal("window", {});
    const player = new ParkSound();
    await player.start();
    player.say([{speech:"Ansage"},"ende"]);
    expect(FakeAudio.items.at(-1)?.src).toBe("/park/ende.mp3");
    player.dispose();
  });
});

it("wartende Korrekturen werden zusammengefasst, laufende alte Zeit und Freigabe sofort ersetzt", async()=>{
  const player=new ParkSound(); await player.start();
  const time=(n:number)=>[{signal:"notice",tag:"wait-time"},{speech:`Wartezeit ${n} Minuten`,tag:"wait-time"}] as const;
  player.say([{speech:"Halle ist momentan voll"}]);
  player.add("kasse-zu");
  for(const n of [15,20,25]) player.append([...time(n)]);
  expect(spoken.map(u=>u.text)).toEqual(["Halle ist momentan voll"]);
  spoken[0].onend?.();expect(FakeAudio.items.at(-1)?.src).toBe("/park/kasse-zu.mp3");FakeAudio.items.at(-1)?.onended?.();
  vi.advanceTimersByTime(600);
  expect(spoken.map(u=>u.text)).toEqual(["Halle ist momentan voll","Wartezeit 25 Minuten"]);
  player.append([...time(30)]);
  expect(spoken[1].onend).toBeNull();vi.advanceTimersByTime(600);
  expect(spoken.at(-1)?.text).toBe("Wartezeit 30 Minuten");
  player.say(["fanfare",{speech:"Der Einlass wird fortgesetzt"}]);
  expect(spoken.at(-1)?.onend).toBeNull();expect(FakeAudio.items.at(-1)?.src).toBe("/park/fanfare.mp3");
  player.append([{speech:"Wartenummern E 1 bis 5"}]);
  FakeAudio.items.at(-1)?.onended?.();expect(spoken.at(-1)?.text).toContain("fortgesetzt");
  spoken.at(-1)?.onend?.();expect(spoken.at(-1)?.text).toContain("E 1 bis 5");
  expect(spoken.map(u=>u.text)).not.toContain("Wartezeit 15 Minuten");
  expect(spoken.map(u=>u.text)).not.toContain("Wartezeit 20 Minuten");
  player.dispose();
});
