"use server";

import { RedirectType } from "next/navigation";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getMyProfile, isViewMode, VIEW_COOKIE } from "@/lib/auth";

/**
 * Team und Admins wechseln die Ansicht. Nur bestehende Admins dürfen zur Verwaltung.
 * Nur ein Cookie für die Oberfläche; Rechte in der Datenbank bleiben unverändert.
 */
export async function setViewMode(fd: FormData) {
  const me = await getMyProfile();
  const role = me?.real_role ?? me?.role;
  const locale = await getLocale();
  if (!me || (role !== "team" && role !== "admin")) return redirect({ href: "/", locale });
  const view = fd.get("view");
  // Die Schaltfläche ist nur Oberfläche; die echte Rolle wird auch hier geprüft.
  if (view === "admin" && role !== "admin") return redirect({ href: "/", locale });
  const jar = await cookies();
  if (isViewMode(view)) {
    jar.set(VIEW_COOKIE, view, { path: "/", httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 12 });
  } else {
    jar.delete(VIEW_COOKIE);
  }
  return redirect({ href: view === "admin" ? "/admin" : "/profil", locale }, RedirectType.replace);
}
