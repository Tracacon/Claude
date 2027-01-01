import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getHeaderData, getUserMenu } from "@/lib/user-menu-data";
import { touchPresence } from "@/lib/notifications";

const mocks = vi.hoisted(() => ({
  request: 0,
  profile: null as null | { id: string; nickname: string | null; role: string },
  signedIn: false,
  view: undefined as string | undefined,
  claims: vi.fn(),
  readProfile: vi.fn(),
  rpc: vi.fn(),
  pass: vi.fn(),
  translation: vi.fn(),
}));
vi.mock("server-only", () => ({}));
// React's cache is request-scoped in RSC, but there is no RSC dispatcher in Vitest.
vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
  cache: (fn: () => unknown) => {
    let generation = -1;
    let result: unknown;
    return () => {
      if (generation !== mocks.request) { generation = mocks.request; result = fn(); }
      return result;
    };
  },
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: mocks.view }) }) }));
vi.mock("next-intl/server", () => ({ getTranslations: mocks.translation }));
vi.mock("@/i18n/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/env", () => ({ isSupabaseConfigured: () => true }));
vi.mock("@/lib/event-pass/data", () => ({ passPublic: mocks.pass }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({
  auth: { getClaims: mocks.claims },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: mocks.readProfile }) }) }),
  rpc: mocks.rpc,
}) }));

const ago = <T>(ms: number, value: T) => new Promise<T>(resolve => setTimeout(() => resolve(value), ms));
const counts: Record<string, number> = {
  open_report_count: 7, new_feedback_count: 2, unread_message_count: 5,
  pending_follow_request_count: 3, unread_notification_count: 4,
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  mocks.request++;
  mocks.profile = null;
  mocks.signedIn = false;
  mocks.view = undefined;
  mocks.claims.mockImplementation(() => ({ data: { claims: mocks.signedIn ? { sub: "user" } : {} } }));
  mocks.readProfile.mockImplementation(() => ago(100, { data: mocks.profile }));
  mocks.rpc.mockImplementation((name: string) => ago(name === "touch_presence" ? 150 : 200, { data: counts[name] ?? 0 }));
  mocks.pass.mockImplementation(() => ago(200, true));
  mocks.translation.mockResolvedValue((key: string) => key);
});
afterEach(() => vi.useRealTimers());
const setUser = (role: string, nickname: string | null = "Dani", view?: string) => {
  mocks.signedIn = true;
  mocks.profile = { id: "user", nickname, role };
  mocks.view = view;
};
async function measured<T>(fn: () => Promise<T>) {
  const start = Date.now();
  let elapsed = -1;
  const result = fn().then(value => { elapsed = Date.now() - start; return value; });
  await vi.runAllTimersAsync();
  return { data: await result, elapsed };
}

describe("Header data", () => {
  it("overlaps the same durable presence write with menu reads (450 → 300 simulated ms)", async () => {
    setUser("member");
    const before = await measured(async () => {
      await mocks.translation("Nav");
      const data = await getUserMenu();
      if (data.onboarded) await touchPresence();
      return data;
    });
    expect(before.elapsed).toBe(450);
    expect(mocks.translation).toHaveBeenCalledTimes(2);
    mocks.request++;
    vi.clearAllMocks();
    const after = await measured(getHeaderData);
    expect(after.elapsed).toBe(300);
    expect(after.data.menu).toEqual(before.data.menu);
    expect(mocks.claims).toHaveBeenCalledTimes(1);
    expect(mocks.readProfile).toHaveBeenCalledTimes(1);
    expect(mocks.translation).toHaveBeenCalledTimes(1);
    expect(mocks.rpc.mock.calls.map(([name]) => name).sort()).toEqual([
      "pending_follow_request_count", "touch_presence", "unread_message_count", "unread_notification_count",
    ]);
    // Returning only after the durable write is complete remains required.
    expect(mocks.rpc).toHaveBeenCalledWith("touch_presence");
    expect((await getUserMenu()).menu).toBe(after.data.menu);
  });
  it.each([[false, false], [true, false], [true, true]])("keeps guest/incomplete/missing profiles private (%s/%s)", async (signedIn, profileExists) => {
    if (signedIn) mocks.signedIn = true;
    if (profileExists) setUser("member", null);
    const { data } = await measured(getHeaderData);
    expect(data.onboarded).toBe(false);
    expect(data.menu).toBeNull();
    expect(data.isTeam).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.pass).not.toHaveBeenCalled();
  });
  it.each([
    ["member", undefined, false, false, false],
    ["team", undefined, true, false, true],
    ["admin", undefined, true, true, true],
    ["admin", "besucher", false, true, true],
    ["team", "haendler", false, false, true],
    ["member", "besucher", false, false, false],
  ] as const)("keeps role %s and view %s visibility unchanged", async (role, view, team, admin, switchView) => {
    setUser(role, "Dani", view);
    const { data } = await measured(getHeaderData);
    expect(data.isTeam).toBe(team);
    expect(data.reports).toBe(team ? 7 : 0);
    expect(data.feedback).toBe(team ? 2 : 0);
    expect(data.menu).toMatchObject({ canOpenAdmin: admin, canSwitchView: switchView, role: team ? role : "member", view: role === "member" ? null : view ?? null, unread: 5, requests: 4, pass: true });
    expect(mocks.rpc.mock.calls.some(([name]) => name === "open_report_count")).toBe(team);
    expect(mocks.claims).toHaveBeenCalledTimes(1);
    expect(mocks.readProfile).toHaveBeenCalledTimes(1);
  });
  it("waits for presence even when it takes longer than the counts", async () => {
    setUser("admin");
    mocks.rpc.mockImplementation((name: string) => ago(name === "touch_presence" ? 500 : 200, { data: counts[name] ?? 0 }));
    const after = await measured(getHeaderData);
    expect(after.elapsed).toBe(600);
  });
});
