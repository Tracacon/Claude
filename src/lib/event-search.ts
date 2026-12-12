import type { EventDetail } from "@/lib/events";

export const EVENT_SEARCH_HOST = "app.tracacon.de";
type SearchEvent = Pick<EventDetail, "id" | "name" | "starts_at"> & { published: boolean };
type EventLocation = Pick<EventDetail, "name" | "starts_at" | "venue" | "address">;

export function eventSearchEnabled(host: string | null, flag: string | undefined) {
  return flag === "1" && host?.toLowerCase() === EVENT_SEARCH_HOST;
}

export function publicEventUrl(event: SearchEvent, locale: string, enabled: boolean) {
  if (!enabled || locale !== "de" || !event.published || !event.name.trim() || !Number.isFinite(Date.parse(event.starts_at))) return null;
  return `https://${EVENT_SEARCH_HOST}/de/termine/${encodeURIComponent(event.id)}`;
}

export function eventJsonLd(event: EventLocation, url: string, description: string, image?: string | null) {
  const match = /^(.*?),?\s+(\d{5})\s+([^,]+)(?:,\s*(?:Deutschland|Germany))?$/i.exec(event.address?.trim() ?? "");
  if (!event.venue?.trim() || !match?.[1].trim()) return null;

  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.name,
    startDate: event.starts_at,
    url,
    description,
    location: {
      "@type": "Place",
      name: event.venue,
      address: {
        "@type": "PostalAddress",
        streetAddress: match[1].replace(/,\s*$/, ""),
        postalCode: match[2],
        addressLocality: match[3].trim(),
        addressCountry: "DE",
      },
    },
    organizer: { "@type": "Organization", name: "Tracacon", url: "https://www.tracacon.de/" },
    ...(image?.startsWith("https://") ? { image: [image] } : {}),
  };
}

// A value rendered inside a raw script must never be able to close the script tag.
export const safeJsonLd = (value: object) => JSON.stringify(value).replace(/</g, "\\u003c");
