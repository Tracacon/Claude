type DbError = { code?: string; message?: string; details?: string | null };

// Fehlercodes, die unsere Datenbankfunktionen mit "raise exception '<code>'" melden.
// Sie heißen in messages/*.json → Errors genauso (mit Ausnahmen unten).
const KNOWN = [
  "last_admin",
  "forbidden",
  "not_authenticated",
  "profile_incomplete",
  "rate_limited",
  "too_many_photos",
  "listing_removed",
  "not_found",
  "already_reported",
  "cannot_report_own",
  "reason_required",
  "front_back_required",
  "cannot_message_self",
  "blocked",
  "photo_missing",
  "checkin_invalid",
  "checkin_not_open",
  "checkin_closed",
  "too_many_events",
  "photo_required",
  "too_many_photos",
  "caption_too_long",
  "comment_invalid",
  "instagram_not_configured",
  "instagram_token",
  "instagram_failed",
  "too_many_binders",
  "pocket_taken",
  "private_card_exposed",
  "binder_private",
  "title_required",
  "price_required",
  "too_many_highlights",
  "search_query_invalid",
  "too_many_searches",
  "scan_limit_reached",
  "scan_busy",
  "scan_credit_empty",
  "condition_required",
] as const;

const ALIASES: Record<string, string> = {
  age_not_confirmed: "age_required",
  terms_not_accepted: "terms_required",
  onboarding_required: "profile_incomplete",
};

/**
 * Neue Karten anlegen: "rate_limited" heißt hier nicht „kurz warten“. Die Datenbank zählt über 24 Stunden
 * (30 neue Inserate bzw. 500 Karten insgesamt, siehe listings_before_insert).
 */
export function mapListingInsertError(error: DbError, target: "market" | "collection"): string {
  const code = mapDbError(error);
  if (code !== "rate_limited") return code;
  return target === "market" ? "listing_limit_market" : "listing_limit_collection";
}

/** Übersetzt Fehler aus Postgres/PostgREST in Fehlercodes der Oberfläche (messages/*.json → Errors). */
export function mapDbError(error: DbError): string {
  const text = `${error.message ?? ""} ${error.details ?? ""}`;
  if (error.code === "23505" && text.includes("nickname")) return "nickname_taken";
  for (const [raw, mapped] of Object.entries(ALIASES)) if (text.includes(raw)) return mapped;
  for (const known of KNOWN) if (text.includes(known)) return known;
  if (error.code === "23514" && text.includes("nickname")) return "invalid_nickname";
  if (error.code === "23514" && text.includes("website")) return "invalid_website";
  if (error.code === "23514" && text.includes("instagram")) return "invalid_instagram";
  if (error.code === "23514" && text.includes("listings_handover")) return "handover_required";
  if (error.code === "23514" && text.includes("listings_price")) return "invalid_price";
  if (error.code === "23514" && text.includes("listings_title")) return "title_short";
  if (error.code === "23514" && (text.includes("messages_body") || text.includes("messages_content"))) return "message_invalid";
  if (error.code === "23514") return "too_long";
  if (error.code === "42501") return "forbidden";
  console.error("Unerwarteter Datenbankfehler", error.code, error.message);
  return "generic";
}
