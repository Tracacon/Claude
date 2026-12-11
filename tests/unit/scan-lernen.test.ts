// Regeln, welche Nutzerfotos der Scanner lernt (src/lib/scan-learning.ts)
import { describe, expect, it } from "vitest";
import { MAX_PER_CARD, learningVectorId, machineAgrees, planLearning, type LearningRow } from "@/lib/scan-learning";

const now = new Date("2026-12-20T04:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000).toISOString();
let n = 0;
const row = (over: Partial<LearningRow> = {}): LearningRow => ({
  id: `00000000-0000-0000-0000-${String(++n).padStart(12, "0")}`,
  user_id: "u1",
  created_at: daysAgo(1),
  photo: `u1/${n}.jpg`,
  image_cards: ["sv1-1", "sv1-2"],
  image_sure: false,
  reading_card: null,
  card_id: "sv1-1",
  card_lang: "de",
  confirmed_at: daysAgo(1),
  status: "neu",
  vector_id: null,
  allowed: true,
  ...over,
});
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
const reasonOf = (plan: ReturnType<typeof planLearning>, r: LearningRow) => plan.remove.find((x) => x.row.id === r.id)?.reason;

describe("Lernen aus Nutzerfotos", () => {
  it("Kennung im Katalog passt in die 64 Zeichen von Vectorize", () => {
    expect(learningVectorId("00000000-0000-0000-0000-000000000001").length).toBeLessThanOrEqual(64);
  });

  it("lernt, wenn KI-Lesung oder Bildvergleich dieselbe Karte sagen wie das Mitglied", () => {
    expect(machineAgrees({ card_id: "sv1-5", image_cards: ["sv1-1"], reading_card: "sv1-5" })).toBe(true);
    expect(machineAgrees({ card_id: "sv1-1", image_cards: ["sv1-1"], reading_card: null })).toBe(true);
    expect(machineAgrees({ card_id: "sv1-2", image_cards: ["sv1-1", "sv1-2"], reading_card: "sv1-9" })).toBe(false);
    const a = row();
    const b = row({ card_id: "sv1-5", reading_card: "sv1-5", image_cards: ["sv1-1"] });
    expect(ids(planLearning([a, b], now).learn)).toEqual([a.id, b.id]);
  });

  it("nur das Mitglied sagt die Karte: braucht ein zweites Mitglied und die Karte unter den Bild-Kandidaten", () => {
    const a = row({ card_id: "sv1-2" });
    expect(planLearning([a], now).learn).toEqual([]);
    expect(planLearning([a], now).remove).toEqual([]);
    const b = row({ user_id: "u2", card_id: "sv1-2" });
    expect(ids(planLearning([a, b], now).learn)).toEqual([a.id, b.id]);
    // Zweimal dasselbe Mitglied reicht nicht
    expect(planLearning([a, row({ card_id: "sv1-2" })], now).learn).toEqual([]);
    // Karte, die der Bildvergleich gar nicht gesehen hat: nie ohne Bestätigung der KI
    const c = row({ card_id: "xy-9" });
    const d = row({ user_id: "u2", card_id: "xy-9" });
    expect(planLearning([c, d], now).learn).toEqual([]);
  });

  it("löscht nicht bestätigte Fotos nach 3 Tagen und nicht verlässliche nach 13 Tagen", () => {
    const fresh = row({ card_id: null, confirmed_at: null, created_at: daysAgo(2) });
    const old = row({ card_id: null, confirmed_at: null, created_at: daysAgo(4) });
    const unsure = row({ card_id: "sv1-2", created_at: daysAgo(14) });
    const plan = planLearning([fresh, old, unsure], now);
    expect(reasonOf(plan, fresh)).toBeUndefined();
    expect(reasonOf(plan, old)).toBe("nicht-bestaetigt");
    expect(reasonOf(plan, unsure)).toBe("nicht-verlaesslich");
  });

  it("sicherer und richtiger Bildvergleich: nichts zu lernen", () => {
    const r = row({ image_sure: true });
    expect(reasonOf(planLearning([r], now), r)).toBe("nicht-noetig");
  });

  it(`höchstens ${MAX_PER_CARD} gelernte Fotos je Karte, die ältesten zuerst`, () => {
    const done = row({ status: "gelernt", photo: null, vector_id: "lern:x", created_at: daysAgo(5) });
    const rest = [3, 2, 1, 0.5].map((d) => row({ created_at: daysAgo(d) }));
    const plan = planLearning([...rest, done], now);
    expect(ids(plan.learn)).toEqual(ids(rest.slice(0, MAX_PER_CARD - 1)));
    expect(plan.remove.map((x) => x.reason)).toEqual(["genug-fotos", "genug-fotos"]);
  });

  it("Widerruf oder gelöschtes Konto: alles weg, auch schon Gelerntes", () => {
    const withdrawn = row({ status: "entfernen" });
    const learned = row({ status: "gelernt", photo: null, vector_id: "lern:1", allowed: false });
    const deleted = row({ user_id: null, allowed: false });
    const plan = planLearning([withdrawn, learned, deleted], now);
    expect(plan.learn).toEqual([]);
    expect(plan.remove.map((x) => x.reason)).toEqual(["widerrufen", "widerrufen", "widerrufen"]);
  });
});
