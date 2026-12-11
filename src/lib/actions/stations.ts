"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { UUID_PATTERN } from "@/lib/marketplace";
import { berlinLocalToIso } from "@/lib/stations-shared";
import { createClient } from "@/lib/supabase/server";

export type StationFormState = { ok?: boolean; error?: "name" | "times" | "golden" | "generic" };

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/** Team: neue Messe-Station (QR-Code) anlegen */
export async function createStation(_prev: StationFormState, fd: FormData): Promise<StationFormState> {
  await requireRole("team", "admin");
  const name = text(fd, "name");
  if (name.length < 1 || name.length > 60) return { error: "name" };
  const scans = Math.min(500, Math.max(0, Math.floor(Number(text(fd, "scans")) || 0)));
  const abzeichen = text(fd, "abzeichen").slice(0, 40) || null;
  const golden = fd.get("golden") === "on";
  const preis = text(fd, "preis").slice(0, 120) || null;
  if (golden && !preis) return { error: "golden" };
  const opens = berlinLocalToIso(text(fd, "opens"));
  const closes = berlinLocalToIso(text(fd, "closes"));
  if (opens === undefined || closes === undefined || (opens && closes && opens >= closes)) return { error: "times" };

  const supabase = await createClient();
  const { error } = await supabase.from("event_stations").insert({
    name,
    scans,
    stempel: fd.get("stempel") === "on",
    abzeichen,
    preis: golden ? preis : null,
    max_claims: golden ? 1 : null,
    opens_at: opens,
    closes_at: closes,
  });
  if (error) {
    console.error("createStation", error.message);
    return { error: "generic" };
  }
  revalidatePath("/[locale]/team/stationen", "page");
  return { ok: true };
}

/** Team: Station ein- oder ausschalten (ausgeschaltet = QR-Code wirkt nicht mehr) */
export async function setStationActive(fd: FormData) {
  await requireRole("team", "admin");
  const id = text(fd, "id");
  if (!UUID_PATTERN.test(id)) return;
  const supabase = await createClient();
  const { error } = await supabase.from("event_stations").update({ active: fd.get("active") === "1" }).eq("id", id);
  if (error) console.error("setStationActive", error.message);
  revalidatePath("/[locale]/team/stationen", "page");
}
