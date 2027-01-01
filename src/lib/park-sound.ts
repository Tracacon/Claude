/**
 * Ton für den Freizeitpark-Monitor: Musik in Endlosschleife mit weichem Übergang, Ansagen, Zähltöne.
 * Eine eigene Musikdatei bleibt nur auf diesem Gerät (IndexedDB) und wird nicht hochgeladen.
 */
import type { ParkCue } from "./entry-announcements";

const FADE = 1.2;
const DB = "tracacon-park";

function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore("musik");
      open.onerror = () => resolve(null);
      open.onsuccess = () => {
        const db = open.result;
        const request = run(db.transaction("musik", mode).objectStore("musik"));
        request.onsuccess = () => { resolve(request.result); db.close(); };
        request.onerror = () => { resolve(null); db.close(); };
      };
    } catch { resolve(null); }
  });
}
export const loadOwnMusic = () => store<File | undefined>("readonly", (s) => s.get("lied")).then((f) => f ?? null);
export const saveOwnMusic = (file: File | null) =>
  file ? store("readwrite", (s) => s.put(file, "lied")).then((key) => key !== null) : store("readwrite", (s) => s.delete("lied")).then(() => true);

export class ParkSound {
  volume = 0.45;
  /** leiser während der letzten Sekunden */
  quiet = false;
  private on = false;
  private context: AudioContext | null = null;
  private players: { audio: HTMLAudioElement; gain: number }[] = [];
  private active = 0;
  private duck = 1;
  private voice: HTMLAudioElement | null = null;
  private speech: SpeechSynthesisUtterance | null = null;
  private speechTimer: ReturnType<typeof setTimeout> | null = null;
  private cueTimer: ReturnType<typeof setTimeout> | null = null;
  private line: ParkCue[] = [];
  private activeTag: "wait-time" | undefined;
  private frame = 0;
  private url: string | null = null;

  /** false, wenn der Browser den Ton erst nach einem Klick auf dieses Fenster erlaubt */
  async start(): Promise<boolean> {
    if (this.on) return true;
    this.on = true;
    this.context ??= new AudioContext();
    void this.context.resume().catch(() => {});
    if (!this.players.length) this.build();
    const first = this.players[this.active].audio.play().then(() => true, (e: unknown) => (e as Error)?.name !== "NotAllowedError");
    let last = performance.now();
    const mix = (now: number) => {
      this.mix(Math.min(0.2, (now - last) / 1000));
      last = now;
      if (this.on) this.frame = requestAnimationFrame(mix);
    };
    this.frame = requestAnimationFrame(mix);
    if (await first) return true;
    this.stop();
    return false;
  }

  stop() {
    this.on = false;
    cancelAnimationFrame(this.frame);
    this.players.forEach((p) => p.audio.pause());
    this.say([]);
  }

  dispose() {
    this.stop();
    this.players = [];
    if (this.url) URL.revokeObjectURL(this.url);
    void this.context?.close().catch(() => {});
    this.context = null;
  }

  music(file: File | null) {
    this.players.forEach((p) => p.audio.pause());
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = file ? URL.createObjectURL(file) : null;
    this.build();
    if (this.on) this.play(this.players[0].audio);
  }

  /** Durchsagen hintereinander, ohne eine laufende Nummer abzuschneiden. */
  add(file: ParkCue) { this.append([file]); }

  append(files: ParkCue[]) {
    if (!this.on || !files.length) return;
    const timeCue = (c: ParkCue) => typeof c !== "string" && c.tag === "wait-time";
    if (files.some(timeCue)) {
      // Während einer Pause bleibt nur die neueste Korrektur gültig.
      // Wichtige andere Ansagen (z.B. Kasse) bleiben in ihrer Reihenfolge bestehen.
      const pending = this.line.filter(c => !timeCue(c));
      if (this.activeTag === "wait-time") {
        this.say([...files, ...pending]);
        return;
      }
      this.line = pending;
    }
    const qr = "Euer Warteplatz ist erstellt. Bitte scannt den angezeigten QR-Code.";
    const duplicate = this.speech?.text === qr || this.line.some(c => typeof c !== "string" && "speech" in c && c.speech === qr);
    if (duplicate) {
      // Der Hinweis bezieht sich auf den aktuell sichtbaren QR, nicht eine bestimmte Nummer.
      const isQr = (c: ParkCue | undefined) => typeof c === "object" && "speech" in c && c.speech === qr;
      files = files.filter((c,i) => !isQr(c) && !(typeof c === "object" && "signal" in c && isQr(files[i+1])));
    }
    if (this.voice || this.speech || this.cueTimer !== null) this.line.push(...files);
    else this.say(files);
  }

  /** Eine neue bestätigte Ansage ersetzt ältere, auch wenn gerade eine Zahl gesprochen wird. */
  say(files: ParkCue[]) {
    this.line = [];
    this.activeTag = undefined;
    if (this.cueTimer !== null) {
      clearTimeout(this.cueTimer);
      this.cueTimer = null;
    }
    if (this.voice) {
      this.voice.onended = this.voice.onerror = null;
      this.voice.pause();
      this.voice = null;
    }
    if (this.speechTimer !== null) {
      clearTimeout(this.speechTimer);
      this.speechTimer = null;
    }
    if (this.speech) {
      this.speech.onend = this.speech.onerror = null;
      this.speech = null;
      window.speechSynthesis?.cancel();
    }
    if (!this.on || !files.length) return;
    const [first, ...rest] = files;
    this.line = rest;
    this.activeTag = typeof first === "string" ? undefined : first.tag;
    if (typeof first !== "string") {
      if ("signal" in first) {
        this.signal(first.signal);
        this.cueTimer = setTimeout(() => {
          this.cueTimer = null;
          this.say(this.line);
        }, 600);
        return;
      }
      if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
        this.say(first.fallback ? [first.fallback, ...this.line] : this.line);
        return;
      }
      const utterance = new SpeechSynthesisUtterance(first.speech);
      utterance.lang = "de-DE";
      utterance.rate = 0.96;
      utterance.volume = Math.min(1, this.volume * 1.6);
      const voices = window.speechSynthesis.getVoices().filter(v => /^de(?:[-_]|$)/i.test(v.lang));
      utterance.voice = voices.find(v => v.localService && v.default) ?? voices.find(v => v.localService) ?? voices[0] ?? null;
      this.speech = utterance;
      const done = () => {
        if (this.speech !== utterance) return;
        this.speech = null;
        if (this.speechTimer !== null) clearTimeout(this.speechTimer);
        this.speechTimer = null;
        this.say(this.line);
      };
      const fallback = () => {
        if (this.speech !== utterance) return;
        this.speech = null;
        if (this.speechTimer !== null) clearTimeout(this.speechTimer);
        this.speechTimer = null;
        this.say(first.fallback ? [first.fallback, ...this.line] : this.line);
      };
      utterance.onend = done;
      utterance.onerror = fallback;
      this.speechTimer = setTimeout(() => {
        if (this.speech !== utterance) return;
        utterance.onend = utterance.onerror = null;
        window.speechSynthesis.cancel();
        done();
      }, 20_000);
      try { window.speechSynthesis.speak(utterance); } catch { fallback(); }
      return;
    }
    const voice = new Audio(`/park/${first}.mp3`);
    voice.volume = Math.min(1, this.volume * 1.6);
    this.voice = voice;
    const done = () => {
      if (this.voice !== voice) return;
      this.voice = null;
      this.say(this.line);
    };
    voice.onended = voice.onerror = done;
    voice.play().catch(done);
  }

  /** Sanfte, klar unterscheidbare Signale, kein Alarmton. */
  private signal(kind: "notice" | "confirm" | "warning") {
    const notes = kind === "confirm" ? [587, 784] : kind === "warning" ? [523, 392] : [659, 659];
    this.tone(notes[0], 0.18);
    this.tone(notes[1], 0.26, 0.22);
  }

  beep(left: number) { this.tone(left < 4 ? 880 : 587, left < 4 ? 0.3 : 0.16); }

  /** Zweiklang für neu aufgerufene Nummern */
  gong() {
    this.tone(784, 0.7);
    this.tone(587, 1.1, 0.35);
  }

  private tone(frequency: number, length: number, delay = 0) {
    if (!this.on || !this.context || this.volume <= 0) return;
    const at = this.context.currentTime + delay;
    const tone = this.context.createOscillator();
    const gain = this.context.createGain();
    tone.type = "triangle";
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(Math.max(0.001, 0.35 * this.volume), at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    tone.connect(gain).connect(this.context.destination);
    tone.start(at);
    tone.stop(at + length);
  }

  private build() {
    this.active = 0;
    this.players = [0, 1].map(() => {
      const audio = new Audio(this.url ?? "/park/musik.mp3");
      audio.preload = "auto";
      audio.volume = 0;
      return { audio, gain: 0 };
    });
  }

  private play(audio: HTMLAudioElement) { audio.play().catch(() => {}); }

  private mix(passed: number) {
    if (this.voice) this.voice.volume = Math.min(1, this.volume * 1.6);
    const target = this.voice || this.speech || this.cueTimer !== null ? 0.12 : this.quiet ? 0.3 : 1;
    this.duck += (target - this.duck) * Math.min(1, passed * 5);
    const current = this.players[this.active].audio;
    const other = this.players[1 - this.active].audio;
    // Sehr kurze Dateien ohne Überblendung einfach neu starten
    if (current.ended && other.paused) this.play(current);
    else if (current.duration > 5 && current.currentTime > current.duration - FADE - 0.4 && other.paused) {
      other.currentTime = 0;
      this.play(other);
      this.active = 1 - this.active;
    }
    this.players.forEach((p, i) => {
      p.gain = Math.max(0, Math.min(1, p.gain + (i === this.active ? passed : -passed) / FADE));
      p.audio.volume = Math.min(1, p.gain * this.volume * this.duck);
      if (i !== this.active && !p.gain && !p.audio.paused) p.audio.pause();
    });
  }
}
