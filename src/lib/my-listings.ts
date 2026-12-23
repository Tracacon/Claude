import type { ListingStatus } from "@/lib/marketplace";

/** Ansichten auf „Meine Inserate“: eingestellte Ware, Erledigtes und reine Sammlungskarten getrennt */
export const MINE_VIEWS = ["inserate", "erledigt", "sammlung"] as const;
export type MineView = (typeof MINE_VIEWS)[number];

/** Vom Team Entferntes bleibt bei den Inseraten, damit der Anbieter die Begründung sofort sieht. */
const VIEW_OF: Record<ListingStatus, MineView> = {
  active: "inserate",
  reserved: "inserate",
  removed: "inserate",
  done: "erledigt",
  collection: "sammlung",
};

export function parseMineView(v: unknown): MineView {
  return MINE_VIEWS.find((x) => x === v) ?? "inserate";
}

export function groupMine<T extends { status: ListingStatus }>(items: readonly T[]): Record<MineView, T[]> {
  const groups: Record<MineView, T[]> = { inserate: [], erledigt: [], sammlung: [] };
  for (const item of items) groups[VIEW_OF[item.status]].push(item);
  return groups;
}
