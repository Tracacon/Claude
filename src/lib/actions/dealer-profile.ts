"use server";

import { myPortal } from "@/lib/dealer-portal-server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { UUID_PATTERN } from "@/lib/marketplace";
import { DEALER_LOGO_BUCKET } from "@/lib/dealer-challenge";
import { getDealerShop } from "@/lib/profiles";
import { createClient } from "@/lib/supabase/server";

const SHOP_ERRORS = ["not_dealer", "name", "about", "link", "logo", "note", "city", "address", "bill_missing", "bill_long", "about_required", "logo_required"] as const;
export type ShopError = (typeof SHOP_ERRORS)[number] | "generic";
export type ShopState = { ok?: boolean; error?: ShopError };

const text = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const list = (fd: FormData, k: string) => fd.getAll(k).map(String).slice(0, 20);
const known = (v: unknown): ShopError => ((SHOP_ERRORS as readonly string[]).includes(String(v)) ? (v as ShopError) : "generic");

/** Link aus dem Formular: „instagram.com/shop“ wird zu „https://instagram.com/shop“ */
function link(raw: string) {
  if (!raw) return "";
  return /^https?:\/\//i.test(raw) ? raw.replace(/^http:\/\//i, "https://") : `https://${raw}`;
}

/** Händler speichert Shop-Name, Beschreibung, Link, Sortiment und (schon hochgeladenes) Logo */
export async function saveDealerProfile(_prev: ShopState, fd: FormData): Promise<ShopState> {
  const me = await requireProfile();
  const linked = await myPortal();
  if (linked === null || linked.length) return { error: "generic" };
  const logo = text(fd, "logo");
  if (logo && !UUID_PATTERN.test(logo)) return { error: "logo" };
  const removeLogo = fd.get("remove_logo") === "1" && !logo;
  const supabase = await createClient();
  const before = await getDealerShop(me.id);
  // Pflicht: Logo (neu oder schon vorhanden), „Das bringe ich mit“ und die Rechnungsangaben (USt-IdNr. freiwillig)
  if (!logo && (removeLogo || !before?.logo)) return { error: "logo_required" };
  if (!text(fd, "about")) return { error: "about_required" };
  const bill = ["bill_name", "bill_street", "bill_zip", "bill_city", "bill_country", "phone"].map((k) => text(fd, k));
  if (bill.some((v) => !v)) return { error: "bill_missing" };
  const { data, error } = await supabase.rpc("dealer_profile_save", {
    p_shop_name: text(fd, "shop_name").slice(0, 60),
    p_about: text(fd, "about").slice(0, 300),
    p_link: link(text(fd, "link")).slice(0, 200),
    p_tcgs: list(fd, "tcgs"),
    p_products: list(fd, "products"),
    p_logo: logo || null,
    p_remove_logo: removeLogo,
  });
  if (error) {
    console.error("dealer_profile_save", error.message);
    return { error: "generic" };
  }
  if (data !== "ok") return { error: known(data) };
  // Ort und Shop-Adresse (freiwillig). Fehlt die Funktion noch in der Datenbank, bleibt der Rest gespeichert.
  if (fd.has("city") || fd.has("address")) {
    const place = await supabase.rpc("dealer_profile_place_save", {
      p_city: text(fd, "city").slice(0, 60),
      p_address: text(fd, "address").slice(0, 120),
    });
    if (place.error) console.error("dealer_profile_place_save", place.error.message);
    else if (place.data !== "ok") return { error: known(place.data) };
  }
  const billing = await supabase.rpc("dealer_profile_billing_save", {
    p_name: bill[0].slice(0, 100), p_street: bill[1].slice(0, 120), p_zip: bill[2].slice(0, 12), p_city: bill[3].slice(0, 60),
    p_country: bill[4].slice(0, 60), p_phone: bill[5].slice(0, 30), p_vat: text(fd, "vat_id").slice(0, 20),
  });
  if (billing.error) {
    console.error("dealer_profile_billing_save", billing.error.message);
    return { error: "generic" };
  }
  if (billing.data !== "ok") return { error: known(billing.data) };
  // Altes Logo aufräumen
  if (logo && before?.logo && before.logo !== `${me.id}/${logo}.jpg`) {
    await supabase.storage.from(DEALER_LOGO_BUCKET).remove([before.logo]);
  }
  revalidatePath("/[locale]/profil", "page");
  revalidatePath("/[locale]/u/[nickname]", "page");
  revalidatePath("/[locale]/termine/[id]", "page");
  return { ok: true };
}

/** Händler legt für eine eigene Messe fest, was er mitbringt */
export async function saveDealerEventOffer(_prev: ShopState, fd: FormData): Promise<ShopState> {
  await requireProfile();
  const event = text(fd, "event");
  if (!UUID_PATTERN.test(event)) return { error: "generic" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dealer_event_offer_save", {
    p_event: event,
    p_tcgs: list(fd, "tcgs"),
    p_products: list(fd, "products"),
    p_note: text(fd, "note").slice(0, 300),
  });
  if (error) {
    console.error("dealer_event_offer_save", error.message);
    return { error: "generic" };
  }
  if (data !== "ok") return { error: known(data) };
  revalidatePath("/[locale]/profil", "page");
  revalidatePath("/[locale]/u/[nickname]", "page");
  return { ok: true };
}
