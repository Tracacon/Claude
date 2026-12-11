/**
 * Der Scanner lernt aus bestätigten Fotos der Mitglieder (Migration 20261211190000_scan_lernfotos.sql).
 *
 * Hier stehen die Regeln, welche Fotos in den Kartenkatalog kommen. Sie gelten für den nächtlichen Ablauf
 * (scripts/scan-lernen) und sind in tests/unit/scan-lernen.test.ts geprüft.
 *
 * Grundsatz: Ein Foto kommt nur in den Katalog, wenn außer dem Mitglied noch etwas anderes dieselbe Karte sagt.
 * Sonst lernt der Scanner Fehler (vertippt, falsche Karte gewählt, absichtlich Unsinn).
 */

/** Höchstens so viele gelernte Fotos je Karte (mehr bringt kaum etwas und verdrängt andere Karten aus den Kandidaten) */
export const MAX_PER_CARD = 3;
/** Nicht bestätigte Fotos (Karte nicht in die Sammlung gelegt) werden nach so vielen Tagen gelöscht */
export const UNCONFIRMED_DAYS = 3;
/**
 * Bestätigte, aber (noch) nicht verlässliche Fotos warten so lange (ab der Aufnahme) auf eine zweite Bestätigung.
 * 13 statt 14, weil der Ablauf nur einmal pro Nacht läuft: So ist jedes Foto nach spätestens 14 Tagen gelöscht
 * (so steht es in der Datenschutzerklärung).
 */
export const UNRELIABLE_DAYS = 13;
/** Ohne zweites Verfahren braucht eine Karte Bestätigungen von so vielen verschiedenen Mitgliedern */
export const MIN_CONFIRMERS = 2;

/** Kennung eines gelernten Fotos im Kartenkatalog (Cloudflare Vectorize, höchstens 64 Zeichen) */
export const learningVectorId = (photoId: string) => `lern:${photoId}`;
export const isLearningVectorId = (id: string) => id.startsWith("lern:");

/** Eine Zeile aus scan_learning_job() */
export type LearningRow = {
  id: string;
  user_id: string | null;
  created_at: string;
  photo: string | null;
  image_cards: string[];
  image_sure: boolean;
  reading_card: string | null;
  card_id: string | null;
  card_lang: string | null;
  confirmed_at: string | null;
  status: "neu" | "gelernt" | "entfernen";
  vector_id: string | null;
  /** Zustimmung des Mitglieds liegt (noch) vor */
  allowed: boolean;
};

export type LearningReason =
  | "widerrufen"
  | "nicht-bestaetigt"
  | "nicht-noetig"
  | "nicht-verlaesslich"
  | "genug-fotos";

export type LearningPlan = {
  /** In den Katalog aufnehmen */
  learn: LearningRow[];
  /** Foto (und Katalogeintrag, falls vorhanden) löschen, danach den Eintrag */
  remove: { row: LearningRow; reason: LearningReason }[];
};

const DAY = 24 * 60 * 60 * 1000;

/** Bestätigt das, was der Scanner selbst gesehen hat, die Karte des Mitglieds? */
export function machineAgrees(row: Pick<LearningRow, "card_id" | "image_cards" | "reading_card">): boolean {
  if (!row.card_id) return false;
  // KI-Lesung (Name, Kürzel, Nummer) kam unabhängig vom Bild auf dieselbe Karte
  if (row.reading_card === row.card_id) return true;
  // Bildvergleich hatte die Karte vorn (nur unsicher)
  return row.image_cards[0] === row.card_id;
}

/**
 * Was passiert mit welchem Foto?
 * - Widerruf, Konto gelöscht oder Zustimmung zurückgenommen → alles löschen
 * - nicht bestätigt nach 3 Tagen → löschen
 * - Bildvergleich war schon sicher und richtig → nichts zu lernen, löschen
 * - verlässlich (KI-Lesung oder Bildvergleich sagt dieselbe Karte, oder die Karte steht unter den Bild-Kandidaten
 *   und mindestens 2 verschiedene Mitglieder haben sie bestätigt) → lernen, höchstens 3 Fotos je Karte
 * - sonst bis 13 Tage nach der Aufnahme warten, dann löschen (spätestens nach 14 Tagen ist jedes Foto weg)
 */
export function planLearning(rows: readonly LearningRow[], now: Date): LearningPlan {
  const plan: LearningPlan = { learn: [], remove: [] };
  const age = (iso: string) => now.getTime() - new Date(iso).getTime();

  // Verschiedene Mitglieder je Karte (nur Fotos mit gültiger Zustimmung) und schon gelernte Fotos je Karte
  const confirmers = new Map<string, Set<string>>();
  const learned = new Map<string, number>();
  for (const r of rows) {
    if (!r.card_id || !r.user_id || !r.allowed || r.status === "entfernen") continue;
    if (r.status === "gelernt") learned.set(r.card_id, (learned.get(r.card_id) ?? 0) + 1);
    (confirmers.get(r.card_id) ?? confirmers.set(r.card_id, new Set()).get(r.card_id)!).add(r.user_id);
  }

  // Ältere Fotos zuerst, damit die Reihenfolge der Aufnahme fest ist
  const sorted = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const r of sorted) {
    if (r.status === "entfernen" || !r.user_id || !r.allowed) {
      plan.remove.push({ row: r, reason: "widerrufen" });
      continue;
    }
    if (r.status !== "neu") continue;
    if (!r.card_id) {
      if (age(r.created_at) > UNCONFIRMED_DAYS * DAY) plan.remove.push({ row: r, reason: "nicht-bestaetigt" });
      continue;
    }
    if (r.image_sure && r.image_cards[0] === r.card_id) {
      plan.remove.push({ row: r, reason: "nicht-noetig" });
      continue;
    }
    const sure =
      machineAgrees(r) || (r.image_cards.includes(r.card_id) && (confirmers.get(r.card_id)?.size ?? 0) >= MIN_CONFIRMERS);
    if (!sure) {
      if (age(r.created_at) > UNRELIABLE_DAYS * DAY) plan.remove.push({ row: r, reason: "nicht-verlaesslich" });
      continue;
    }
    const count = learned.get(r.card_id) ?? 0;
    if (count >= MAX_PER_CARD) {
      plan.remove.push({ row: r, reason: "genug-fotos" });
      continue;
    }
    learned.set(r.card_id, count + 1);
    plan.learn.push(r);
  }
  return plan;
}
