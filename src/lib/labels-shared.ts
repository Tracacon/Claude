/** Code eines Etiketts im QR-Link /e/<code> (wird in der Datenbank erzeugt) */
export const LABEL_CODE_PATTERN = /^[a-z0-9]{12}$/;

const LABEL_PATH = /^\/(?:(?:de|en)\/)?e\/([a-z0-9]{12})\/?$/i;
const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, "");

/**
 * Inhalt eines QR-Codes aus der Kamera: Code eines Etiketts, aber nur, wenn der Link zu dieser App gehört
 * (gleiche Adresse wie die geöffnete App). Fremde Links → null, sie werden nie geöffnet.
 */
export function labelCodeFromQr(text: string, appHost: string): string | null {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || bareHost(url.host) !== bareHost(appHost)) return null;
  const m = LABEL_PATH.exec(url.pathname);
  return m ? m[1].toLowerCase() : null;
}

/**
 * Etikettenformate. Maße in Millimetern.
 * sheet: A4-Bogen mit cols × rows Etiketten, Rand oben/links bis zum ersten Etikett.
 * roll: Etikettendrucker, ein Etikett je Seite.
 */
export type LabelFormat =
  | { key: string; type: "sheet"; w: number; h: number; cols: number; rows: number; top: number; left: number }
  | { key: string; type: "roll"; w: number; h: number };

export const LABEL_FORMATS: readonly LabelFormat[] = [
  { key: "a4_70x36", type: "sheet", w: 70, h: 36, cols: 3, rows: 8, top: 4.5, left: 0 },
  { key: "a4_48x25", type: "sheet", w: 48.5, h: 25.4, cols: 4, rows: 10, top: 21.5, left: 8 },
  { key: "roll_57x32", type: "roll", w: 57, h: 32 },
  { key: "roll_62x29", type: "roll", w: 62, h: 29 },
  { key: "roll_50x30", type: "roll", w: 50, h: 30 },
  { key: "roll_40x30", type: "roll", w: 40, h: 30 },
];
/** Grenzen für ein eigenes Maß am Etikettendrucker */
export const CUSTOM_LABEL = { minW: 25, maxW: 110, minH: 15, maxH: 110 } as const;

export const SALE_OUTCOMES = ["sold", "traded"] as const;
export type SaleOutcome = (typeof SALE_OUTCOMES)[number];

export type LabelItem = {
  id: string;
  title: string;
  tcg: string;
  kind: string;
  offer: string;
  price_cents: number | null;
  quantity: number;
  created_at: string;
  code: string | null;
  cover_photo_id: string | null;
};

export type LabelLookup =
  | { mine: false; listing_id: string | null }
  | {
      mine: true;
      listing_id: string;
      title: string;
      tcg: string;
      kind: string;
      offer: string;
      price_cents: number | null;
      quantity: number;
      status: string;
      cover_photo_id: string | null;
    };

export type Sale = {
  id: string;
  title: string;
  tcg: string;
  kind: string;
  outcome: SaleOutcome;
  quantity: number;
  list_price_cents: number | null;
  price_cents: number | null;
  sold_at: string;
  event_id: string | null;
  event: string | null;
  listing_exists: boolean;
};

/** Verkaufsliste nach Messe bzw. Tag gruppiert, mit Summe der eingetragenen Beträge */
export function groupSales(sales: Sale[], dayOf: (iso: string) => string) {
  const groups: { key: string; event: string | null; day: string; sales: Sale[]; total: number; count: number; open: number }[] = [];
  for (const s of sales) {
    const day = dayOf(s.sold_at);
    const key = s.event_id ?? `tag:${day}`;
    let g = groups.find((x) => x.key === key);
    if (!g) {
      g = { key, event: s.event, day, sales: [], total: 0, count: 0, open: 0 };
      groups.push(g);
    }
    g.sales.push(s);
    g.total += s.price_cents ?? 0;
    g.count += s.quantity;
    if (s.price_cents === null) g.open += 1;
  }
  return groups;
}
