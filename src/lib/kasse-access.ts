/** Zugang zur echten Tageskasse: admin und unlocked dürfen verkaufen, pending wartet auf die Bestätigung eines Admins */
export type KasseAccessState = "admin" | "unlocked" | "pending" | "denied" | "none";
export type KasseAccess = { state: KasseAccessState; requestedAt?: string; decidedAt?: string | null };
