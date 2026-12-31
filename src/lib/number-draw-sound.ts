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
