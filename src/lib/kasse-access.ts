/** Zugang zur echten Tageskasse: admin und unlocked dürfen verkaufen, approved heißt „Einmal-Passwort eingeben“ */
export type KasseAccessState = "admin" | "unlocked" | "approved" | "pending" | "denied" | "none";
export type KasseAccess = { state: KasseAccessState; requestedAt?: string; decidedAt?: string | null; codeUntil?: string | null };
