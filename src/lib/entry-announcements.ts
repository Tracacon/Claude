import type { EntryState, PauseReason } from "./entry-state";
import { parkSounds, type ParkScene } from "./park-monitor";

export type ParkCue = string | { speech: string } | { signal: "notice" | "confirm" | "warning" };
export type AnnouncementSnapshot = {
  scene: ParkScene;
  state: EntryState | null;
  offline: boolean;
  manual: boolean;
  remainingSeconds?: number;
  handoff: number | null;
};

const reasons: Record<PauseReason, string> = {
  spread: "Wir machen eine kurze Einlasspause, damit sich die Besucher in der Halle verteilen können.",
  wardrobe: "Der Einlass pausiert kurz. An der Garderobe gibt es gerade eine Wartezeit.",
  full: "Die Halle ist momentan voll. Sobald wieder Platz frei ist, geht der Einlass weiter.",
  short: "Der Einlass pausiert kurz. Danke für eure Geduld.",
};
const speech = (value: string): ParkCue => ({ speech: value });
const signal = (value: "notice" | "confirm" | "warning"): ParkCue => ({ signal: value });

function estimate(now: AnnouncementSnapshot): string {
  const minutes = Math.ceil((now.remainingSeconds ?? 0) / 60);
  return now.manual || minutes < 1 || minutes > 180 ? "" :
    ` Die geschätzte Wartezeit beträgt etwa ${minutes} ${minutes === 1 ? "Minute" : "Minuten"}.`;
}
function pauseCues(now: AnnouncementSnapshot): ParkCue[] {
  const reason = now.state?.pauseReason;
  return [signal("notice"), speech((reason ? reasons[reason] ?? "Der Einlass ist vorübergehend pausiert." : "Der Einlass ist vorübergehend pausiert.") +
    estimate(now) + " Eure Tickets bleiben gültig. Bitte achtet auf die Anzeige und die Anweisungen des Teams.")];
}

/** Eine Ansage entsteht aus einem bestätigten, sichtbaren Wechsel, nicht aus einem Button-Klick
 * oder jedem Poll. Kein Wiederholen beim Laden; nie Nummern aus einem alten Offline-Stand ansagen. */
export function entryAnnouncements(before: AnnouncementSnapshot | null, now: AnnouncementSnapshot): ParkCue[] {
  if (!before) return [];
  const { scene, state, offline, manual, handoff } = now;
  const previous = before.scene;
  if (offline || scene.kind === "check") {
    return before.offline || previous.kind === "check" ? [] :
      [signal("warning"), speech("Die Live-Anzeige ist gerade nicht verfügbar. Bitte achtet auf die Anweisungen des Einlass-Teams.")];
  }
  if (before.offline || previous.kind === "check") {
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
      return [signal("notice"), speech("Die geschätzte Wartezeit wurde aktualisiert." + estimate(now) + " Bitte achtet auf die Anzeige.")];
    if (handoff !== null && handoff !== before.handoff) return [signal("notice"), speech("Euer Warteplatz ist erstellt. Bitte scannt den angezeigten QR-Code.")];
    return [];
  }
  if (scene.kind === "closed" && changed) return [signal("warning"), speech("Der Einlass ist geschlossen. Bei Fragen wendet euch bitte an das Team.")];
  if (scene.kind === "over" && changed) return previous.kind === "soon" || previous.kind === "unset" ? [] : ["fanfare", "ende"];
  let cues: ParkCue[] = parkSounds(previous, scene);
  if (scene.kind === "countdown" && changed) {
    // Kurze Ansage vor den Zähltönen; keine konkrete Einlasszusage.
    return [speech("Bitte haltet eure Tickets bereit.")];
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
    if (before.state && state && state.calledThrough > before.state.calledThrough) {
      const first = state.lastCallFrom > 0 ? state.lastCallFrom : state.calledThrough;
      cues.push(signal("confirm"), speech(first === state.calledThrough
        ? `Wartenummer E ${state.calledThrough}, bitte zum Haupteingang.`
        : `Wartenummern E ${first} bis ${state.calledThrough}, bitte zum Haupteingang.`));
    }
    const previousPaid = new Set(before.state?.paidCalling ?? []);
    const newPaid = before.state ? (state?.paidCalling ?? []).filter(n => !previousPaid.has(n)) : [];
    if (newPaid.length) cues.push(signal("confirm"), speech(newPaid.length === 1
      ? `Tageskassen-Wartenummer E ${newPaid[0]}, bitte zum Haupteingang.`
      : newPaid.length <= 8 ? `Tageskassen-Wartenummern E ${newPaid.join(", ")}, bitte zum Haupteingang.`
      : "Die neu aufgerufenen Tageskassen-Wartenummern seht ihr auf der Anzeige. Bitte kommt zum Haupteingang."));
  }
  if (handoff !== null && handoff !== before.handoff)
    cues.push(signal("notice"), speech("Euer Warteplatz ist erstellt. Bitte scannt den angezeigten QR-Code."));
  return cues;
}
