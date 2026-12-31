import type { ScanTiming } from "@/lib/actions/cards";
import { CONDITIONS } from "@/lib/marketplace";
import type { CardReading, ScanHit } from "@/lib/card-scan";
import type { Slab } from "@/lib/slab";

/** Tempo-Messung je Karte in ms (Scan-Modus) */
export type ItemTiming = {
  /** Fotos machen, schärfstes wählen, verpacken */
  shot: number;
  /** In der Warteschlange gewartet (andere Karten wurden noch erkannt) */
  wait: number;
  /** Anfrage an den Server samt Hochladen */
  request: number;
  /** Schritte auf dem Server */
  server: ScanTiming | null;
};

/** Eine gescannte Karte im Stapel (bis sie gespeichert wird) */
export type ScanItem = {
  /** Eigene Kennung im Stapel */
  key: string;
  /** Kleines Foto vom Scan (Daten-Adresse, damit es ein Neuladen der Seite übersteht) */
  thumb: string | null;
  reading: CardReading | null;
  /** Gefundene Karten, die beste zuerst */
  hits: ScanHit[];
  /** Gewählte Karte (Index in hits), -1 = keine */
  picked: number;
  sure: boolean;
  language: string | null;
  variant: string | null;
  condition: string | null;
  quantity: number;
  /** Fach im Binder (Binder-Seite) */
  pocket: number | null;
  /** Kennung des gespeicherten Fotos (nur wenn das Mitglied dem Lernen aus Fotos zugestimmt hat) */
  learn?: string;
  /** Bewertete Karte im Halter: Angaben vom Etikett oder von Hand (nur Preis-Check) */
  slab?: Slab;
  /** Tempo-Messung (nur Scan-Modus mit Kamera) */
  timing?: ItemTiming;
};

export type ScanStack = {
  /** cards: Karten laufend scannen, page: Binder-Seite, price: nur Preise nachschauen (Preis-Check) */
  mode: "cards" | "page" | "price";
  binder: string | null;
  items: ScanItem[];
};

export const STACK_KEY = "tracacon-scan-stack-v1";
/** Der Preis-Check hat einen eigenen Stapel: Ein schneller Preis-Check soll keine ungespeicherten Scans verdrängen */
export const PRICE_STACK_KEY = "tracacon-price-stack-v1";

/** Sprachen zur schnellen Auswahl */
export const QUICK_LANGUAGES = ["de", "en", "ja", "ko", "zh"] as const;
/** Varianten zur schnellen Auswahl */
export const QUICK_VARIANTS = ["normal", "reverse_holo", "holo"] as const;

const keyOf = (mode: ScanStack["mode"]) => (mode === "price" ? PRICE_STACK_KEY : STACK_KEY);

export function loadStack(mode: ScanStack["mode"] = "cards"): ScanStack | null {
  try {
    const raw = sessionStorage.getItem(keyOf(mode));
    const s = raw ? (JSON.parse(raw) as ScanStack) : null;
    return s && Array.isArray(s.items) ? s : null;
  } catch {
    return null;
  }
}

/** Stapel merken (übersteht ein Neuladen der Seite); leer oder null löscht ihn */
export function saveStack(s: ScanStack | null, mode: ScanStack["mode"] = s?.mode ?? "cards") {
  try {
    if (!s || s.items.length === 0) sessionStorage.removeItem(keyOf(mode));
    else sessionStorage.setItem(keyOf(mode), JSON.stringify(s));
  } catch {
    // Speicher voll: Stapel bleibt nur bis zum Neuladen erhalten
  }
}

const CONDITION_KEY = "tracacon-scan-condition-v1";

/** Zuletzt „für alle“ gewählter Zustand (nur auf diesem Gerät), damit man ihn nicht bei jedem Stapel neu wählen muss */
export function lastCondition(): string | null {
  try {
    const c = localStorage.getItem(CONDITION_KEY);
    return c && (CONDITIONS as readonly string[]).includes(c) ? c : null;
  } catch {
    return null;
  }
}

export function rememberCondition(condition: string) {
  try {
    localStorage.setItem(CONDITION_KEY, condition);
  } catch {
    // Kein Speicher: dann eben jedes Mal neu wählen
  }
}
