import type { EntryState, PauseReason } from "./entry-state";
import { parkSounds, type ParkScene } from "./park-monitor";

export type ParkCue = string | { speech: string; fallback?: string; tag?: "wait-time" } | { signal: "notice" | "confirm" | "warning"; tag?: "wait-time" };
export type AnnouncementSnapshot = {
  scene: ParkScene;
  state: EntryState | null;
  offline: boolean;
  manual: boolean;
  remainingSeconds?: number;
  handoff: number | null;
  /** Bestätigte, bereits berücksichtigte Aufrufe; während Countdown/Pause halten. */
  callCursor?: number;
  paidCursor?: number[];
};

const reasons: Record<PauseReason, string> = {
  spread: "Wir machen eine kurze Einlasspause, damit sich die Besucher in der Halle verteilen können.",
  wardrobe: "Der Einlass pausiert kurz. An der Garderobe gibt es gerade eine Wartezeit.",
  full: "Die Halle ist momentan voll. Sobald wieder Platz frei ist, geht der Einlass weiter.",
  short: "Der Einlass pausiert kurz. Danke für eure Geduld.",
};
const speech = (value: string, fallback?: string): ParkCue => fallback ? { speech: value, fallback } : { speech: value };
const signal = (value: "notice" | "confirm" | "warning"): ParkCue => ({ signal: value });

function estimate(now: AnnouncementSnapshot): string {
  const minutes = Math.ceil((now.remainingSeconds ?? 0) / 60);
  return now.manual || minutes < 1 || minutes > 180 ? "" :
    ` Die geschätzte Wartezeit beträgt etwa ${minutes} ${minutes === 1 ? "Minute" : "Minuten"}.`;
}
function pauseCues(now: AnnouncementSnapshot): ParkCue[] {
  const reason = now.state?.pauseReason;
  return [signal("notice"), speech((reason ? reasons[reason] ?? "Der Einlass ist vorübergehend pausiert." : "Der Einlass ist vorübergehend pausiert.") +
    estimate(now) + " Eure Tickets bleiben gültig. Achtet bitte auf die Anzeige.", reason === "full" ? "pause" : undefined)];
}

/** Eine Ansage entsteht aus einem bestätigten, sichtbaren Wechsel, nicht aus einem Button-Klick
 * oder jedem Poll. Kein Wiederholen beim Laden; nie Nummern aus einem alten Offline-Stand ansagen. */
export function entryAnnouncements(before: AnnouncementSnapshot | null, now: AnnouncementSnapshot): ParkCue[] {
  if (!before) return [];
  const { scene, state, offline, manual, handoff } = now;
  const previous = before.scene;
  if (scene.kind === "check") {
    return previous.kind === "check" ? [] :
      [signal("warning"), speech("Die Live-Anzeige ist gerade nicht verfügbar. Bitte achtet auf die Anweisungen des Einlass-Teams.")];
  }
  if (offline) return []; // kurzer Aussetzer innerhalb der visuellen Schonfrist
  if (previous.kind === "check") {
    // Nicht alte Aufrufe oder automatisch errechnete Öffnung nach einer Unterbrechung wiederholen.
    if (scene.kind === "pause") return pauseCues(now);
    if (scene.kind === "closed") return [signal("notice"), speech("Der Einlass ist geschlossen. Bei Fragen wendet euch bitte an das Team.")];
    return [];
  }
  const changed = previous.kind !== scene.kind;
  if (scene.kind === "pause") {
    if (changed || before.state?.pauseReason !== state?.pauseReason) return pauseCues(now);
    if (before.manual !== manual) return [signal("notice"), speech(manual
      ? "Die Einlasspause bleibt bis zur Freigabe durch unser Team bestehen."
      : "Auf der Anzeige findet ihr jetzt die voraussichtliche Wartezeit.")];
    if (state?.stopUntil && before.state?.stopUntil !== state.stopUntil && !manual)
      return [{signal:"notice",tag:"wait-time"}, {speech:"Die geschätzte Wartezeit wurde aktualisiert." + estimate(now) + " Bitte achtet auf die Anzeige.",tag:"wait-time"}];
    if (handoff !== null && handoff !== before.handoff) return [signal("notice"), speech("Euer Warteplatz ist erstellt. Bitte scannt den angezeigten QR-Code.")];
    return [];
  }
  if (scene.kind === "closed" && changed) return [signal("warning"), speech("Der Einlass ist geschlossen. Bei Fragen wendet euch bitte an das Team.")];
  if (scene.kind === "over" && changed) return previous.kind === "soon" || previous.kind === "unset" ? [] : ["fanfare", "ende"];
  let cues: ParkCue[] = parkSounds(previous, scene);
  if (scene.kind === "countdown" && changed) {
    // Kurze Ansage vor den Zähltönen; keine konkrete Einlasszusage.
    return [signal("notice"), speech("Bitte haltet eure Tickets bereit.")];
  }
  if (previous.kind === "pause" && scene.kind === "before")
    return [signal("confirm"), speech("Die Einlasspause ist beendet. Bitte wartet auf eure Einlasszeit.")];
  if (scene.kind !== "open" && scene.kind !== "before") return cues;
  if (scene.kind === "open") {
    if (changed && (previous.kind === "pause" || previous.kind === "closed") && !cues.includes(scene.phase ?? ""))
      cues = ["fanfare", speech("Der Einlass wird fortgesetzt. Bitte achtet auf eure Einlasszeit und die angezeigten Wartenummern.")];
    if (changed && previous.kind === "unset" && !cues.length && state)
      cues.push(signal("confirm"), speech("Der Einlass ist geöffnet. Bitte achtet auf die Anweisungen des Teams."));
    if (before.state && state?.hasQueue && !state.calledThrough && (!before.state.hasQueue || changed))
      cues.push(signal("notice"), speech("Bitte wartet auf den Aufruf eurer Wartenummer."));
    // Nur tatsächlich neu aufgerufene Nummern und ausschließlich im bestätigten offenen Status.
    const cursor = before.callCursor ?? before.state?.calledThrough;
    if (cursor !== undefined && state && state.calledThrough > cursor) {
      const first = Math.min(state.lastCallFrom || state.calledThrough, cursor + 1);
      cues.push(signal("confirm"), speech(first === state.calledThrough
        ? `Wartenummer E ${state.calledThrough}, bitte zum Haupteingang.`
        : `Wartenummern E ${first} bis ${state.calledThrough}, bitte zum Haupteingang.`));
    }
    const previousPaid = new Set(before.paidCursor ?? before.state?.paidCalling ?? []);
    const newPaid = before.state ? (state?.paidCalling ?? []).filter(n => !previousPaid.has(n)) : [];
    if (newPaid.length) cues.push(signal("confirm"), speech(newPaid.length === 1
      ? `Tageskassen-Wartenummer K ${newPaid[0]}, bitte zum Haupteingang.`
      : newPaid.length <= 8 ? `Tageskassen-Wartenummern K ${newPaid.join(", ")}, bitte zum Haupteingang.`
      : "Die neu aufgerufenen Tageskassen-Wartenummern seht ihr auf der Anzeige. Bitte kommt zum Haupteingang."));
  }
  if (handoff !== null && handoff !== before.handoff)
    cues.push(signal("notice"), speech("Euer Warteplatz ist erstellt. Bitte scannt den angezeigten QR-Code."));
  return cues;
}

/** Der Ton folgt demselben bestätigten Zustand wie die Anzeige. Kurz verlorene
 * Polls verändern den Ausgangspunkt nicht; nach echtem Check keine alten Aufrufe.
 * Countdown und Pause halten den Aufrufcursor bis zur bestätigten Öffnung fest. */
export function advanceAnnouncements(before: AnnouncementSnapshot | null, now: AnnouncementSnapshot) {
  if (now.offline && (now.scene.kind !== "check" || !before)) return { next: before, cues: [] as ParkCue[], replace: false };
  const cues = entryAnnouncements(before, now);
  const old = before?.scene.kind;
  const kind = now.scene.kind;
  const prevCall = before?.callCursor ?? before?.state?.calledThrough;
  const newCall = now.state?.calledThrough;
  const reset = before?.state && now.state && (now.state.calledThrough < before.state.calledThrough || now.state.revision < before.state.revision);
  const fresh = !before || old === "check" || kind === "check" || kind === "over" || reset;
  // Nur sichtbare, bestätigte offene Aufrufe gelten als verarbeitet.
  // Während einer Pause ist paidCalling absichtlich leer: bisherige K-Nummern behalten.
  const next = {
    ...now,
    callCursor: fresh || kind === "open" ? newCall : prevCall ?? newCall,
    paidCursor: fresh ? now.state?.paidCalling ?? [] : kind === "open"
      ? [...new Set([...(before.paidCursor ?? before.state?.paidCalling ?? []), ...(now.state?.paidCalling ?? [])])]
      : before.paidCursor ?? before.state?.paidCalling ?? [],
  };
  const critical = kind === "check" || kind === "closed" || kind === "over" || kind === "pause" &&
    (old !== kind || before?.state?.pauseReason !== now.state?.pauseReason || (before?.manual !== now.manual));
  // Bei bestätigter Freigabe dürfen weder alte Pause noch alte Schließung/Check
  // hörbar weiterlaufen. Auch ein leerer Wiederanlauf muss alte Ansagen stoppen.
  const leavingBlocked = old !== kind && (old === "pause" || old === "closed" || old === "check");
  const replace = !!reset || leavingBlocked || critical && (old !== kind || cues.length > 0);
  return { next, cues, replace };
}
