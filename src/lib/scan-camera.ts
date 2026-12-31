/**
 * Eine Kamera für den ganzen Scanner. Handys (vor allem iPhones) fragen bei jeder neuen Kamera-Anfrage womöglich wieder
 * um Erlaubnis. Deshalb wird die einmal erlaubte Kamera zwischen Seiten, Karten und Ansichten nur angehalten
 * (kein Bild, Licht aus) und beim nächsten Scan weiterbenutzt. Nach PARK_MS ohne Scan geht sie ganz aus.
 */
export const PARK_MS = 5 * 60_000;
/** So lange auf eine kurz unterbrochene Kamera warten (z. B. nach der Kamera-App), bevor neu angefragt wird */
const UNMUTE_MS = 1500;

let kept: MediaStream | null = null;
let pending: Promise<MediaStream> | null = null;
let wanted = false;
let timer: ReturnType<typeof setTimeout> | undefined;

const trackOf = (s: MediaStream | null) => s?.getVideoTracks()[0];

function drop() {
  clearTimeout(timer);
  kept?.getTracks().forEach((tr) => tr.stop());
  kept = null;
}

function rest() {
  const track = trackOf(kept);
  if (!track) return;
  if ((track.getSettings?.() as { torch?: boolean } | undefined)?.torch) {
    void track.applyConstraints({ advanced: [{ torch: false } as MediaTrackConstraintSet] }).catch(() => undefined);
  }
  track.enabled = false;
  clearTimeout(timer);
  timer = setTimeout(drop, PARK_MS);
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
  rest();
}
