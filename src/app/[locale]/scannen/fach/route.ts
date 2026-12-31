import { scanCard } from "@/lib/actions/cards";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
/** Wie bei den Server-Aktionen (bodySizeLimit in next.config.ts) */
const MAX_BYTES = 4 * 1024 * 1024;

/**
 * Ein Fach einer Binder-Seite erkennen. Gleiche Prüfung und Zählung wie scanCard, aber als eigene Adresse:
 * Server-Aktionen schickt Next.js immer nacheinander ab, hierüber laufen mehrere Fächer wirklich gleichzeitig.
 * Nur für angemeldete Mitglieder (kein Preis-Check, keine Gast- oder Messe-Scans).
 */
export async function POST(request: Request) {
  // Nur Anfragen von der eigenen Seite (Next.js prüft das bei Server-Aktionen von selbst, hier nicht)
  const origin = request.headers.get("Origin");
  const host = request.headers.get("X-Forwarded-Host") ?? request.headers.get("Host");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) return new Response(null, { status: 403, headers });
  const size = Number(request.headers.get("Content-Length"));
  if (!size) return new Response(null, { status: 411, headers });
  if (size > MAX_BYTES) return new Response(null, { status: 413, headers });
  const form = await request.formData().catch(() => null);
  if (!form) return new Response(null, { status: 400, headers });
  form.delete("modus");
  form.delete("messe");
  return Response.json(await scanCard(form), { headers });
}
