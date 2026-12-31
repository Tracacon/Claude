import { afterEach, describe, expect, it, vi } from "vitest";
import { CUSTOM_DRAW_REVEAL_SECONDS, REDRAW_PRELUDE_SECONDS, renderDrawActionCue, NumberDrawSound } from "@/lib/number-draw-sound";

function audioFixture() {
  const sources: { buffer: unknown; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn> }[] = [];
  const rate = 16000;
  function buffer(channels: number, length: number, sampleRate: number) {
    const data = Array.from({length: channels}, () => new Float32Array(length));
    return { duration: length / sampleRate, numberOfChannels: channels, length, sampleRate, getChannelData: (i: number) => data[i] };
  }
  const first = buffer(2, 99648, rate), next = buffer(2, 112000, rate);
  first.getChannelData(0).fill(.11); first.getChannelData(1).fill(-.17);

  let decoded = first;
  let locked = false;
  vi.stubGlobal("navigator", { locks: { request: async (_name: string, _flags: unknown, fn: (lock: object | null) => Promise<void> | void) => {
    if (locked) { await fn(null); return; }
    locked = true;
    try { await fn({}); } finally { locked = false; }
  } } });
  vi.stubGlobal("AudioContext", class {
    state = "running";
    sampleRate = rate;
    createBuffer = buffer;
    destination = {};
    resume = async () => {};
    close = async () => {};
    createGain = () => ({ connect: vi.fn(), disconnect: vi.fn(), gain: { value: 0 } });
    decodeAudioData = async () => decoded;
    createBufferSource = () => {
      const source = { buffer: null, start: vi.fn(), stop: vi.fn(), disconnect: vi.fn(), connect: vi.fn() };
      sources.push(source);
      return source;
    };
  });
  return { first, next, sources, setNext: () => { decoded = next; } };
}
afterEach(() => vi.unstubAllGlobals());
describe("Ausschließlich die gewählte Bühnen-Tonspur", () => {
  it("bleibt ohne eigene Tonspur stumm und nutzt den freigegebenen Wechsel", async () => {
    const { sources } = audioFixture();
    const sound = new NumberDrawSound();
    expect(CUSTOM_DRAW_REVEAL_SECONDS).toBe(2.4);
    expect(await sound.enable()).toBe(true);
    expect(sound.play()).toBe(false);
    expect(sources).toHaveLength(0);
    sound.mute();
  });
  it("wechselt die Tonspur ohne den laufenden Ton abzuschneiden; Entfernen schaltet stumm", async () => {
    const { sources, first, next, setNext } = audioFixture();
    const sound = new NumberDrawSound();
    await sound.loadCustom(new ArrayBuffer(16));
    await sound.enable();
    expect(sound.play()).toBe(true);
    expect(sources[0].buffer).toBe(first);
    setNext();
    await sound.loadCustom(new ArrayBuffer(16));
    expect(sources[0].stop).not.toHaveBeenCalled();
    expect(sound.play()).toBe(true);
    expect(sources[1].buffer).toBe(next);
    sound.clearCustom();
    expect(sound.play()).toBe(false);
    expect(sources).toHaveLength(2);
    sound.mute();
  });
  it("verhindert zwei gleichzeitig aktive Beamerfenster", async () => {
    audioFixture();
    const a = new NumberDrawSound(), b = new NumberDrawSound();
    await a.loadCustom(new ArrayBuffer(16)); await b.loadCustom(new ArrayBuffer(16));
    expect(await a.enable()).toBe(true);
    expect(await b.enable()).toBe(false);
    expect(b.play()).toBe(false);
    a.mute();
    await Promise.resolve();
    expect(await b.enable()).toBe(true);
    b.mute();
  });
  it("bestätigt und setzt zurück mit zwei unterschiedlichen, kurzen Signalen", async () => {
    const rate = 16000;
    const complete = renderDrawActionCue("claimed", rate), retry = renderDrawActionCue("absent", rate);
    expect(complete.length / rate).toBeCloseTo(1.8);
    expect(retry.length / rate).toBeCloseTo(1.48);
    for (const cue of [complete, retry]) {
      expect(cue.every(v => Number.isFinite(v) && Math.abs(v) < .6)).toBe(true);
      expect(Math.max(...cue)).toBeGreaterThan(.1);
      expect(Math.abs(cue[cue.length - 1])).toBeLessThan(.002);
    }
    expect(complete.subarray(Math.round(.8 * rate), Math.round(1.2 * rate)).some(v => Math.abs(v) > .001)).toBe(true);
    expect(retry.subarray(Math.round(.55 * rate), Math.round(.9 * rate)).some(v => Math.abs(v) > .001)).toBe(true);
    const { sources, first } = audioFixture();
    const sound = new NumberDrawSound();
    await sound.loadCustom(new ArrayBuffer(16)); await sound.enable();
    expect(sound.playCue("claimed")).toBe(true);
    expect(sound.playRedraw()).toBe(true);
    expect(sources).toHaveLength(2);
    expect(sources[0].stop).toHaveBeenCalledOnce();
    const combined = sources[1].buffer as typeof first, prefix = Math.round(REDRAW_PRELUDE_SECONDS * rate);
    expect(combined.length).toBe(prefix + first.length);
    for (let channel = 0; channel < 2; channel++) {
      expect(combined.getChannelData(channel).subarray(prefix)).toEqual(first.getChannelData(channel));
      expect(combined.getChannelData(channel).subarray(retry.length, prefix).every(v => v === 0)).toBe(true);
    }
    sound.mute();
  });
});
