// Lesefunktion für die Scanner-Messung (Migration 20261209120000): nur der Server-Schlüssel
import { describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

describe("Scanner-Messung liest Rückmeldungen", () => {
  it("nur service_role, nur Einträge mit Foto, neueste zuerst", async () => {
    const t = await createDb();
    const user = uid(440);
    await t.member(user, "Tess");
    await t.db.query(
      "insert into public.scan_feedback (user_id, game, shown, photo, truth) values ($1, 'pokemon', '{}', 'a_karte.jpg', 'tcgdex:swsh1-1'), ($1, 'pokemon', '{}', null, null), ($1, 'pokemon', '{}', 'b_karte.jpg', null)",
      [user],
    );
    await expect(t.as(user, "select * from public.scan_feedback_for_measurement(10)")).rejects.toThrow(/permission denied/);
    await t.db.exec("set role service_role");
    try {
      const rows = (await t.db.query<{ photo: string; truth: string | null }>("select photo, truth from public.scan_feedback_for_measurement(10)")).rows;
      expect(rows).toEqual([{ photo: "b_karte.jpg", truth: null }, { photo: "a_karte.jpg", truth: "tcgdex:swsh1-1" }]);
    } finally {
      await t.db.exec("reset role");
    }
  });
});
