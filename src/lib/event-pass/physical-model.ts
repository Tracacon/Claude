import { STATION_CODE_PATTERN, stationCodeFromQr } from "@/lib/stations-shared";
import type { Bucket } from "./model";

export type VisitReceipt = {
  status: "ok"; event_id: string; first?: boolean; ticket_id?: string | null;
  challenge_bonus?: boolean;
  number: number | null; bucket: Bucket | null; starts_at: string | null; ends_at: string | null;
};
export type VisitResult = VisitReceipt | { status: "unmanaged" | "invalid" | "closed" | "unavailable" | "locked" };

const sameHost = (host: string) => host.toLowerCase().replace(/^www\./, "");
export function physicalQr(value: string, appHost: string, locale: string) {
  const language = locale === "en" ? "en" : "de";
  const station = stationCodeFromQr(value, appHost);
  if (station && STATION_CODE_PATTERN.test(station)) return `/${language}/qr/${station}`;
  try {
    const url = new URL(value.trim());
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password ||
        sameHost(url.host) !== sameHost(appHost)) return null;
    const match = /^\/(?:(?:de|en)\/)?checkin\/([a-z0-9]{24,64})\/?$/i.exec(url.pathname);
    return match ? `/${language}/checkin/${match[1].toLowerCase()}` : null;
  } catch {
    return null;
  }
}
