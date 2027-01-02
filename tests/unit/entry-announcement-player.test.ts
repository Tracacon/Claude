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
  sampleRate = 100;
  destination = {};
  decodeAudioData() {return Promise.resolve(this.createBuffer(1,100,100));}
  createBuffer(_channels:number,length:number,sampleRate:number) {const data=new Float32Array(length);return {length,sampleRate,duration:length/sampleRate,getChannelData:()=>data};}
  createBufferSource() { const source = {buffer:null as unknown,onended:null as (()=>void)|null,connect:()=>{},disconnect:()=>{},start:()=>{},stop:()=>{}}; sources.push(source);return source; }
  resume() { return Promise.resolve(); }
  close() { return Promise.resolve(); }
  createOscillator() {
    return { type: "", frequency: { value: 0 }, connect: () => ({ connect: () => {} }), start: () => toneStarts(), stop: () => {} };
  }
  createGain() { return { gain: { value:0,setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },connect:()=>{},disconnect:()=>{} }; }
}
const sources: Array<{onended:(()=>void)|null;buffer:unknown}> = [];
const loadVoice=vi.fn(async(url: string, opts?: RequestInit)=>({ok:!!url && !opts?.signal?.aborted,arrayBuffer:async()=>new ArrayBuffer(10)}));
const speak = vi.fn();
const cancel = vi.fn();
const getVoices = vi.fn(() => [{ lang: "de-DE", localService: true, default: true }]);
const toneStarts = vi.fn();
const synth = { getVoices, speak, cancel };
const FULL = "Die Halle ist momentan voll. Sobald wieder Platz frei ist, geht der Einlass weiter. Eure Tickets bleiben gültig. Achtet bitte auf die Anzeige.";
const qr = "Euer Warteplatz ist erstellt. Bitte scannt den angezeigten QR-Code.";
const current = () => FakeAudio.items.at(-1)!;
const recorded = () => FakeAudio.items.filter(a=>!a.src.endsWith("/musik.mp3")).map(a=>a.src);
beforeEach(() => {
  vi.useFakeTimers();
  FakeAudio.items.length = 0; sources.length=0;loadVoice.mockClear();
  vi.stubGlobal("fetch",loadVoice);
  speak.mockClear();cancel.mockClear();getVoices.mockClear();toneStarts.mockClear();
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  // Even a browser with available German TTS must never be used.
  vi.stubGlobal("window", { speechSynthesis: synth, SpeechSynthesisUtterance: FakeUtterance });
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
});
afterEach(() => {
  expect(speak).not.toHaveBeenCalled();expect(cancel).not.toHaveBeenCalled();expect(getVoices).not.toHaveBeenCalled();
  vi.useRealTimers(); vi.unstubAllGlobals();
});
describe("Durchsage-Warteschlange", () => {
  it("spielt Signal, passende Originalaufnahme und nächste MP3 nacheinander", async () => {
    const player = new ParkSound(); await player.start();
    player.say([{signal:"notice"}, {speech:FULL,fallback:"pause"}, "regular"]);
    expect(toneStarts).toHaveBeenCalledTimes(2);
    expect(recorded()).toEqual([]);
    vi.advanceTimersByTime(600);
    expect(recorded()).toEqual(["/park/pause.mp3"]);
    current().onended?.();
    expect(recorded()).toEqual(["/park/pause.mp3","/park/regular.mp3"]);
    player.dispose();
  });
  it("ersetzt veraltete Aufnahme, stoppt bei Stummschalten und erkennt hängen gebliebene Aufnahme", async () => {
    const player = new ParkSound(); await player.start();
    player.say(["regular", "early"]);
    const old = current();player.say([{speech:FULL,fallback:"pause"}]);
    expect(old.onended).toBeNull();expect(old.paused).toBe(true);
    expect(current().src).toBe("/park/pause.mp3");
    player.add("kasse-zu");
    vi.advanceTimersByTime(20_000);
    expect(current().src).toBe("/park/kasse-zu.mp3");
    player.stop();
    expect(current().paused).toBe(true);
    player.say([{speech:"Nicht spielen"}]);
    expect(recorded()).toEqual(["/park/regular.mp3","/park/pause.mp3","/park/kasse-zu.mp3"]);
    player.dispose();
  });
  it("hängt Kassen- und deduplizierte QR-Signale hinter Nummernsignal an", async () => {
    const player = new ParkSound(); await player.start();
    player.say([{signal:"confirm"},{speech:"Wartenummern E 4 bis 6, bitte zum Haupteingang."}]);
    player.add("kasse-zu");
    player.append([{signal:"notice"},{speech:qr}]);
    player.append([{signal:"notice"},{speech:qr}]);
    expect(recorded()).toEqual([]);
    expect(toneStarts).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(600);
    expect(sources.length).toBe(1);
    expect(loadVoice.mock.calls.map(args=>args[0])).toEqual(["/park/voice/call-e-many.mp3","/park/voice/digit-4.mp3","/park/voice/until.mp3","/park/voice/digit-6.mp3","/park/voice/to-entrance.mp3"]);
    sources[0].onended?.();expect(current().src).toBe("/park/kasse-zu.mp3");
    current().onended?.();expect(toneStarts).toHaveBeenCalledTimes(4);
    vi.advanceTimersByTime(600);
    expect(toneStarts).toHaveBeenCalledTimes(4);expect(recorded()).toEqual(["/park/kasse-zu.mp3","/park/voice/handoff.mp3"]);player.dispose();
  });
  it("nutzt bei fehlender Aufnahme nur den exakt passenden statischen Originalclip", async () => {
    const player=new ParkSound();await player.start();
    player.say([{speech:FULL,fallback:"pause"}, {speech:"Wartezeit 10 Minuten",fallback:"pause"},"late16","ende"]);
    expect(current().src).toBe("/park/pause.mp3");
    current().onended?.();expect(recorded()).toEqual(["/park/pause.mp3","/park/voice/late16.mp3"]);
    current().onended?.();expect(recorded()).toEqual(["/park/pause.mp3","/park/voice/late16.mp3","/park/ende.mp3"]);
    player.dispose();
  });
  it("bleibt auch im vollständigen Browser ohne Ersatz-TTS; nächste MP3 bleibt verfügbar", async () => {
    const player = new ParkSound(); await player.start();
    player.say([{speech:"Ansage"},{speech:"Wartenummern E 4 bis 6"},{speech:"Testdurchsage"},"ende"]);
    expect(recorded()).toEqual(["/park/ende.mp3"]);
    player.dispose();
  });
});

it("wartende Korrektursignale werden zusammengefasst, laufende alte Zeit und Freigabe sofort ersetzt", async()=>{
  const player=new ParkSound(); await player.start();
  const time=(n:number)=>[{signal:"notice",tag:"wait-time"},{speech:`Wartezeit ${n} Minuten`,tag:"wait-time"}] as const;
  player.say([{speech:FULL,fallback:"pause"}]);
  player.add("kasse-zu");
  for(const n of [15,20,25]) player.append([...time(n)]);
  expect(recorded()).toEqual(["/park/pause.mp3"]);expect(toneStarts).not.toHaveBeenCalled();
  current().onended?.();expect(current().src).toBe("/park/kasse-zu.mp3");current().onended?.();
  expect(toneStarts).toHaveBeenCalledTimes(2);
  player.append([...time(30)]);
  expect(toneStarts).toHaveBeenCalledTimes(4);
  player.say(["fanfare",{speech:"Der Einlass wird fortgesetzt"}]);
  expect(current().src).toBe("/park/fanfare.mp3");
  player.append([{signal:"confirm"},{speech:"Wartenummern E 1 bis 5, bitte zum Haupteingang."}]);
  current().onended?.(); expect(toneStarts).toHaveBeenCalledTimes(6);
  await vi.advanceTimersByTimeAsync(1_200);
  expect(toneStarts).toHaveBeenCalledTimes(6);
  expect(recorded()).toEqual(["/park/pause.mp3","/park/kasse-zu.mp3","/park/fanfare.mp3"]);
  expect(sources.length).toBe(1);
  player.dispose();
});

it("aborts a decoded sequence immediately and ignores late completions", async () => {
  const player=new ParkSound(); await player.start();
  player.say([{speech:"Wartenummer E 32, bitte zum Haupteingang."}]);
  await vi.advanceTimersByTimeAsync(0);
  expect(sources.length).toBe(1);
  const stale=sources[0].onended;
  player.say(["regular"]);
  expect(sources[0].onended).toBeNull();
  stale?.();
  expect(current().src).toBe("/park/regular.mp3");
  player.dispose();
});
it("missing clip prevents any partial number and continues to next safe cue", async () => {
  const player=new ParkSound(); await player.start();
  loadVoice.mockResolvedValueOnce({ok:false,arrayBuffer:async()=>new ArrayBuffer(0)});
  player.say([{speech:"Wartenummer E 32, bitte zum Haupteingang."},"regular"]);
  await vi.advanceTimersByTimeAsync(0);
  expect(sources.length).toBe(0);
  expect(current().src).toBe("/park/regular.mp3");
  player.dispose();
});
