/**
 * Signale des Scanners: Ton und Vibration, wenn eine Karte erkannt ist.
 * Der Ton gilt für die ganze App-Sitzung: Browser erlauben ihn erst nach einer Berührung. Beim iPhone zählt dafür das
 * Loslassen (nicht das Aufsetzen) des Fingers, und nach Kamera oder App-Wechsel muss er erneut geweckt werden.
 */
import { buzz } from "./haptic";

const KEY = "tracacon-scan-sound-v1";
const TOUCHES = ["pointerup", "touchend", "click", "keydown"] as const;
let context: AudioContext | null = null;

export type ScanSignal = "shot" | "ok" | "fail";

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // Kein Speicher erlaubt: Einstellung bleibt, wie sie ist
  }
}

/** Ton wecken; direkt aus einer Berührung aufrufen */
export function unlockSound() {
  try {
    context ??= new AudioContext();
    if (context.state !== "running") void context.resume().catch(() => undefined);
  } catch {
    // kein Ton möglich
  }
}

/** Solange der Scanner offen ist, weckt jede Berührung den Ton. Rückgabe: wieder abmelden */
export function listenForTouch() {
  for (const e of TOUCHES) document.addEventListener(e, unlockSound, { capture: true, passive: true });
  return () => {
    for (const e of TOUCHES) document.removeEventListener(e, unlockSound, { capture: true });
  };
}

/** Töne je Signal: Beginn (s), Höhe (Hz), Länge (s), Lautstärke */
const NOTES: Record<ScanSignal, [number, number, number, number][]> = {
  shot: [[0, 1500, 0.03, 0.05]],
  ok: [[0, 988, 0.11, 0.35], [0.1, 1480, 0.2, 0.35]],
  fail: [[0, 300, 0.12, 0.25], [0.17, 240, 0.16, 0.25]],
};

function play(kind: ScanSignal) {
  const a = context;
  if (!a) return;
  const start = () => {
    for (const [at, pitch, length, volume] of NOTES[kind]) {
      const t = a.currentTime + at;
      const osc = a.createOscillator();
      const gain = a.createGain();
      osc.frequency.value = pitch;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(gain).connect(a.destination);
      osc.start(t);
      osc.stop(t + length + 0.02);
    }
  };
  if (a.state === "running") start();
  else {
    // Weckt das Handy den Ton erst viel später (nächste Berührung), passt er nicht mehr zur Karte
    const asked = Date.now();
    void a.resume().then(() => Date.now() - asked < 600 && start(), () => undefined);
  }
}

/** Beim Foto nur ein leiser Klick; erkannt und nicht erkannt sind deutlich zu hören und zu fühlen */
export function signal(kind: ScanSignal) {
  if (kind !== "shot") buzz(kind === "ok" ? 90 : [40, 60, 40]);
  if (soundOn()) play(kind);
}
