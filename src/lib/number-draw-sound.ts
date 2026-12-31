/** Einzig die vom Team ausgewählte lokale Tonspur; kein Ersatzsound.
 * Der Switch entspricht der freigegebenen Beispielziehung (2,4 Sekunden).
 */
export const CUSTOM_DRAW_REVEAL_SECONDS = 2.4;
export const DRAW_SOUND_STORAGE_KEY = "tracacon-zufallsgenerator-ton-v1";
export const MAX_DRAW_SOUND_BYTES = 1_000_000;
export const REDRAW_PRELUDE_SECONDS = 1.6;
export type DrawActionCue = "claimed" | "absent";

/** Kurze eigenständige Signaltöne, kein weiterer Trommelwirbel.
 * Weiche Hüllkurve und dezenter Oberton halten den Klang auf der PA angenehm.
 */
export function renderDrawActionCue(kind: DrawActionCue, rate: number): Float32Array {
  const duration = kind === "claimed" ? 1.8 : 1.48;
  const samples = new Float32Array(Math.ceil(rate * duration));
  const notes = kind === "claimed"
    ? [{ at: 0, hz: 659.25, length: .39 }, { at: .13, hz: 987.77, length: .50 }]
    : [{ at: 0, hz: 437, length: .19 }, { at: .15, hz: 263, length: .25 }];
  for (const { at, hz, length } of notes) {
    for (let j = 0; j < Math.round(length * rate); j++) {
      const t = j / rate, i = Math.round(at * rate) + j;
      if (i >= samples.length) break;
      const envelope = Math.min(t / .009, 1) * Math.exp(-t * 8) * Math.min((length - t) / .04, 1);
      const phase = 2 * Math.PI * hz * t;
      samples[i] += .22 * envelope * (Math.sin(phase) + .28 * Math.sin(2 * phase));
    }
  }
  // Gedämpfter Hallraum: mehrere versetzte, rückgekoppelte Reflexionen
  // mit ca. 1,6 s RT60, plus frühe Reflexionen. Keine zweite Audioquelle.
  const dry = samples.slice();
  const wet = new Float32Array(samples.length);
  for (const delay of [.031, .043, .057, .071, .089, .113]) {
    const n = Math.round(delay * rate), feedback = 10 ** (-3 * delay / 1.6);
    const line = new Float32Array(n);
    let low = 0;
    for (let i = 0; i < samples.length; i++) {
      const j = i % n, reflected = line[j];
      low += .32 * (reflected - low);
      line[j] = dry[i] + feedback * low;
      wet[i] += reflected / 6;
    }
  }
  for (let i = 0; i < samples.length; i++) {
    const tail = Math.min(1, (samples.length - 1 - i) / (.13 * rate));
    samples[i] = (dry[i] * .86 + wet[i] * .72) * tail;
  }
  return samples;
}

export class NumberDrawSound {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private enabled = false;
  private level = .65;
  private custom: AudioBuffer | null = null;
  private loadGeneration = 0;
  private activationGeneration = 0;
  private releaseLock: (() => void) | null = null;

  /** Genau ein Beamerfenster pro Browserprofil darf den Ton ausgeben. */
  private async acquireLock(generation: number) {
    if (!navigator.locks) return false;
    return new Promise<boolean>(resolve => {
      void navigator.locks.request("tracacon-number-draw-sound", { ifAvailable: true }, lock => {
        if (!lock || generation !== this.activationGeneration) { resolve(false); return; }
        return new Promise<void>(release => {
          this.releaseLock = release;
          resolve(true);
        });
      }).catch(() => resolve(false));
    });
  }

  async loadCustom(bytes: ArrayBuffer) {
    if (!bytes.byteLength || bytes.byteLength > MAX_DRAW_SOUND_BYTES) throw Error("invalid file");
    const generation = ++this.loadGeneration;
    this.context ??= new AudioContext();
    const decoded = await this.context.decodeAudioData(bytes.slice(0));
    if (generation !== this.loadGeneration) throw Error("stale import");
    if (!Number.isFinite(decoded.duration) || decoded.duration < CUSTOM_DRAW_REVEAL_SECONDS || decoded.duration > 20) throw Error("invalid duration");
    // Austausch gilt ab der nächsten Ziehung; laufender Ton endet normal.
    this.custom = decoded;
  }

  clearCustom() { this.loadGeneration++; this.stop(); this.custom = null; }

  async enable() {
    try {
      if (this.active) return true;
      const generation = ++this.activationGeneration;
      this.context ??= new AudioContext();
      this.gain ??= this.context.createGain();
      this.gain.disconnect();
      this.gain.connect(this.context.destination);
      this.gain.gain.value = this.level;
      await this.context.resume();
      if (generation !== this.activationGeneration || this.context.state !== "running") return false;
      const acquired = await this.acquireLock(generation);
      if (generation !== this.activationGeneration) return false;
      this.enabled = acquired;
      return this.enabled;
    } catch { return false; }
  }

  get active() { return this.enabled && this.context?.state === "running"; }

  setVolume(level: number) {
    this.level = Math.max(0, Math.min(1, level));
    if (this.gain) this.gain.gain.value = this.level;
  }

  private startBuffer(buffer: AudioBuffer) {
    if (!this.active || !this.context || !this.gain) return false;
    this.stop();
    try {
      const source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(this.gain);
      this.source = source;
      source.onended = () => {
        source.disconnect();
        if (this.source === source) this.source = null;
      };
      source.start();
      return true;
    } catch { this.stop(); return false; }
  }

  play() {
    return this.custom ? this.startBuffer(this.custom) : false;
  }

  playCue(kind: DrawActionCue) {
    if (!this.active || !this.context || !this.custom) return false;
    const rate = this.context.sampleRate;
    const samples = renderDrawActionCue(kind, rate);
    const buffer = this.context.createBuffer(1, samples.length, rate);
    buffer.getChannelData(0).set(samples);
    return this.startBuffer(buffer);
  }

  /** Rücksetzsignal, kurze Pause, dann die Original-MP3 unverändert.
   * Eine einzige Audioquelle, keine gleichzeitig laufenden Tonspuren.
   */
  playRedraw() {
    if (!this.active || !this.context || !this.custom) return false;
    const original = this.custom, rate = original.sampleRate;
    const prefix = Math.round(REDRAW_PRELUDE_SECONDS * rate);
    const cue = renderDrawActionCue("absent", rate);
    const buffer = this.context.createBuffer(original.numberOfChannels, prefix + original.length, rate);
    for (let channel = 0; channel < original.numberOfChannels; channel++) {
      const out = buffer.getChannelData(channel);
      out.set(cue);
      out.set(original.getChannelData(channel), prefix);
    }
    return this.startBuffer(buffer);
  }

  stop() {
    const source = this.source;
    this.source = null;
    if (source) {
      try { source.stop(); } catch { /* bereits beendet */ }
      source.disconnect();
    }
  }

  mute() {
    this.activationGeneration++;
    this.enabled = false;
    this.stop();
    this.releaseLock?.();
    this.releaseLock = null;
  }

  dispose() {
    this.mute();
    this.loadGeneration++;
    this.custom = null;
    if (this.context) void this.context.close().catch(() => {});
    this.context = null;
    this.gain = null;
  }
}
