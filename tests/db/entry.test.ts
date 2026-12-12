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
