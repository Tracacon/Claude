/** Einzig die vom Team ausgewählte lokale Tonspur; kein Ersatzsound.
 * Der Switch entspricht der freigegebenen Beispielziehung (2,4 Sekunden).
 */
export const CUSTOM_DRAW_REVEAL_SECONDS = 2.4;
export const DRAW_SOUND_STORAGE_KEY = "tracacon-zufallsgenerator-ton-v1";
export const MAX_DRAW_SOUND_BYTES = 1_000_000;

export class NumberDrawSound {
  private context: AudioContext | null = null;
  private gain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private enabled = false;
  private level = .65;
  private custom: AudioBuffer | null = null;
  private loadGeneration = 0;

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

  play() {
    if (!this.active || !this.context || !this.gain || !this.custom) return false;
    this.stop();
    try {
      const source = this.context.createBufferSource();
      source.buffer = this.custom;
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
    this.loadGeneration++;
    this.custom = null;
    if (this.context) void this.context.close().catch(() => {});
    this.context = null;
    this.gain = null;
  }
}
