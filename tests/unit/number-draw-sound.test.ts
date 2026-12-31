import { afterEach, describe, expect, it, vi } from "vitest";
import { CUSTOM_DRAW_REVEAL_SECONDS, NumberDrawSound } from "@/lib/number-draw-sound";

function audioFixture() {
  const sources: { buffer: unknown; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn> }[] = [];
  const first = { duration: 6.228 }, next = { duration: 7 };
  let decoded = first;
  let locked = false;
  vi.stubGlobal("navigator", { locks: { request: async (_name: string, _flags: unknown, fn: (lock: object | null) => Promise<void> | void) => {
    if (locked) { await fn(null); return; }
    locked = true;
    try { await fn({}); } finally { locked = false; }
  } } });
  vi.stubGlobal("AudioContext", class {
    state = "running";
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
});
