/**
 * Eine Kamera für den ganzen Scanner. Handys (vor allem iPhones) fragen bei jeder neuen Kamera-Anfrage womöglich wieder
 * um Erlaubnis. Deshalb wird die einmal erlaubte Kamera zwischen Seiten, Karten und Ansichten nur angehalten
 * (kein Bild, Licht aus) und beim nächsten Scan weiterbenutzt. Nach PARK_MS ohne Scan geht sie ganz aus.
 * Wer den Scanner verlässt, soll keine Kamera-Anzeige mehr sehen: Dann endet sie gleich (leaveCamera).
 */
export const PARK_MS = 2 * 60_000;
/** Nach dem Verlassen: kurz warten, falls es nur ein Wechsel der Scan-Ansicht ist */
export const LEAVE_MS = 1500;
/** iPhone: etwas länger, weil es bei einer neuen Anfrage womöglich wieder um Erlaubnis fragt */
export const LEAVE_IOS_MS = 20_000;
/** So lange auf eine kurz unterbrochene Kamera warten (z. B. nach der Kamera-App), bevor neu angefragt wird */
const UNMUTE_MS = 1500;

let kept: MediaStream | null = null;
let pending: Promise<MediaStream> | null = null;
let wanted = false;
let timer: ReturnType<typeof setTimeout> | undefined;
/** So lange darf die angehaltene Kamera noch belegt bleiben */
let restMs = PARK_MS;
let watching = false;

const trackOf = (s: MediaStream | null) => s?.getVideoTracks()[0];

function drop() {
  clearTimeout(timer);
  kept?.getTracks().forEach((tr) => tr.stop());
  kept = null;
}

function isIos() {
  const { userAgent = "", maxTouchPoints = 0 } = navigator;
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

function rest() {
  const track = trackOf(kept);
  if (!track) return;
  if ((track.getSettings?.() as { torch?: boolean } | undefined)?.torch) {
    void track.applyConstraints({ advanced: [{ torch: false } as MediaTrackConstraintSet] }).catch(() => undefined);
  }
  track.enabled = false;
  clearTimeout(timer);
  timer = setTimeout(drop, restMs);
}

/** Läuft die angehaltene Kamera wieder? Eine kurz unterbrochene bekommt etwas Zeit */
async function usable(track: MediaStreamTrack) {
  const end = Date.now() + UNMUTE_MS;
  while (track.readyState === "live" && track.muted && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
  return track.readyState === "live" && !track.muted;
}

/** Kamera holen: die angehaltene weiterlaufen lassen, nur sonst beim Handy anfragen */
export async function openCamera(constraints: MediaStreamConstraints): Promise<MediaStream> {
  wanted = true;
  clearTimeout(timer);
  // Seite geschlossen oder auf eine andere Adresse gewechselt: sofort aus
  if (!watching && typeof window !== "undefined") {
    watching = true;
    window.addEventListener("pagehide", drop);
  }
  if (kept && !pending) {
    const s = kept;
    const track = trackOf(s);
    if (track && (await usable(track))) {
      if (kept === s) {
        if (wanted) track.enabled = true;
        return s;
      }
    } else if (kept === s) drop();
  }
  pending ??= navigator.mediaDevices.getUserMedia(constraints).then((s) => {
    kept = s;
    return s;
  }).finally(() => {
    pending = null;
  });
  const s = await pending;
  // Inzwischen verlassen: Erlaubnis nicht verschwenden, aber anhalten
  if (!wanted) rest();
  return s;
}

/** Scanner braucht gerade kein Bild: anhalten statt beenden */
export function parkCamera() {
  wanted = false;
  restMs = PARK_MS;
  rest();
}

/** Scanner verlassen oder App im Hintergrund: Bild sofort aus, Kamera gleich danach ganz beenden */
export function leaveCamera() {
  wanted = false;
  restMs = isIos() ? LEAVE_IOS_MS : LEAVE_MS;
  rest();
}
