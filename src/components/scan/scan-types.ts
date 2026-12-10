import type { ScanTiming } from "@/lib/actions/cards";
import type { CardReading, ScanHit } from "@/lib/card-scan";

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
  /** Tempo-Messung (nur Scan-Modus mit Kamera) */
  timing?: ItemTiming;
};

export type ScanStack = {
  mode: "cards" | "page";
  binder: string | null;
  items: ScanItem[];
};

export const STACK_KEY = "tracacon-scan-stack-v1";

/** Sprachen zur schnellen Auswahl */
export const QUICK_LANGUAGES = ["de", "en", "ja", "ko", "zh"] as const;
/** Varianten zur schnellen Auswahl */
export const QUICK_VARIANTS = ["normal", "reverse_holo", "holo"] as const;

export function loadStack(): ScanStack | null {
  try {
    const raw = sessionStorage.getItem(STACK_KEY);
    const s = raw ? (JSON.parse(raw) as ScanStack) : null;
    return s && Array.isArray(s.items) ? s : null;
  } catch {
    return null;
  }
}

export function saveStack(s: ScanStack | null) {
  try {
    if (!s || s.items.length === 0) sessionStorage.removeItem(STACK_KEY);
    else sessionStorage.setItem(STACK_KEY, JSON.stringify(s));
  } catch {
    // Speicher voll: Stapel bleibt nur bis zum Neuladen erhalten
  }
}
