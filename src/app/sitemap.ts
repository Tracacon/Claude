import type { MetadataRoute } from "next";
import { headers } from "next/headers";
import { getEvents } from "@/lib/events";
import { eventSearchEnabled, publicEventUrl } from "@/lib/event-search";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const enabled = eventSearchEnabled((await headers()).get("host"), process.env.TRACACON_EVENT_INDEX);
  if (!enabled) return [];

  const [upcoming, recent] = await Promise.all([getEvents(false, 30), getEvents(true, 30)]);
  // list_events filters by published=true even for team sessions.
  const urls = new Set([...upcoming, ...recent].flatMap((event) => {
    const url = publicEventUrl({ ...event, published: true }, "de", enabled);
    return url ? [url] : [];
  }));
  return [...urls].map((url) => ({ url }));
}
