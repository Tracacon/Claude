// Sammeldatei supabase/nachholen/messepass-komplett.sql: holt die drei Messepass-Dateien nach, auch wenn alle späteren
// Dateien schon liefen. Das Händlerportal fehlt hier absichtlich, wie in der echten Datenbank.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createDb } from "./helpers";

const read = (path: string) => readFileSync(new URL(`../../supabase/${path}`, import.meta.url), "utf8");
const bundle = read("nachholen/messepass-komplett.sql");
const files = [...bundle.matchAll(/^-- ===== (.+\.sql) =====$/gm)].map((m) => m[1]);
const portal = "20261220120000_haendlerportal.sql";
type Db = Awaited<ReturnType<typeof createDb>>["db"];

/** Der ganze öffentliche Bereich, nicht nur der Messepass: Es darf auch sonst nichts zurückgedreht werden */
async function shape(db: Db) {
  const rows = async (sql: string) => (await db.query<{ x: string }>(sql)).rows.map((r) => r.x).sort();
  return {
    functions: await rows("select pg_get_functiondef(oid)||coalesce((select string_agg(a::text,',' order by a::text) from unnest(proacl) a),'-') x from pg_proc where pronamespace='public'::regnamespace and prokind='f'"),
    columns: await rows("select table_name||'.'||column_name||' '||data_type||' '||is_nullable||coalesce(column_default,'') x from information_schema.columns where table_schema='public'"),
    constraints: await rows("select conrelid::regclass||' '||conname||' '||pg_get_constraintdef(oid) x from pg_constraint where connamespace='public'::regnamespace"),
    triggers: await rows("select pg_get_triggerdef(oid) x from pg_trigger where not tgisinternal"),
    tables: await rows("select relname||relrowsecurity||coalesce(relacl::text,'') x from pg_class where relkind in ('r','v') and relnamespace='public'::regnamespace"),
    policies: await rows("select tablename||policyname||cmd||roles::text||coalesce(qual,'')||coalesce(with_check,'') x from pg_policies where schemaname='public'"),
    indexes: await rows("select indexdef x from pg_indexes where schemaname='public'"),
  };
}

it("enthält die Dateien wortgleich", () => {
  expect(files).toHaveLength(3);
  for (const file of files) expect(bundle).toContain(read(`migrations/${file}`).trimEnd());
});

it("holt jeden Zwischenstand nach, lässt Lose und Preise unverändert und macht nichts öffentlich", async () => {
  const full = await shape((await createDb([portal])).db);
  for (let done = 0; done <= files.length; done++) {
    const { db } = await createDb([...files.slice(done), portal]);
    await db.exec(`
      insert into public.event_pass_rounds(event_slug,bucket,opens_at,cutoff_at,starts_at,ends_at) values
        ('das-k','early',now()-interval '1 hour',now()+interval '1 hour',now()+interval '2 hours',now()+interval '3 hours'),
        ('das-k','late',now()+interval '3 hours',now()+interval '4 hours',now()+interval '5 hours',now()+interval '6 hours');
      insert into public.event_pass_prizes(id,round_id,name) select gen_random_uuid(),id,'Display' from public.event_pass_rounds;
      select public.event_pass_register(id, repeat('a',64)) from public.event_pass_rounds where bucket='early';`);
    const data = async () => ({
      rounds: (await db.query("select * from public.event_pass_rounds order by bucket")).rows,
      prizes: (await db.query("select * from public.event_pass_prizes order by id")).rows,
      tickets: (await db.query("select id,round_id,event_slug,browser_hash,number,created_at from public.event_pass_tickets")).rows,
    });
    const before = await data();
    expect(before.tickets).toHaveLength(1);
    for (const run of [1, 2]) {
      await db.exec(bundle);
      expect(await shape(db), `Stand ${done}, Lauf ${run}`).toEqual(full);
    }
    expect(await data()).toEqual(before);
    expect((await db.query("select live, source_event_id from public.event_pass_ops")).rows).toEqual([{ live: false, source_event_id: null }]);
    expect((await db.query<{ datei: string }>(read("pruefen/fehlende-teile.sql"))).rows.map((r) => r.datei)).toEqual([expect.stringContaining("20261220120000")]);
    await db.close();
  }
}, 120_000);
