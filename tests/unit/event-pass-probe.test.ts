import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/[locale]/team/messepass-test/[probe]/buehne/status/route";
import { closeProbeRegistration, createDemoProbe, createProbe, operateProbe, prepareProbe, registerProbe } from "@/lib/event-pass/actions";
import { browserHash, myTicket, rounds, serverToken } from "@/lib/event-pass/data";
import { PASS_COOKIE, TEST_PASS_COOKIE, testEventSlug } from "@/lib/event-pass/model";

const state = vi.hoisted(() => ({
  profile: vi.fn(), from: vi.fn(), rpc: vi.fn(),
  get: vi.fn(), set: vi.fn(), select: vi.fn(), eq: vi.fn(), returns: vi.fn(), maybeSingle: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: state.get, set: state.set }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: async () => "de" }));
vi.mock("@/lib/auth", () => ({ getMyProfile: state.profile }));
vi.mock("@/i18n/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/service", () => ({
  hasServiceKey: () => true,
  serviceClient: () => ({ from: state.from, rpc: state.rpc }),
}));

const probe = "00000000-0000-0000-0000-000000000101";
const real = "00000000-0000-0000-0000-000000000102";
const prize = "00000000-0000-0000-0000-000000000103";
const expires = "2027-01-03T18:00:00+01:00";

describe("Interner Messepass", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("EVENT_PASS_ENABLED", "false");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-03T12:00:00+01:00"));
    const query = { select: state.select, eq: state.eq, order: () => query, returns: state.returns, maybeSingle: state.maybeSingle };
    state.from.mockReturnValue(query);
    state.select.mockReturnValue(query);
    state.eq.mockImplementation((_key, value) => {
      if (value === "das-k") throw new Error("only rehearsal data expected");
      return query;
    });
    state.returns.mockResolvedValue({ data: [{ id: probe, ends_at: expires, starts_at: "2027-01-03T13:00:00+01:00" }] });
    state.maybeSingle.mockResolvedValue({ data: null });
    state.rpc.mockResolvedValue({ data: "registered" });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it.each([null, { role: "member", nickname: "visitor" }, { role: "team", nickname: null }])(
    "blockiert Status und alle serverseitigen Testaktionen ohne vollständige Team-/Admin-Freigabe", async profile => {
      state.profile.mockResolvedValue(profile);
      const body = new FormData();
      const response = await GET(new Request("https://test.invalid"), { params: Promise.resolve({ probe }) });
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("private, no-store");
      expect(await registerProbe(probe, "", body)).toBe("unavailable");
      expect(await operateProbe(probe, "", body)).toBe("unavailable");
      expect(await createProbe("early")).toBe("unavailable");
      expect(await createDemoProbe()).toBe("unavailable");
      expect(await closeProbeRegistration(probe)).toBe("unavailable");
      await prepareProbe(probe);
      expect(state.from).not.toHaveBeenCalled();
      expect(state.rpc).not.toHaveBeenCalled();
      expect(state.set).not.toHaveBeenCalled();
    },
  );

  it.each(["admin", "team"])("kapselt den Probenbetrieb trotz ausgeschalteter öffentlicher Runde: %s", async role => {
    state.profile.mockResolvedValue({ role, nickname: "staff" });
    state.get.mockImplementation(name => name === TEST_PASS_COOKIE ? { value: "A".repeat(43) } : { value: "B".repeat(43) });
    const body = new FormData();
    body.set("code", "PROBE01");
    expect(await registerProbe(probe, "", body)).toBe("registered");
    expect(state.rpc).toHaveBeenLastCalledWith("event_pass_register", { p_round: probe, p_hash: browserHash("A".repeat(43)) });
    expect(state.eq).toHaveBeenCalledWith("event_slug", testEventSlug(probe));
    body.set("round", real);
    body.set("action", "draw");
    body.set("revision", "0");
    body.set("id", prize);
    expect(await operateProbe(probe, "", body)).toBe("unavailable");
    expect(state.rpc).toHaveBeenCalledTimes(1);
    expect(await rounds()).toEqual([]);
    expect(await myTicket()).toBeNull();
    const response = await GET(new Request("https://test.invalid"), { params: Promise.resolve({ probe }) });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    await expect(response.json()).resolves.toEqual({ draw: null });
    expect(await serverToken()).toBe("B".repeat(43));
    expect(state.get).toHaveBeenCalledWith(PASS_COOKIE);
  });
});
