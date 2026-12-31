import { portalLogo } from "./dealer-portal";

/** Händler-Challenge: Händler zeigen sich als Charakter im Hallenplan, Besucher sammeln an jedem Stand ein Abzeichen. */

/** Rundes Charakterbild, öffentlich lesbar (zufälliger Dateiname) */
export const DEALER_AVATAR_BUCKET = "haendler-challenge";
/** Unbeschnittenes Originalbild als Vorlage für die Legetrick-Charaktere, nur Händler selbst und Team */
export const DEALER_TEMPLATE_BUCKET = "haendler-vorlagen";

/** Logo im Händlerprofil, öffentlich lesbar (zufälliger Dateiname) */
export const DEALER_LOGO_BUCKET = "haendler-logos";
export const dealerLogoUrl = (path: string) => portalLogo(path) ??
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${DEALER_LOGO_BUCKET}/${path}`;

export const dealerAvatarUrl = (path: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${DEALER_AVATAR_BUCKET}/${path}`;

export type ChallengeDealer = { stand_nr: number; name: string; avatar: string; done: boolean };
export type ChallengeBoard = { dealers: ChallengeDealer[]; complete: boolean; bonus_scans?: number; awarded_scans?: number };
export type ChallengeProgress = ChallengeBoard & { event_id: string; stand_nr: number; name: string };
export type MyChallengeEntry = {
  stand_nr: number; display_name: string; status: "pending" | "approved" | "rejected"; avatar: string; template: string;
};

/** Antworten von dealer_challenge_apply, die das Formular erklärt */
export const APPLY_ERRORS = ["consent", "stand", "name", "event", "photo", "stand_taken", "not_dealer"] as const;
export type ApplyError = (typeof APPLY_ERRORS)[number] | "generic";

/** Für den Hallenplan: Standnummer → Charakterbild und ob der Besucher den Stand schon hat */
export type FloorCharacters = Record<number, { src: string; done: boolean }>;

export function floorCharacters(board: ChallengeBoard | null, showProgress = true): FloorCharacters {
  const out: FloorCharacters = {};
  for (const d of board?.dealers ?? []) out[d.stand_nr] = { src: dealerAvatarUrl(d.avatar), done: showProgress && d.done };
  return out;
}
