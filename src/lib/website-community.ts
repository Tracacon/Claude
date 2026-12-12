import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Null, solange die zugehörige Datenbank-Erweiterung noch nicht eingespielt ist. */
export async function getWebsiteSignupChoice(): Promise<boolean | null> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("my_website_signup");
  return typeof data === "boolean" ? data : null;
}
