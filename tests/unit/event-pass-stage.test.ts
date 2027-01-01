import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/[locale]/messepass/buehne/status/route";

const { replies } = vi.hoisted(() => ({ replies: new Map<string, { data: unknown; error?: unknown }>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/service", () => ({
  hasServiceKey: () => true,
  serviceClient: () => ({
    from: (table: string) => {
      const result = () => Promise.resolve(replies.get(table) ?? { data: null, error: "unexpected read" });
      const query = { select: () => query, eq: () => query, order: () => query, returns: result, maybeSingle: result };
      return query;
    },
  }),
}));

const OPS = "event_pass_ops";
const ROUND = "event_pass_rounds";
const DRAW = "event_pass_draws";
const TICKET = "event_pass_tickets";
const PRIZE = "event_pass_prizes";

describe("Messepass-Bühnenanzeige", () => {
  beforeEach(() => {
    vi.stubEnv("EVENT_PASS_ENABLED", "true");
    vi.stubEnv("EVENT_PASS_EARLY_CODE", "TESTEARLY");
    vi.stubEnv("EVENT_PASS_LATE_CODE", "TESTLATE");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-03T13:00:00+01:00"));
    replies.set(OPS, { data: { live: true } });
    replies.set(ROUND, { data: [
      { id: "early", bucket: "early", opens_at: "2027-01-03T10:00:00+01:00", cutoff_at: "2027-01-03T12:30:00+01:00",
        starts_at: "2027-01-03T13:00:00+01:00", ends_at: "2027-01-03T13:15:00+01:00" },
      { id: "late", bucket: "late", opens_at: "2027-01-03T14:00:00+01:00", cutoff_at: "2027-01-03T16:50:00+01:00",
        starts_at: "2027-01-03T17:00:00+01:00", ends_at: "2027-01-03T18:00:00+01:00" },
    ] });
    replies.set(DRAW, { data: { id: "draw", round_id: "early", prize_id: "prize", ticket_id: "ticket", status: "called" } });
    replies.set(TICKET, { data: { number: 12, browser_hash: "privat" } });
    replies.set(PRIZE, { data: { name: "Test-Booster" } });
  });

  afterEach(() => {
    replies.clear();
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("veröffentlicht nur Losnummer und Preis, ohne Abholcode oder Browserkennung", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ draw: { id: "draw", number: "A-0012", prize: "Test-Booster" } });
  });

  it("zeigt eine gezogene Nummer erst nach ausdrücklicher Live-Freigabe", async () => {
    replies.set(OPS, { data: { live: false } });
    const response = await GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ draw: null });
  });

  it("zeigt Warten, wenn noch kein Los gezogen ist", async () => {
    replies.set(DRAW, { data: null, error: null });
    const response = await GET();
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ draw: null });
  });

  it.each([OPS, ROUND, DRAW, TICKET, PRIZE])("meldet Ausfall statt Warten und erholt sich beim nächsten Abruf: %s", async table => {
    const previous = replies.get(table)!;
    replies.set(table, { data: null, error: { message: "Interner Verbindungsfehler" } });
    const response = await GET();
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ draw: null });
    replies.set(table, previous);
    const recovered = await GET();
    expect(recovered.status).toBe(200);
    await expect(recovered.json()).resolves.toMatchObject({ draw: { number: "A-0012" } });
  });
});
