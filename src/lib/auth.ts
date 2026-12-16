import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export type AppRole = "member" | "team" | "admin";

export type Profile = {
  id: string;
  nickname: string | null;
  city: string | null;
  bio: string | null;
  website: string | null;
  website2?: string | null;
  instagram: string | null;
  locale: "de" | "en";
  role: AppRole;
  avatar_id: string | null;
  profile_visibility: "public" | "followers";
  follow_approval: boolean;
  /** fehlen, solange die Datenbank-Erweiterung noch nicht eingespielt ist */
  show_online?: boolean;
  show_signup?: boolean;
  show_collection_value?: boolean;
  age_confirmed_at: string | null;
  terms_accepted_at: string | null;
  created_at: string;
  /** Team/Admin sieht die App gerade als Händler oder Besucher (role ist dann "member") */
  view?: ViewMode;
  /** Echte Rolle, solange eine andere Ansicht gewählt ist */
  real_role?: AppRole;
};

/** Ansicht wechseln (nur Team und Admins): Cookie, rein für die Oberfläche. Die Datenbank prüft weiter die echte Rolle. */
export const VIEW_COOKIE = "ansicht";
export type ViewMode = "haendler" | "besucher";
export const isViewMode = (v: unknown): v is ViewMode => v === "haendler" || v === "besucher";

export type SessionUser = { id: string; email: string | null };

/**
 * Datenzugriffsschicht: alle Seiten fragen die Anmeldung nur hier ab.
 * getClaims prüft die Signatur des Tokens; einem bloßen Cookie wird nicht vertraut.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  // Anmeldung gilt pro Anfrage: nie beim Bauen vorab rendern.
  await connection();
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  return { id: data.claims.sub, email: (data.claims.email as string | undefined) ?? null };
});

export const getMyProfile = cache(async (): Promise<Profile | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<Profile>();
  if (!data) return null;
  if (data.role !== "member") {
    const view = (await cookies()).get(VIEW_COOKIE)?.value;
    if (isViewMode(view)) return { ...data, role: "member", real_role: data.role, view };
  }
  return data;
});

async function go(href: string): Promise<never> {
  const locale = await getLocale();
  return redirect({ href, locale });
}

/** Angemeldet, Begrüßung darf noch offen sein. */
export async function requireUser() {
  const user = await getSessionUser();
  if (!user) return go("/anmelden");
  return user;
}

/** Angemeldet und Begrüßung abgeschlossen. */
export async function requireProfile() {
  await requireUser();
  const profile = await getMyProfile();
  if (!profile) return go("/anmelden");
  if (!profile.nickname) return go("/willkommen");
  return profile;
}

export async function requireRole(...roles: AppRole[]) {
  const profile = await requireProfile();
  if (!roles.includes(profile.role)) return go("/");
  return profile;
}

/**
 * Kartenscanner: für alle angemeldeten Mitglieder (Entscheidung Daniel, 11.12.2026), Mitglieder mit Scan-Guthaben
 * (Migration 20261211120000_scan_guthaben.sql). Team und Admins scannen ohne Guthaben.
 * Notschalter: Server-Variable SCANNER_FUER_ALLE=0 bei Cloudflare schließt den Scanner wieder für Mitglieder
 * (Team und Admins scannen weiter).
 */
/** Stand-Werkzeuge (Etiketten drucken, Verkauf scannen, Verkaufsliste): vorerst nur für das Team, für Händler ausgeblendet. Eingeschaltet für alle mit STAND_WERKZEUGE_FUER_ALLE=1. */
export function canUseStandTools(profile: Pick<Profile, "role" | "real_role"> | null | undefined) {
  if (!profile) return false;
  const role = profile.real_role ?? profile.role;
  return role === "team" || role === "admin" || process.env.STAND_WERKZEUGE_FUER_ALLE === "1";
}

export function canUseScanner(profile: Pick<Profile, "role"> | null | undefined) {
  if (!profile) return false;
  return profile.role === "team" || profile.role === "admin" || process.env.SCANNER_FUER_ALLE !== "0";
}

/** Scannt dieses Profil mit Guthaben (Mitglied) statt ohne (Team/Admin)? */
export function usesScanCredit(profile: Pick<Profile, "role"> | null | undefined) {
  return profile?.role === "member";
}
