import { beforeAll, expect, it } from "vitest";
import { createDb, uid } from "./helpers";

let t: Awaited<ReturnType<typeof createDb>>;
const team = uid(941);
const member = uid(942);
const event = uid(943);
const token = (n: number) => uid(950 + n);
type Result = { error?: string; state?: Record<string, unknown> | null; number?: number };

async function act(action: string, value: number | null, revision: number, request: string | null = null, rehearsal = true, user = team) {
  return (await t.as<{ result: Result }>(user, "select public.entry_command($1,$2,$3,$4,$5,$6) as result",
    [event, rehearsal, action, value, revision, request])).rows[0].result;
}
async function status(user: string | null, rehearsal: boolean, teamView: boolean) {
  return (await t.as<{ state: Record<string, unknown> | null }>(user, "select public.entry_status($1,$2,$3) as state",
    [event, rehearsal, teamView])).rows[0].state;
}

beforeAll(async () => {
  t = await createDb();
  await t.member(team, "EinlassTeam");
  await t.member(member, "EinlassGast");
  await t.db.query("update public.profiles set role='team' where id=$1", [team]);
  await t.db.query(
    "insert into public.events (id,odoo_id,name,starts_at,ends_at,published) values ($1,941,'Einlass-Test',now()-interval '1 hour',now()+interval '1 hour',true)",
    [event],
  );
});

it("schützt Befehle und Proben und stellt live keine internen Zähler bereit", async () => {
  await expect(act("stop", 60, 0, null, false, member)).rejects.toThrow(/forbidden/);
  await expect(status(null, true, false)).rejects.toThrow(/forbidden/);
  await expect(status(null, false, true)).rejects.toThrow(/forbidden/);
  expect(await status(null, false, false)).toBeNull();
  expect((await act("open", null, 0, null, false)).state).toMatchObject({ revision: 1 });
  expect(await status(null, false, false)).toMatchObject({ hasQueue: false, calledThrough: 0 });
  expect(await status(null, false, false)).not.toHaveProperty("issued");
});

it("vergibt erst im Stopp und wiederholt bei einer verlorenen Antwort dieselbe Nummer", async () => {
  expect((await act("open", null, 0)).state).toMatchObject({ revision: 1 });
  expect(await act("issue", null, 1, token(1))).toEqual({ error: "not_stopped" });
  expect((await act("stop", 60, 1)).state).toMatchObject({ initialSeconds: 3600, revision: 2 });
  expect((await act("issue", null, 2, token(1))).number).toBe(1);
  expect((await act("issue", null, 2, token(1))).number).toBe(1);
  expect((await act("issue", null, 2, token(2))).number).toBe(2);
  expect((await act("issue", null, 2, token(3))).number).toBe(3);
  expect(await status(team, true, true)).toMatchObject({ issued: 3, calledThrough: 0, admitted: 0 });
  expect(await act("call", 2, 2)).toEqual({ error: "stopped" });
});

it("verschiebt die laufende Schätzung und ruft nach Ablauf ohne Lücken auf", async () => {
  expect((await act("adjust", -20, 2)).state).toMatchObject({ revision: 3, initialSeconds: 3600, adjustmentMinutes: -20 });
  expect((await act("adjust", 10, 3)).state).toMatchObject({ revision: 4, initialSeconds: 3600, adjustmentMinutes: 10 });
  await t.db.query("update public.entry_queues set stop_until = now()-interval '1 second' where event_id=$1 and rehearsal", [event]);
  expect(await act("issue", null, 4, token(4))).toEqual({ error: "not_stopped" });
  expect((await act("call", 2, 4)).state).toMatchObject({ revision: 5, calledThrough: 2, lastCallFrom: 1 });
  expect(await act("call", 1, 4)).toEqual({ error: "updated" });
  expect(await act("admit", 3, 5)).toEqual({ error: "not_called" });
  expect((await act("call", 1, 5)).state).toMatchObject({ revision: 6, calledThrough: 3, lastCallFrom: 3 });
  expect((await act("admit", 1, 6)).state).toMatchObject({ admitted: 1 });
  expect(await act("admit", 1, 6)).toEqual({ error: "already_admitted" });
  expect(await status(null, false, false)).toMatchObject({ calledThrough: 0 });
});

it("ruft beim Ablauf genau einmal 1–50 auf, gibt danach 51–70 frei und kann schließen", async () => {
  const planned = uid(944);
  await t.db.query(
    "insert into public.events (id,odoo_id,name,starts_at,ends_at,published) values ($1,944,'Automatischer Einlass',now()-interval '1 hour',now()+interval '1 hour',true)",
    [planned],
  );
  async function command(action: string, value: number | null, revision: number, first: number | null = null, request: string | null = null) {
    return (await t.as<{ result: Result }>(team, "select public.entry_command_v2($1,false,$2,$3,$4,$5,$6) as result",
      [planned, action, value, revision, request, first])).rows[0].result;
  }
  async function get(user: string | null = null, teamView = false) {
    return (await t.as<{ state: Record<string, unknown> | null }>(user, "select public.entry_status($1,false,$2) as state",
      [planned, teamView])).rows[0].state;
  }
  const elapsed = () => t.db.query("update public.entry_queues set stop_until = now()-interval '1 second' where event_id=$1", [planned]);

  await expect(t.as(member, "select public.entry_command_v2($1,false,'close',null,0,null,null)", [planned])).rejects.toThrow(/forbidden/);
  expect(await command("stop", 45, 0, 501)).toEqual({ error: "invalid" });
  expect((await command("stop", 45, 0, 50)).state).toMatchObject({ firstBatch: 50, calledThrough: 0 });
  for (let i = 1; i <= 74; i++) expect((await command("issue", null, 1, null, uid(2000 + i))).number).toBe(i);
  expect(await get()).toMatchObject({ calledThrough: 0, closed: false });
  expect(await get()).not.toHaveProperty("firstBatch");
  await elapsed();

  // A stale staff button may not accidentally call a second group on top of the timed one.
  expect(await command("call", 20, 1)).toEqual({ error: "updated" });
  expect(await get()).toMatchObject({ lastCallFrom: 1, calledThrough: 50, revision: 2 });
  expect(await get()).toMatchObject({ lastCallFrom: 1, calledThrough: 50, revision: 2 });
  expect((await command("call", 20, 2)).state).toMatchObject({ lastCallFrom: 51, calledThrough: 70, revision: 3 });

  expect((await command("stop", 10, 3, 10)).state).toMatchObject({ firstBatch: 10, revision: 4 });
  expect((await command("plan", 2, 4)).state).toMatchObject({ firstBatch: 2, revision: 5 });
  expect((await command("open", null, 5)).state).toMatchObject({ firstBatch: 0, lastCallFrom: 71, calledThrough: 72, revision: 7 });

  expect((await command("stop", 10, 7, 100)).state).toMatchObject({ firstBatch: 100, revision: 8 });
  await elapsed();
  expect(await get()).toMatchObject({ lastCallFrom: 73, calledThrough: 74, revision: 9 }); // never call unissued numbers
  expect(await get(team, true)).toMatchObject({ firstBatch: 0, issued: 74 });

  expect((await command("stop", 10, 9, 50)).state).toMatchObject({ firstBatch: 50, revision: 10 });
  expect((await command("issue", null, 10, null, uid(2090))).number).toBe(75);
  expect((await command("close", null, 9)).state).toMatchObject({ closed: true, firstBatch: 0, stopUntil: null, revision: 11 });
  expect(await command("call", 1, 11)).toEqual({ error: "closed" });
  expect(await command("admit", 12, 11)).toEqual({ error: "closed" });
  expect(await command("issue", null, 11, null, uid(2091))).toEqual({ error: "closed" });
  expect((await t.as<{ result: Result }>(team, "select public.entry_command($1,false,'call',1,11,null) as result", [planned])).rows[0].result).toEqual({ error: "closed" });
  expect(await get()).toMatchObject({ closed: true, calledThrough: 74, stopUntil: null });
  expect((await command("open", null, 11)).state).toMatchObject({ closed: false, firstBatch: 0, calledThrough: 74, issued: 75 });
});

it("trennt Tageskasse und Einlass und besetzt einen fehlenden Platz nur einmal nach", async () => {
  const lanes = uid(945);
  await t.db.query(
    "insert into public.events (id,odoo_id,name,starts_at,ends_at,published) values ($1,945,'Zwei Schlangen',now()-interval '1 hour',now()+interval '1 hour',true)",
    [lanes],
  );
  async function command(desk: boolean, action: string, value: number | null, revision: number, request: string | null = null) {
    return (await t.as<{ result: Result }>(team, "select public.entry_command_v3($1,false,$2,$3,$4,$5,0,$6) as result",
      [lanes, action, value, revision, request, desk])).rows[0].result;
  }
  async function get(desk: boolean, internal = false) {
    return (await t.as<{ state: Record<string, unknown> | null }>(internal ? team : null, "select public.entry_status_v3($1,false,$2,$3) as state",
      [lanes, internal, desk])).rows[0].state;
  }
  async function ready(desk: boolean, number: number) {
    return (await t.as<{ ready: boolean }>(null, "select public.entry_ticket_ready($1,$2,$3) as ready", [lanes, desk, number])).rows[0].ready;
  }
  await expect(t.as(member, "select public.entry_command_v3($1,false,'miss',1,0,null,null,true)", [lanes])).rejects.toThrow(/forbidden/);
  for (const desk of [false, true]) {
    expect((await command(desk, "stop", 45, 0)).state).toMatchObject({ issued: 0 });
    for (let i = 1; i <= 4; i++) expect((await command(desk, "issue", null, 1, uid(2150 + i))).number).toBe(i);
    expect((await command(desk, "open", null, 1)).state).toMatchObject({ revision: 2 });
  }
  expect((await command(true, "call", 2, 2)).state).toMatchObject({ calledThrough: 2, waitingAtDoor: [1, 2] });
  expect(await get(false)).toMatchObject({ calledThrough: 0 });
  for (const key of ["missed", "replacementSlots", "waitingAtDoor"]) expect(await get(true)).not.toHaveProperty(key);
  expect(await ready(true, 1)).toBe(true);
  expect(await ready(false, 1)).toBe(false);
  expect((await command(true, "admit", 2, 3)).state).toMatchObject({ admitted: 1, waitingAtDoor: [1] });
  expect(await ready(true, 2)).toBe(false);
  expect(await command(true, "miss", 2, 3)).toEqual({ error: "already_resolved" });
  expect((await command(true, "miss", 1, 3)).state).toMatchObject({ missed: 1, replacementSlots: 1, waitingAtDoor: [] });
  expect(await ready(true, 1)).toBe(false);
  expect(await command(true, "admit", 1, 4)).toEqual({ error: "already_missed" });
  expect((await command(true, "unmiss", 1, 4)).state).toMatchObject({ missed: 0, replacementSlots: 0 });
  expect((await command(true, "miss", 1, 5)).state).toMatchObject({ replacementSlots: 1 });
  expect((await command(true, "call", 1, 6)).state).toMatchObject({ calledThrough: 3, lastCallFrom: 3, replacementSlots: 0, waitingAtDoor: [3] });
  expect(await command(true, "unmiss", 1, 7)).toEqual({ error: "cannot_unmiss" });
  expect(await ready(true, 3)).toBe(true);
  expect((await command(true, "close", null, 7)).state).toMatchObject({ closed: true });
  expect(await ready(true, 3)).toBe(false);
  expect(await get(false, true)).toMatchObject({ closed: false, admitted: 0, missed: 0, calledThrough: 0 });
});
