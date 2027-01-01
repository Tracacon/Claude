// Sammeldatei supabase/nachholen/tageskasse-komplett.sql: bringt jeden Zwischenstand auf den vollen Stand, ohne Daten zu ändern.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { createDb, uid } from "./helpers";

const read = (path: string) => readFileSync(new URL(`../../supabase/${path}`, import.meta.url), "utf8");
const bundle = read("nachholen/tageskasse-komplett.sql");
const files = [...bundle.matchAll(/^-- ===== (.+\.sql) =====$/gm)].map((m) => m[1]);
/** Späteres, das auf den Kassen-Tabellen aufsetzt: läuft wie in echt erst nach der Sammeldatei. */
const later = ["20261225200000_mitarbeiter_protokoll.sql", "20261225220000_einlass_ordnen.sql", "20261225230000_hallenzaehler_stationen.sql", "20261226090000_kasse_zugang.sql", "20261226120000_kasse_zugang_ohne_passwort.sql", "20261226140000_kasse_ohne_bar.sql", "20261229100000_belegungsmonitor_gast.sql", "20261231040000_einlass_admin_rpc.sql", "20270101000000_tageskasse_warteplatz.sql", "20270101010000_warteliste_monitor_uebergabe.sql", "20270101020000_einlass_warteliste_verknuepft.sql", "20270101030000_monitor_fernsteuerung.sql", "20270101040000_warteliste_teamfreigabe.sql", "20270101050000_belegung_scannerstand.sql", "20270101060000_belegung_warteliste.sql", "20270101080000_hallenzaehler_batch.sql", "20270101070000_late_access_16.sql"];
type Db = Awaited<ReturnType<typeof createDb>>["db"];

/** Alles, was die Dateien festlegen: Funktionen mit Rechten, Spalten, Bedingungen, Auslöser, Tabellenrechte */
async function shape(db: Db) {
  const rows = async (sql: string) => (await db.query<{ x: string }>(sql)).rows.map((r) => r.x).sort();
  return {
    functions: await rows("select pg_get_functiondef(p.oid)||coalesce((select string_agg(a::text,',' order by a::text) from unnest(p.proacl) a),'-') x from pg_proc p where pronamespace='public'::regnamespace and prokind='f' and (proname like 'pos\\_%' or proname like 'entry\\_%')"),
    columns: await rows("select table_name||'.'||column_name||' '||data_type||' '||is_nullable||coalesce(column_default,'') x from information_schema.columns where table_schema='public' and (table_name like 'pos\\_%' or table_name like 'entry\\_%')"),
    constraints: await rows("select conrelid::regclass||' '||conname||' '||pg_get_constraintdef(oid) x from pg_constraint where conrelid::regclass::text ~ '^(pos|entry)_'"),
    triggers: await rows("select pg_get_triggerdef(oid) x from pg_trigger where not tgisinternal and tgrelid::regclass::text ~ '^(pos|entry)_'"),
    tables: await rows("select relname||relrowsecurity||coalesce(relacl::text,'') x from pg_class where relkind='r' and relnamespace='public'::regnamespace and relname ~ '^(pos|entry)_'"),
    indexes: await rows("select indexdef x from pg_indexes where schemaname='public' and tablename ~ '^(pos|entry)_'"),
  };
}

it("enthält die Dateien wortgleich", () => {
  expect(files).toHaveLength(6);
  for (const file of files) expect(bundle).toContain(read(`migrations/${file}`).trimEnd());
});

it("bringt jeden Zwischenstand auf den vollen Stand und lässt Verkäufe, Nummern und Preise unverändert", async () => {
  const full = await shape((await createDb()).db);
  // done = so viele der sechs Dateien liefen schon
  for (let done = 0; done <= files.length; done++) {
    const t = await createDb([...files.slice(done), ...later]);
    const admin = uid(1), event = uid(2);
    const run = async (sql: string, args: unknown[]) => (await t.as<{ r: Record<string, unknown> }>(admin, `select public.${sql} as r`, args)).rows[0].r;
    if (done > 0) {
      await t.member(admin, "NachholAdmin");
      await t.db.query("update public.profiles set role='admin' where id=$1", [admin]);
      await t.db.query("insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values ($1,2,'Messe',now()-interval '1 hour',now()+interval '1 hour',true)", [event]);
      await run("pos_set_prices($1,$2::jsonb)", [event, JSON.stringify([{ key: "regular", label: "Regulär", from: "00:00", items: [{ key: "adult", label: "Erwachsene", age: "18+", cents: 1490 }] }])]);
      await run("pos_confirm_prices($1)", [event]);
      await run("pos_set_control($1,true)", [event]);
      for (const probe of [true, false]) {
        for (let i = 0; i < 2; i++) await run("pos_desk_action($1,$2,'issue',null,$3)", [event, probe, crypto.randomUUID()]);
        await run("pos_desk_action($1,$2,'open',null,null)", [event, probe]);
        await run("pos_desk_action($1,$2,'next',null,null)", [event, probe]);
        expect(await run("pos_sell($1,$2,$3,1,$4,'bar',null,'regular')", [event, probe, crypto.randomUUID(), JSON.stringify([{ key: "adult", qty: 1, cents: 1490 }])])).toHaveProperty("sale");
      }
    }
    const data = async () => {
      if (!done) return null;
      const result: Record<string, unknown> = {};
      for (const [table, cols] of [["pos_sales", "event_id,rehearsal,number,total_cents,queue_number,created_at,voided_at"], ["pos_sale_lines", "*"], ["pos_items", "*"], ["pos_tiers", "*"], ["pos_settings", "*"], ["pos_counters", "*"],
        ["entry_numbers", "event_id,rehearsal,desk,number,admitted,request_id"], ["entry_queues", "*"]]) {
        result[table] = (await t.db.query(`select ${cols} from public.${table} order by 1,2,3`)).rows;
      }
      return result;
    };
    const before = await data();
    await t.db.exec(bundle);
    for (const file of later) await t.db.exec(read(`migrations/${file}`));
    expect(await shape(t.db), `Stand ${done}`).toEqual(full);
    // Alte Sammeldatei nie allein nach neueren Rollen-/Wartelisten-Migrationen wiederholen:
    // sie enthält ältere Funktionsdefinitionen. Den vollständigen Nachholpfad erneut anwenden.
    await t.db.exec(bundle);
    for (const file of later) await t.db.exec(read(`migrations/${file}`));
    expect(await shape(t.db), `Stand ${done}, zweimal`).toEqual(full);
    expect(await data()).toEqual(before);
    expect((await t.db.query(read("pruefen/fehlende-teile.sql"))).rows).toEqual([]);
    await t.db.close();
  }
}, 120_000);
