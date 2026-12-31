import { canUseScanner, getMyProfile } from "@/lib/auth";
import { cleanCert, SLAB_COMPANIES } from "@/lib/slab";
import { lookUpSlab } from "@/lib/slab-lookup";
import { slabMarket } from "@/lib/slab-sales";

/**
 * Angaben zur Nummer eines Slabs: ?firma=PSA&nummer=12345678 → letzte Verkäufe, mit &karte=1 auch Karte und Note.
 * Eigene Adresse statt Server-Aktion: Aktionen laufen nacheinander, eine langsame Antwort würde den nächsten Scan aufhalten.
 * Nur für angemeldete Mitglieder, damit das Kontingent nicht von außen aufgebraucht wird.
 */
export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const q = new URL(request.url).searchParams;
  const company = SLAB_COMPANIES.find((c) => c === q.get("firma"));
  const cert = cleanCert(q.get("nummer"));
  if (!company || !cert) return Response.json(null, { status: 400, headers });
  const profile = await getMyProfile();
  if (!profile?.nickname || !canUseScanner(profile)) return Response.json(null, { status: 401, headers });
  return Response.json(q.get("karte") ? await lookUpSlab(company, cert) : { sales: await slabMarket(company, cert) }, { headers });
}
