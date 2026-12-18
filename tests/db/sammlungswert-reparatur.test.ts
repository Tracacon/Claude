import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

const repair = readFileSync("supabase/rollout/20261222110000_sammlungswert_stueckpreis_reparatur.sql", "utf8");
const vals = "public.get_collection_valuation_data(text)";
const snapshot = "public.capture_my_collection_value_snapshot()";
const scans = "public._scan_credit_refresh(uuid)";

describe("Gezielte Reparatur nach der kombinierten Stückpreis-SQL", () => {
  it("restores only valuation, preserves data and 50 dealer scans and is repeatable", async () => {
    const t = await createDb();
    try {
      const defs = async (sig: string) => (await t.db.query<{ def: string; rights: string; owner: string }>(
        "select pg_get_functiondef(oid) def, proacl::text rights, proowner::text owner from pg_proc where oid = $1::regprocedure", [sig],
      )).rows[0];
      // When run after the scan-only split, recreate exactly the two #285 substitutions.
      for (const sig of [vals, snapshot]) {
        const original = (await defs(sig)).def;
        const changed = original
          .replace("then l.price_cents::bigint\n", "then l.price_cents::bigint * greatest(coalesce(l.quantity, 1), 1)\n")
          .replace("md5(coalesce(string_agg(basis_entry, E'\\n' order by id), ''))",
            "md5('preis-pro-stueck-v1' || E'\\n' || coalesce(string_agg(basis_entry, E'\\n' order by id), ''))");
        await t.db.exec(changed);
      }
      const user = uid(941);
      await t.member(user, "RepairFixture");
      await t.db.query(
        "insert into public.collection_value_history (user_id, day, total_cents, valued_count, card_count, basis_hash) values ($1, current_date - 1, 1500, 3, 3, 'historic-test')",
        [user],
      );
      const history = () => t.db.query("select * from public.collection_value_history where user_id = $1", [user]);
      const originalHistory = (await history()).rows;
      const before = await Promise.all([defs(vals), defs(snapshot), defs(scans)]);
      expect(before[0].def).toContain("l.price_cents::bigint * greatest");
      expect(before[1].def).toContain("preis-pro-stueck-v1");
      expect(before[2].def).toMatch(/'dealer_event',[^\n]+, 50/);

      await t.db.exec(repair);
      const after = await Promise.all([defs(vals), defs(snapshot), defs(scans)]);
      expect(after[0].def).toContain("then l.price_cents::bigint\n");
      expect(after[0].def).not.toContain("l.price_cents::bigint * greatest");
      expect(after[1].def).toContain("then l.price_cents::bigint\n");
      expect(after[1].def).not.toContain("preis-pro-stueck-v1");
      expect(after.map(x => [x.rights, x.owner])).toEqual(before.map(x => [x.rights, x.owner]));
      expect(after[2]).toEqual(before[2]);
      expect((await history()).rows).toEqual(originalHistory);

      await t.db.exec(repair);
      expect(await Promise.all([defs(vals), defs(snapshot), defs(scans)])).toEqual(after);

      // Unknown function basis aborts the transaction, including any earlier repair in it.
      await t.db.exec(before[0].def);
      await t.db.exec(after[1].def.replace("then l.price_cents::bigint\n", "then (l.price_cents + 1)::bigint\n"));
      await expect(t.db.exec(repair)).rejects.toThrow("unerwartete Preisberechnung");
      await t.db.exec("rollback");
      expect(await defs(vals)).toEqual(before[0]);
    } finally {
      await t.db.close();
    }
  });
});
