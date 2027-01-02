/** Offline voice pack. Only asset IDs recorded and reviewed in Dani's ElevenLabs
 * voice are allowed in the installed manifest. Never use another voice. */
export const VOICE_SCRIPT: Readonly<Record<string, string>> = {
  "pause-spread": "Wir machen eine kurze Einlasspause, damit sich die Besucher in der Halle verteilen können.",
  "pause-wardrobe": "Der Einlass pausiert kurz. An der Garderobe gibt es gerade eine Wartezeit.",
  "pause-full": "Die Halle ist momentan voll. Sobald wieder Platz frei ist, geht der Einlass weiter.",
  "pause-short": "Der Einlass pausiert kurz. Danke für eure Geduld.",
  "pause-general": "Der Einlass ist vorübergehend pausiert.",
  "pause-tickets": "Eure Tickets bleiben gültig. Achtet bitte auf die Anzeige.",
  "check": "Die Live-Anzeige ist gerade nicht verfügbar. Bitte achtet auf die Anweisungen des Einlass-Teams.",
  "closed": "Der Einlass ist geschlossen. Bei Fragen wendet euch bitte an das Team.",
  "hold": "Die Einlasspause bleibt bis zur Freigabe durch unser Team bestehen.",
  "estimate-visible": "Auf der Anzeige findet ihr jetzt die voraussichtliche Wartezeit.",
  "estimate-updated": "Die geschätzte Wartezeit wurde aktualisiert.",
  "watch-display": "Bitte achtet auf die Anzeige.",
  "handoff": "Euer Warteplatz ist erstellt. Bitte scannt den angezeigten QR-Code.",
  "countdown": "Bitte haltet eure Tickets bereit.",
  "pause-ended-before": "Die Einlasspause ist beendet. Bitte wartet auf eure Einlasszeit.",
  "resume": "Der Einlass wird fortgesetzt. Bitte achtet auf eure Einlasszeit und die angezeigten Wartenummern.",
  "open": "Der Einlass ist geöffnet. Bitte achtet auf die Anweisungen des Teams.",
  "wait-queue": "Bitte wartet auf den Aufruf eurer Wartenummer.",
  "call-e": "Wartenummer E",
  "call-e-many": "Wartenummern E",
  "call-k": "Tageskassen-Wartenummer K",
  "call-k-many": "Tageskassen-Wartenummern K",
  "call-k-display": "Die neu aufgerufenen Tageskassen-Wartenummern seht ihr auf der Anzeige. Bitte kommt zum Haupteingang.",
  "until": "bis",
  "and": "und",
  "to-entrance": "Bitte zum Haupteingang.",
  "test": "Dies ist eine Testdurchsage. Der Ton am Besuchermonitor funktioniert.",
  "late16": "Hereinspaziert! Der Einlass für alle Late-Access-Tickets ab sechzehn Uhr ist jetzt geöffnet. Viel Spaß auf der New Year Card Show!",
  ...Object.fromEntries(Array.from({ length: 10 }, (_, n) => [
    `digit-${n}`, ["null", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun"][n],
  ])),
  ...Object.fromEntries(Array.from({ length: 180 }, (_, i) => [
    `estimate-${i+1}`, `Die geschätzte Wartezeit beträgt etwa ${i+1} ${i === 0 ? "Minute" : "Minuten"}.`,
  ])),
};
// Explicitly verified and committed exports. Existing legacy recordings remain untouched.
export const INSTALLED_VOICE = new Set<string>(
  ["and", "call-e-many", "call-e", "call-k-display", "call-k-many", "call-k", "check", "closed", "countdown", "digit-0", "digit-1", "digit-2", "digit-3", "digit-4", "digit-5", "digit-6", "digit-7", "digit-8", "digit-9", "estimate-1", "estimate-10", "estimate-100", "estimate-101", "estimate-102", "estimate-103", "estimate-104", "estimate-105", "estimate-106", "estimate-107", "estimate-108", "estimate-109", "estimate-11", "estimate-110", "estimate-111", "estimate-112", "estimate-113", "estimate-114", "estimate-115", "estimate-116", "estimate-117", "estimate-118", "estimate-119", "estimate-12", "estimate-120", "estimate-121", "estimate-122", "estimate-123", "estimate-124", "estimate-125", "estimate-126", "estimate-127", "estimate-128", "estimate-129", "estimate-13", "estimate-130", "estimate-131", "estimate-132", "estimate-133", "estimate-134", "estimate-135", "estimate-136", "estimate-137", "estimate-138", "estimate-139", "estimate-14", "estimate-140", "estimate-141", "estimate-142", "estimate-143", "estimate-144", "estimate-145", "estimate-146", "estimate-147", "estimate-148", "estimate-149", "estimate-15", "estimate-150", "estimate-151", "estimate-152", "estimate-153", "estimate-154", "estimate-155", "estimate-156", "estimate-157", "estimate-158", "estimate-159", "estimate-16", "estimate-160", "estimate-161", "estimate-162", "estimate-163", "estimate-164", "estimate-165", "estimate-166", "estimate-167", "estimate-168", "estimate-169", "estimate-17", "estimate-170", "estimate-171", "estimate-172", "estimate-173", "estimate-174", "estimate-175", "estimate-176", "estimate-177", "estimate-178", "estimate-179", "estimate-18", "estimate-180", "estimate-19", "estimate-2", "estimate-20", "estimate-21", "estimate-22", "estimate-23", "estimate-24", "estimate-25", "estimate-26", "estimate-27", "estimate-28", "estimate-29", "estimate-3", "estimate-30", "estimate-31", "estimate-32", "estimate-33", "estimate-34", "estimate-35", "estimate-36", "estimate-37", "estimate-38", "estimate-39", "estimate-4", "estimate-40", "estimate-41", "estimate-42", "estimate-43", "estimate-44", "estimate-45", "estimate-46", "estimate-47", "estimate-48", "estimate-49", "estimate-5", "estimate-50", "estimate-51", "estimate-52", "estimate-53", "estimate-54", "estimate-55", "estimate-56", "estimate-57", "estimate-58", "estimate-59", "estimate-6", "estimate-60", "estimate-61", "estimate-62", "estimate-63", "estimate-64", "estimate-65", "estimate-66", "estimate-67", "estimate-68", "estimate-69", "estimate-7", "estimate-70", "estimate-71", "estimate-72", "estimate-73", "estimate-74", "estimate-75", "estimate-76", "estimate-77", "estimate-78", "estimate-79", "estimate-8", "estimate-80", "estimate-81", "estimate-82", "estimate-83", "estimate-84", "estimate-85", "estimate-86", "estimate-87", "estimate-88", "estimate-89", "estimate-9", "estimate-90", "estimate-91", "estimate-92", "estimate-93", "estimate-94", "estimate-95", "estimate-96", "estimate-97", "estimate-98", "estimate-99", "estimate-updated", "estimate-visible", "handoff", "hold", "late16", "open", "pause-ended-before", "pause-full", "pause-general", "pause-short", "pause-spread", "pause-tickets", "pause-wardrobe", "resume", "test", "to-entrance", "until", "wait-queue", "watch-display"]
);

const exact = new Map(Object.entries(VOICE_SCRIPT).map(([id, text]) => [text, id]));
const pauses = ["pause-spread", "pause-wardrobe", "pause-full", "pause-short", "pause-general"];
const digits = (value: string): string[] => value.split("").map(n => `digit-${n}`);
function estimatePart(text: string): string[] | null {
  if (!text) return [];
  const m = /^ Die geschätzte Wartezeit beträgt etwa ([1-9][0-9]{0,2}) (Minute|Minuten)\.$/.exec(text);
  if (!m || +m[1] > 180 || (m[2] === "Minute") !== (+m[1] === 1)) return null;
  return [`estimate-${m[1]}`];
}

/** Parse only the closed vocabulary emitted by entry-announcements.
 * IDs for called numbers are read digit by digit, so any ticket number works offline.
 * Return null for an unrecognized phrase instead of guessing or playing partial speech. */
export function voicePlan(text: string): string[] | null {
  const match = exact.get(text);
  if (match) return [match];
  for (const id of pauses) {
    const prefix = VOICE_SCRIPT[id];
    const suffix = " " + VOICE_SCRIPT["pause-tickets"];
    if (text.startsWith(prefix) && text.endsWith(suffix)) {
      const est = estimatePart(text.slice(prefix.length, -suffix.length));
      return est === null ? null : [id, ...est, "pause-tickets"];
    }
  }
  const p = VOICE_SCRIPT["estimate-updated"], s = " " + VOICE_SCRIPT["watch-display"];
  if (text.startsWith(p) && text.endsWith(s)) {
    const est = estimatePart(text.slice(p.length, -s.length));
    return est === null ? null : ["estimate-updated", ...est, "watch-display"];
  }
  const single = /^(Wartenummer E|Tageskassen-Wartenummer K) ([0-9]+), bitte zum Haupteingang\.$/.exec(text);
  if (single) return [single[1] === "Wartenummer E" ? "call-e" : "call-k", ...digits(single[2]), "to-entrance"];
  const range = /^Wartenummern E ([0-9]+) bis ([0-9]+), bitte zum Haupteingang\.$/.exec(text);
  if (range) return ["call-e-many", ...digits(range[1]), "until", ...digits(range[2]), "to-entrance"];
  const paid = /^Tageskassen-Wartenummern K ([0-9]+(?:, [0-9]+){1,7}), bitte zum Haupteingang\.$/.exec(text);
  if (paid) return ["call-k-many", ...paid[1].split(", ").flatMap((n,i) => [...(i ? ["and"] : []), ...digits(n)]), "to-entrance"];
  return null;
}
export function readyVoicePlan(plan: string[] | null, installed = INSTALLED_VOICE): string[] | null {
  return plan?.length && plan.every(id => installed.has(id)) ? plan : null;
}
