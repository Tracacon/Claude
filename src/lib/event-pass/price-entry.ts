import "server-only";
import { cookies } from "next/headers";

const SCANNER_RETURN = "tc_preis_nach_login";
export const FLYER_PRICE_ROUTE = "/messepass/preis";
export const FLYER_PRICE_DESTINATION = "/scannen?modus=preis";

export async function rememberFlyerPriceCheck() {
  const store = await cookies();
  store.set(SCANNER_RETURN, "1", {
    path: "/", httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", maxAge: 30 * 60,
  });
}

/** A pending price return is used only to rebuild a fixed public entry point.
 * The actual marker is consumed after successful profile/login as before.
 */
export async function hasPendingFlyerPriceCheck() {
  return (await cookies()).get(SCANNER_RETURN)?.value === "1";
}

/** Nur ein festes Ziel, nie eine Adresse aus dem Login-Formular. */
export async function takeFlyerPriceCheck() {
  const store = await cookies();
  const marker = store.get(SCANNER_RETURN)?.value;
  if (marker !== "1") return null;
  store.delete(SCANNER_RETURN);
  return FLYER_PRICE_DESTINATION;
}
