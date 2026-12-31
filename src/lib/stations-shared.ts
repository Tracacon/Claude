/** Code einer Messe-Station im QR-Link /qr/<code> (wird in der Datenbank erzeugt) */
export const STATION_CODE_PATTERN = /^[a-z0-9]{8,24}$/;

/** Ziele nach der Anmeldung, die von außen (Messepass, Flyer) angesteuert werden dürfen: /weiter/<ziel> */
export const RETURN_TARGETS = {
  preis: "/scannen?modus=preis",
  messepass: "/messepass",
  haendler: "/haendler",
} as const;
export type ReturnTarget = keyof typeof RETURN_TARGETS;
export const isReturnTarget = (x: string): x is ReturnTarget => Object.hasOwn(RETURN_TARGETS, x);
const DEALER_EVENT_TARGET = /^haendler-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;
const TRADE_EVENT_TARGET = /^tausch-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i;

/** Rücksprung bleibt auf App-Routen beschränkt. Ein Event-Link vergibt keine Händlerrechte. */
export function resolveReturnTarget(key: string) {
  if (isReturnTarget(key)) return RETURN_TARGETS[key];
  const event = DEALER_EVENT_TARGET.exec(key)?.[1];
  if (event) return `/haendler?messe=${event.toLowerCase()}`;
  const tradeEvent = TRADE_EVENT_TARGET.exec(key)?.[1];
  if (tradeEvent) return `/termine/${tradeEvent.toLowerCase()}/vor-ort`;
  const content = /^(karte|beitrag)-([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.exec(key);
  if (content) return `/${content[1].toLowerCase() === "karte" ? "marktplatz" : "p"}/${content[2].toLowerCase()}`;
  const profile = /^profil-([A-Za-z0-9_.-]{3,24})$/.exec(key)?.[1];
  return profile ? `/u/${profile}` : null;
}

/** Fehler der Datenbankfunktion claim_event_station, die die Ergebnisseite erklärt */
export const STATION_ERRORS = ["station_invalid", "station_not_open", "station_closed", "station_gone", "rate_limited", "not_checked_in"] as const;
export type StationError = (typeof STATION_ERRORS)[number] | "generic";
export function stationError(message?: string): StationError {
  return STATION_ERRORS.find((e) => message?.includes(e)) ?? "generic";
}

export type StationView = {
  name: string;
  event: string;
  new: boolean;
  claimed: boolean;
  scans: number;
  stempel: boolean;
  abzeichen: string | null;
  golden: boolean;
  preis: string | null;
  stamps: { name: string; done: boolean }[];
};

/** Eingabe aus <input type="datetime-local"> als deutsche Ortszeit (Europe/Berlin) → ISO-Zeitpunkt. Leer → null. */
export function berlinLocalToIso(local: string): string | null | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim());
  if (!local.trim()) return null;
  if (!m) return undefined;
  const asUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // Versatz von Berlin zu diesem Zeitpunkt (Sommer-/Winterzeit), zweimal für die Umstellungsnacht
  const offset = (t: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
        .formatToParts(new Date(t)).map((x) => [x.type, x.value]),
    );
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - t;
  };
  const guess = asUtc - offset(asUtc);
  return new Date(asUtc - offset(guess)).toISOString();
}

const STATION_PATH = /^\/(?:(?:de|en)\/)?qr\/([a-z0-9]{8,24})\/?$/i;
const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, "");

/**
 * Inhalt eines QR-Codes aus dem Kartenscanner: Code einer Messe-Station, aber nur, wenn der Link
 * zu dieser App gehört (gleiche Adresse wie die geöffnete App). Fremde Links → null, sie werden nie geöffnet.
 */
export function stationCodeFromQr(text: string, appHost: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || bareHost(url.host) !== bareHost(appHost)) return null;
  const m = STATION_PATH.exec(url.pathname);
  return m ? m[1].toLowerCase() : null;
}
