import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const team = uid(1171), guest = uid(1172), other = uid(1173), event = uid(1175), past = uid(1176);
const PIC = "UklGR".padEnd(60, "A"), PIC2 = "UklGR".padEnd(64, "B");
const call = async <T,>(who: string | null, sql: string, args: unknown[]) => (await t.as<{ r: T }>(who, `select ${sql} as r`, args)).rows[0].r;
const submit = (who: string | null, pic = PIC, consent = true, id = event) => call<string>(who, "public.monitor_figure_submit($1,$2,$3)", [id, pic, consent]);
const mine = (who: string) => call<string | null>(who, "public.monitor_figure_mine($1)", [event]);
const shown = (who: string | null = team) => call<{ id: string; name: string }[]>(who, "public.monitor_figures_shown($1)", [event]);
const list = (who: string) => call<{ id: string; name: string; status: string }[]>(who, "public.monitor_figures_team()", []);
const review = (who: string, id: string, ok: boolean) => call<boolean>(who, "public.monitor_figure_review($1,$2)", [id, ok]);
const picture = (who: string | null, id: string) => call<string | null>(who, "public.monitor_figure_picture($1)", [id]);

beforeAll(async () => {
  t = await createDb();
  for (const [id, n] of [[team, "FigTeam"], [guest, "FigGast"], [other, "FigZwei"]]) await t.member(id, n);
  await t.db.query("update public.profiles set role='team' where id=$1", [team]);
  await t.db.query(`insert into public.events(id,odoo_id,name,starts_at,ends_at,published) values
    ($1,1175,'Figuren',now(),now()+interval '7 hours',true),($2,1176,'Vorbei',now()-interval '2 days',now()-interval '1 day',true)`, [event, past]);
});

it("ohne Häkchen, ohne Anmeldung, mit kaputtem Bild oder nach der Messe passiert nichts", async () => {
  expect(await submit(guest, PIC, false)).toBe("consent");
  expect(await submit(guest, "<svg onload=1>")).toBe("picture");
  expect(await submit(guest, "A".repeat(100001))).toBe("picture");
  expect(await submit(guest, PIC, true, past)).toBe("closed");
  await expect(submit(null)).rejects.toThrow();
  expect(await mine(guest)).toBeNull();
});

it("erst nach der Freigabe durch das Team ist die Figur zu sehen", async () => {
  expect(await submit(guest)).toBe("pending");
  expect(await shown()).toEqual([]);
  const [entry] = await list(team);
  expect(entry).toMatchObject({ name: "FigGast", status: "pending" });
  expect(await call<string | null>(team, "public.monitor_figure_picture_display($1,$2)", [event, entry.id])).toBeNull();
  await expect(picture(null, entry.id)).rejects.toThrow();
  expect(await picture(other, entry.id)).toBeNull();
  expect(await picture(team, entry.id)).toBe(PIC);
  await expect(review(guest, entry.id, true)).rejects.toThrow(/forbidden/);
  await expect(list(guest)).rejects.toThrow(/forbidden/);
  expect(await review(team, entry.id, true)).toBe(true);
  expect(await shown()).toEqual([{ id: entry.id, name: "FigGast" }]);
  await expect(shown(null)).rejects.toThrow();
  expect(await shown(other)).toEqual([]);
  await expect(picture(null, entry.id)).rejects.toThrow();
  expect(await picture(other, entry.id)).toBeNull();
  expect(await picture(team, entry.id)).toBe(PIC);
  expect(await call<string | null>(team, 'public.monitor_figure_picture_display($1,$2)', [event, entry.id])).toBe(PIC);
  expect(await call<string | null>(team, 'public.monitor_figure_picture_display($1,$2)', [past, entry.id])).toBeNull();
  expect(await call<string | null>(other, 'public.monitor_figure_picture_display($1,$2)', [event, entry.id])).toBeNull();
});

it("dasselbe Bild bleibt freigegeben, ein neues muss wieder geprüft werden", async () => {
  const [before] = await shown();
  expect(await submit(guest)).toBe("approved");
  expect(await submit(guest, PIC2)).toBe("pending");
  expect(await shown()).toEqual([]);
  expect(await picture(team, before.id)).toBeNull();
  const [entry] = await list(team);
  expect(entry.id).not.toBe(before.id);
  await review(team, entry.id, false);
  expect(await mine(guest)).toBe("rejected");
  expect(await submit(guest, PIC2)).toBe("rejected");
});

it("Häkchen weg löscht nur die eigene Figur", async () => {
  await submit(other);
  await call(guest, "public.monitor_figure_withdraw($1)", [event]);
  expect(await mine(guest)).toBeNull();
  expect(await mine(other)).toBe("pending");
  await expect(t.as(guest, "select * from public.monitor_figures")).rejects.toThrow(/permission denied/);
});

it("die SQL-Datei darf zweimal laufen; eine Woche nach der Messe ist alles gelöscht", async () => {
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261231041000_monitorfiguren_privatsphaere.sql", import.meta.url), "utf8"));
  await t.db.exec(readFileSync(new URL("../../supabase/migrations/20261231041000_monitorfiguren_privatsphaere.sql", import.meta.url), "utf8"));
  expect(await mine(other)).toBe("pending");
  await t.db.query("update public.events set starts_at=now()-interval '9 days', ends_at=now()-interval '8 days' where id=$1", [event]);
  expect((await t.db.query("select 1 from public.monitor_figures")).rows).toHaveLength(0);
});

it("ab Messeende keine Monitorbilder; separater Löschjob greift ohne neuen Terminabgleich", async () => {
  const prior = await t.db.query<{ id: string }>("insert into public.monitor_figures(event_id,user_id,name,picture,status) values($1,$2,'Synthetisch',$3,'approved') returning id", [past, guest, PIC]);
  const id = prior.rows[0].id;
  expect(await call<string | null>(team, "public.monitor_figure_picture_display($1,$2)", [past,id])).toBeNull();
  expect(await call<{ id: string }[]>(team, "public.monitor_figures_shown($1)", [past])).toEqual([]);
  await expect(call(guest, "public.monitor_figures_purge_expired()", [])).rejects.toThrow();
  await t.db.query("update public.events set starts_at=now()-interval '9 days', ends_at=now()-interval '8 days' where id=$1", [past]);
  const expired = await t.db.query<{ id: string }>("insert into public.monitor_figures(event_id,user_id,name,picture,status) values($1,$2,'Synthetisch',$3,'approved') returning id", [past,guest,PIC]);
  expect(await picture(team, expired.rows[0].id)).toBeNull();
  await t.db.exec("set role service_role; select public.monitor_figures_purge_expired(); reset role;");
  expect((await t.db.query("select id from public.monitor_figures where event_id=$1", [past])).rows).toEqual([]);
});
