import "server-only";
import { isSupabaseConfigured } from "@/lib/env";

const productionOrigin = "https://tracacon-app.sm-f98.workers.dev";

export function googleAuthEnabled() {
  return process.env.TRACACON_GOOGLE_AUTH === "1" && isSupabaseConfigured();
}

/** Der OAuth-Rückweg wird nie aus Query-Parametern oder Forwarded-Headern übernommen. */
export function googleAuthOrigin() {
  const origin = new URL(process.env.TRACACON_AUTH_ORIGIN ?? productionOrigin);
  if (origin.protocol !== "https:" &&
      !(origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname))) {
    throw new Error("TRACACON_AUTH_ORIGIN muss HTTPS verwenden");
  }
  return origin.origin;
}

export function googleRedirect(location: string) {
  return new Response(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
