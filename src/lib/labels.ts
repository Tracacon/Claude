import "server-only";
import { headers } from "next/headers";
import { LABEL_CODE_PATTERN, type LabelItem, type LabelLookup, type Sale } from "@/lib/labels-shared";
import { createClient } from "@/lib/supabase/server";

/** Eigene Inserate für die Etiketten-Seite. null = kein Händler (und nicht im Team). */
export async function getLabelItems(): Promise<LabelItem[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_label_items");
  if (error) {
    console.error("my_label_items", error.message);
    return null;
  }
  return (data as LabelItem[] | null) ?? null;
}

/** Etikett nachschlagen. null = Code unbekannt. */
export async function lookupLabel(code: string): Promise<LabelLookup | null> {
  if (!LABEL_CODE_PATTERN.test(code)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("label_lookup", { p_code: code });
  if (error) {
    console.error("label_lookup", error.message);
    return null;
  }
  return (data as LabelLookup | null) ?? null;
}

export async function getMySales(): Promise<Sale[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_sales", { p_limit: 2000 });
  if (error) {
    console.error("my_sales", error.message);
    return [];
  }
  return (data as Sale[] | null) ?? [];
}

/** Adresse der App, unter der die Seite aufgerufen wurde (steht im QR-Code der Etiketten) */
export async function appOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}
