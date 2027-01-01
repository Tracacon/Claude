import type { ParkCue } from "./entry-announcements";

/** Keep existing recordings. New matching ElevenLabs recordings may be added
 * only when their actual words and the original voice have been confirmed. */
const EXISTING_RECORDINGS = new Set(["early", "regular", "late", "pause", "kasse-auf", "kasse-zu", "ende", "fanfare"]);
const EXACT_RECORDINGS: Readonly<Record<string, string>> = {
  // The existing pause recording explicitly describes a full hall.
  "Die Halle ist momentan voll. Sobald wieder Platz frei ist, geht der Einlass weiter. Eure Tickets bleiben gültig. Achtet bitte auf die Anzeige.": "pause",
};

export function recordedParkAsset(cue: ParkCue): string | null {
  if (typeof cue === "string") {
    // In particular, never use the 14 Uhr file for late16.
    return EXISTING_RECORDINGS.has(cue) ? cue : null;
  }
  if ("speech" in cue) {
    // No approximated speech, generic TTS, or misleading temporal fallback.
    return EXACT_RECORDINGS[cue.speech] ?? null;
  }
  return null;
}
