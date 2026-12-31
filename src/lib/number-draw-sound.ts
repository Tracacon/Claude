/** Originaler Bühnen-Soundeffekt (keine Musik, keine Fremdaufnahme).
 * Zeitkonstanten gelten für Ton und Bühnenanimation; die Ziehung selbst bleibt unberührt.
 */
export const DRAW_REVEAL_SECONDS = 7.2;
export const DRAW_SOUND_SECONDS = 8.6;
/** Danis vertonte Beispielziehung: Bild und Ton gemeinsam um 4,8 s gekürzt.
 * Bei importierter Tonspur liegt der Switch daher bei 2,4 s, wie im Original.
 */
export const CUSTOM_DRAW_REVEAL_SECONDS = 2.4;
export const DRAW_SOUND_STORAGE_KEY = "tracacon-zufallsgenerator-ton-v1";
export const MAX_DRAW_SOUND_BYTES = 1_000_000;
const ROLL_END = 6.72;

/** Snare-Roll mit ansteigender Schlagfolge, Pause, tiefer Trommel und Beckenakzent.
 * Die Geräuschquelle dient nur dem Klang und hat keinen Bezug zur Los-Auswahl.
 */
export function renderDrawSound(sampleRate: number, test = false): Float32Array {
  const reveal = test ? 0.08 : DRAW_REVEAL_SECONDS;
  const samples = new Float32Array(Math.ceil(sampleRate * (test ? 1.48 : DRAW_SOUND_SECONDS)));
  // Reproduzierbares weißes Rauschen, lokal und unabhängig von crypto.getRandomValues.
  let seed = 0x7d3142a9;
  const noise = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 0x80000000 - 1;
  };
  if (!test) {
    for (let t = 0; t < ROLL_END; ) {
      const progress = t / ROLL_END;
      const amp = .065 + .30 * progress ** 1.45;
      const start = Math.round(t * sampleRate);
      const n = Math.min(samples.length - start, Math.round(.15 * sampleRate));
      let low = 0, last = 0;
      for (let i = 0; i < n; i++) {
        const s = i / sampleRate, x = noise();
        low += .24 * (x - low);
        const snare = low - last * .7 + .30 * (x - low);
        last = low;
        const attack = Math.min(s / .003, 1);
        samples[start + i] += amp * attack *
          (.85 * snare * Math.exp(-s * 31) + .25 * Math.sin(2 * Math.PI * 185 * s) * Math.exp(-s * 48));
      }
      t += 1 / (5 + 13 * progress ** 1.25);
    }
    // Wirklich still vor dem Ergebnis, auch bei überlappenden letzten Schlägen.
    const fadeStart = Math.round(ROLL_END * sampleRate);
    for (let i = fadeStart; i < Math.min(samples.length, fadeStart + .06 * sampleRate); i++)
      samples[i] *= Math.max(0, 1 - (i - fadeStart) / (.06 * sampleRate));
    samples.fill(0, Math.ceil((ROLL_END + .06) * sampleRate));
  }
  const start = Math.round(reveal * sampleRate);
  let previous = 0;
  for (let i = start; i < samples.length; i++) {
    const t = (i - start) / sampleRate;
    const x = noise(), high = (x - previous) * .5;
    previous = x;
    const attack = Math.min(1, t / .006);
    const boom = Math.sin(2 * Math.PI * (54 * t + 5.2 * (1 - Math.exp(-14 * t)))) * Math.exp(-t * 5);
    const snap = noise() * Math.exp(-t * 25);
    const cymbal = high * Math.exp(-t * 3.8) * (1 - Math.exp(-t * 70));
    const tail = Math.min(1, (samples.length - i) / (.08 * sampleRate));
    samples[i] += attack * tail * (.38 * boom + .17 * snap + .28 * cymbal);
  }
  // Weicher Peak-Begrenzer: auch bei maximaler Lautstärke kein digitaler Clip.
  for (let i = 0; i < samples.length; i++) samples[i] = Math.tanh(1.35 * samples[i]) * .84;
  return samples;
}

export class NumberDrawSound {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private enabled = false;
  private level = .65;
  private buffers = new Map<boolean, AudioBuffer>();
  private custom: AudioBuffer | null = null;
  private loadGeneration = 0;

  async loadCustom(bytes: ArrayBuffer) {
    if (!bytes.byteLength || bytes.byteLength > MAX_DRAW_SOUND_BYTES) throw Error("invalid file");
    const generation = ++this.loadGeneration;
    this.context ??= new AudioContext();
    const decoded = await this.context.decodeAudioData(bytes.slice(0));
    if (generation !== this.loadGeneration) throw Error("stale import");
    if (!Number.isFinite(decoded.duration) || decoded.duration < CUSTOM_DRAW_REVEAL_SECONDS || decoded.duration > 20) throw Error("invalid duration");
    this.stop();
    this.custom = decoded;
  }

  clearCustom() { this.loadGeneration++; this.stop(); this.custom = null; }

  async enable() {
    try {
      this.context ??= new AudioContext();
      this.gain ??= this.context.createGain();
      this.gain.disconnect();
      this.gain.connect(this.context.destination);
      this.gain.gain.value = this.level;
      await this.context.resume();
      this.enabled = this.context.state === "running";
      return this.enabled;
    } catch { return false; }
  }

  get active() { return this.enabled && this.context?.state === "running"; }

  setVolume(level: number) {
    this.level = Math.max(0, Math.min(1, level));
    if (this.gain) this.gain.gain.value = this.level;
  }

  play(test = false, useCustom = true) {
    if (!this.active || !this.context || !this.gain) return false;
    this.stop();
    try {
      let buffer = (useCustom ? this.custom : null) ?? this.buffers.get(test);
      if (!buffer) {
        const samples = renderDrawSound(this.context.sampleRate, test);
        buffer = this.context.createBuffer(1, samples.length, this.context.sampleRate);
        buffer.getChannelData(0).set(samples);
        this.buffers.set(test, buffer);
      }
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

  stop() {
    const source = this.source;
    this.source = null;
    if (source) {
      try { source.stop(); } catch { /* bereits beendet */ }
      source.disconnect();
    }
  }

  mute() { this.enabled = false; this.stop(); }

  dispose() {
    this.mute();
    this.buffers.clear();
    this.loadGeneration++;
    this.custom = null;
    if (this.context) void this.context.close().catch(() => {});
    this.context = null;
    this.gain = null;
  }
}
