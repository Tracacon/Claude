import { odooEventPage } from "./event-hall-plan";
import { UUID_PATTERN } from "./marketplace";

/**
 * Veranstaltungsbezogene Freigaben, keine Zuordnung über Stadt- oder Eventnamen.
 * Hallengeometrie und Eventaufbau haben getrennte Versionskennungen.
 * Neue Renderer werden erst nach der Freigabe angeschlossen; Entwürfe haben keinen Spieleinstieg.
 */
type WorldMapConfig = {
  odooId: number;
  venueId: string;
  location: string;
  geometryVersion: string | null;
  layoutVersion: string | null;
  release: "released" | "planned";
  renderer: "das-k" | null;
  preview: string | null;
};

export const WORLD_MAPS: readonly WorldMapConfig[] = [
  { odooId: 9, venueId: "das-k", location: "DAS K · Kornwestheim", geometryVersion: "das-k-v18", layoutVersion: "new-year-2027", release: "released", renderer: "das-k", preview: "/messewelt/das-k.webp" },
  { odooId: 23, venueId: "filderhalle", location: "Filderhalle · Leinfelden-Echterdingen", geometryVersion: null, layoutVersion: null, release: "planned", renderer: null, preview: null },
  { odooId: 22, venueId: "schwarzwaldhalle", location: "Schwarzwaldhalle · Karlsruhe", geometryVersion: null, layoutVersion: null, release: "planned", renderer: null, preview: null },
  { odooId: 10, venueId: "stadthalle-reutlingen", location: "Stadthalle · Reutlingen", geometryVersion: null, layoutVersion: null, release: "planned", renderer: null, preview: null },
  { odooId: 11, venueId: "k3n", location: "K3N · Nürtingen", geometryVersion: null, layoutVersion: null, release: "planned", renderer: null, preview: null },
];

export type WorldEvent = {
  id: string;
  odoo_id: number;
  name: string;
  starts_at: string;
  ends_at: string;
  timezone: string | null;
  website_url: string | null;
  published: boolean;
};

export type WorldMap = {
  config: WorldMapConfig;
  event: WorldEvent;
  status: "available" | "planned" | "archive";
  eventHref: string;
  playHref: string | null;
};

/** Ein Schalter wie beim vorhandenen Rundgang; kein versehentlich öffentlicher Testzugang. */
export function worldEnabled(flag: string | undefined) {
  return flag === "1";
}

export function buildWorldMaps(events: readonly WorldEvent[], now: number): WorldMap[] {
  const maps: WorldMap[] = [];
  for (const config of WORLD_MAPS) {
    const event = events.find(e => e.odoo_id === config.odooId && e.published === true
      && UUID_PATTERN.test(e.id) && odooEventPage(e.website_url)?.id === config.odooId);
    if (!event) continue;
    const starts = Date.parse(event.starts_at);
    const ends = Date.parse(event.ends_at);
    if (!Number.isFinite(starts) || !Number.isFinite(ends) || ends < starts) continue;
    // Der bisherige DAS-K-Rundgang kennt noch kein separates Archiv ohne Live-Spiel.
    // Nach Messeende bietet die Weltübersicht deshalb nur den Rückblick auf den Termin an.
    const past = ends < now;
    if (past && config.release !== "released") continue;
    const ready = config.release === "released" && config.renderer === "das-k"
      && Boolean(config.geometryVersion && config.layoutVersion);
    const status = past ? "archive" : ready ? "available" : "planned";
    const eventHref = `/termine/${event.id}`;
    maps.push({
      config, event, status, eventHref,
      playHref: status === "available" ? `${eventHref}/rundgang?von=messewelt` : null,
    });
  }
  return maps.sort((a, b) => {
    const rank = { available: 0, planned: 1, archive: 2 };
    return rank[a.status] - rank[b.status]
      || (a.status === "archive" ? -1 : 1) * (Date.parse(a.event.starts_at) - Date.parse(b.event.starts_at));
  });
}

/** Stand-Direktlinks behalten immer den bisherigen Rücksprung zum Hallenplan. */
export function fromWorld(von: unknown, stand: unknown) {
  return von === "messewelt" && stand === undefined;
}
