import "server-only";
import { matchReading, type ScanMatch } from "@/lib/card-scan";
import { psaSlab } from "@/lib/psa-cert";
import { applyLabel, hitsForCert, type Slab, type SlabCompany } from "@/lib/slab";
import type { SlabMarketAnswer } from "@/lib/slab-market";
import { slabMarket } from "@/lib/slab-sales";

export type SlabLookup = { slab: Slab | null; hits: ScanMatch["hits"]; sales: SlabMarketAnswer | null };

/** Angaben vom Etikett so, wie die Kartensuche sie braucht */
export const slabReading = (s: Slab) => ({ name: s.name, name_en: s.name, language: s.language as ScanMatch["reading"]["language"], number: s.number });

/**
 * QR-Code auf der Rückseite: Karte, Note und POP-Zahl zur Nummer nachschlagen, ohne Scan. Erst PSA selbst (kostenlos),
 * sonst der Anbieter der Verkäufe; dessen Antwort geht gleich mit, damit sie nicht zweimal zählt.
 */
export async function lookUpSlab(company: SlabCompany, cert: string): Promise<SlabLookup> {
  const known = company === "PSA" ? await psaSlab(cert) : null;
  const sales = known ? null : await slabMarket(company, cert);
  const slab = known ?? sales?.market.slab ?? null;
  if (!slab) return { slab, hits: [], sales };
  const onepiece = /^(OP|ST|EB|PRB)\d{2}-/.test(slab.number ?? "");
  const found = onepiece ? null : await matchReading({ ...slabReading(slab), set_code: null }).catch(() => null);
  // Wie beim Etikett: PSA nennt eine Sprache nur bei nicht englischen Karten
  return { slab: company === "PSA" ? { ...slab, language: slab.language ?? "en" } : slab, hits: found ? hitsForCert(applyLabel(found, slab).hits, slab) : [], sales };
}
