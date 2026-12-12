import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { uid } from "./helpers";

const sql = (file: string) => readFileSync(join(__dirname, "../../supabase/migrations", file), "utf8");
const repair = sql("20261217130000_einlass_tageskasse_reparatur.sql");
const prior = sql("20261217120000_einlass_tageskasse.sql");
const event = uid(2300);
const initialRequest = uid(2301);
const deskRequest = uid(2302);

it.each(["nur Grundmigration", "teilweise Tageskasse", "Tageskasse vollständig"])("repariert %s und ist wiederholbar", async (scenario) => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create table public.events(id uuid primary key,published boolean,starts_at timestamptz,ends_at timestamptz);
      create function public.is_team() returns boolean language sql stable as $$
        select coalesce(current_setting('app.team',true)='yes',false)
      $$;
      ${sql("20261217100000_einlass_warteschlange.sql")}`);
    await db.query("insert into public.events values ($1,true,now()-interval '1 hour',now()+interval '1 hour')", [event]);
    await db.query("insert into public.entry_queues(event_id,rehearsal,issued,called_through,last_call_from) values($1,false,1,1,1)", [event]);
    await db.query("insert into public.entry_numbers(event_id,rehearsal,number,request_id) values($1,false,1,$2)", [event, initialRequest]);

    if (scenario === "teilweise Tageskasse") {
      // Schlüsseltausch war schon erfolgreich, aber die Folge-Migration mit closed/first_batch fehlt.
      await db.exec(prior.split("create function public.entry_status_v3")[0]);
    }
    if (scenario === "Tageskasse vollständig") {
      await db.exec(sql("20261217110000_einlass_erste_gruppe.sql"));
      await db.exec(prior);
      await db.query("insert into public.entry_queues(event_id,rehearsal,desk,closed,issued) values($1,false,true,true,1)", [event]);
      await db.query("insert into public.entry_numbers(event_id,rehearsal,desk,number,request_id) values($1,false,true,1,$2)", [event, deskRequest]);
    }

    await db.exec(repair);
    await db.exec(repair);
    expect((await db.query("select number, desk, request_id from public.entry_numbers order by desk")).rows).toEqual([
      { number: 1, desk: false, request_id: initialRequest },
      ...(scenario === "Tageskasse vollständig" ? [{ number: 1, desk: true, request_id: deskRequest }] : []),
    ]);
    await db.exec("set role anon");
    expect((await db.query("select public.entry_ticket_ready($1,false,1) as active", [event])).rows[0]).toEqual({ active: true });
    const check = (await db.query<{ state: Record<string, unknown> | null }>("select public.entry_status_v3($1,false,false,true) as state", [event])).rows[0].state;
    if (scenario === "Tageskasse vollständig") expect(check).toMatchObject({ closed: true });
    else expect(check).toBeNull();
    await expect(db.query("select public.entry_command_v3($1,false,'close',null,0,null,0,true)", [event])).rejects.toThrow(/permission denied/);
    await db.exec("reset role; set app.team = 'yes'; set role authenticated;");
    const command = (await db.query<{ result: unknown }>(
      "select public.entry_command_v3($1,false,'stop',10,$2,null,25,true) as result",
      [event, scenario === "Tageskasse vollständig" ? 1 : 0],
    )).rows[0].result;
    if (scenario === "Tageskasse vollständig") expect(command).toEqual({ error: "closed" });
    else expect(command).toMatchObject({ state: { firstBatch: 25, closed: false } });
  } finally {
    await db.close();
  }
}, 15000);
