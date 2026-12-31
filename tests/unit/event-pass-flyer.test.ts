import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as bootstrap } from "@/app/[locale]/messepass/start/route";
import { GET as tally } from "@/app/[locale]/team/messepass/lose/route";
import { GET as priceEntry } from "@/app/[locale]/messepass/preis/route";
import { registerFlyer, toggleFlyerPrize } from "@/lib/event-pass/flyer-actions";
import { PASS_COOKIE, type Round } from "@/lib/event-pass/model";
import { pickFlyerRound } from "@/lib/event-pass/flyer-model";
import { takeFlyerPriceCheck } from "@/lib/event-pass/price-entry";

const mock = vi.hoisted(() => ({ live: true, profile: vi.fn(), from: vi.fn(), rpc: vi.fn(), get: vi.fn(), set: vi.fn(), del: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: mock.get, set: mock.set, delete: mock.del }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getMyProfile: mock.profile, canUseScanner: () => true }));
vi.mock("@/lib/service", () => ({
  hasServiceKey: () => true,
  serviceClient: () => ({ from: (table: string) => table === "event_pass_ops"
    ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { live: mock.live } }) }) }) }
    : mock.from(table), rpc: mock.rpc }),
}));

const early = "00000000-0000-0000-0000-000000000101";
const late = "00000000-0000-0000-0000-000000000102";
const pool: Round[] = [
  { id: early, bucket: "early", opens_at: "2027-01-03T10:00:00+01:00", cutoff_at: "2027-01-03T12:30:00+01:00",
    starts_at: "2027-01-03T13:00:00+01:00", ends_at: "2027-01-03T13:20:00+01:00", revision: 0 },
  { id: late, bucket: "late", opens_at: "2027-01-03T14:00:00+01:00", cutoff_at: "2027-01-03T16:50:00+01:00",
    starts_at: "2027-01-03T17:00:00+01:00", ends_at: "2027-01-03T18:00:00+01:00", revision: 0 },
];

beforeEach(() => {
  vi.clearAllMocks();
  mock.live = true;
  vi.stubEnv("EVENT_PASS_ENABLED", "true");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-03T11:00:00+01:00"));
  mock.profile.mockResolvedValue(null);
  mock.get.mockReturnValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("Flyer-Messepass", () => {
  it("wählt die Runde nach Berlin-Zeiten und nimmt in der Pause kein Los an", () => {
    expect(pickFlyerRound(pool, Date.parse("2027-01-03T12:29:59+01:00")).open?.id).toBe(early);
    const gap = pickFlyerRound(pool, Date.parse("2027-01-03T12:30:00+01:00"));
    expect(gap.open).toBeUndefined();
    expect(gap.featured?.id).toBe(late);
    expect(pickFlyerRound(pool, Date.parse("2027-01-03T14:00:00+01:00")).open?.id).toBe(late);
    expect(pickFlyerRound(pool, Date.parse("2027-01-03T16:50:00+01:00")).open).toBeUndefined();
  });

  it("setzt beim Start nur ein Cookie, ohne Lostopf oder EVENTIM aufzurufen", async () => {
    const response = await bootstrap(new Request("https://test.invalid/de/messepass/start"));
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mock.set).toHaveBeenCalledWith(PASS_COOKIE, expect.stringMatching(/^[\w-]{43}$/), expect.objectContaining({ httpOnly: true }));
    expect(mock.from).not.toHaveBeenCalled();
    expect(mock.rpc).not.toHaveBeenCalled();
  });

  it("nimmt im Entwurf oder in der Pause keine öffentliche Registrierung an", async () => {
    mock.live = false;
    expect((await bootstrap(new Request("https://test.invalid/de/messepass/start"))).status).toBe(404);
    expect(await registerFlyer()).toEqual({ status: "unavailable" });
    expect(mock.set).not.toHaveBeenCalled();
    expect(mock.rpc).not.toHaveBeenCalled();
  });

  it("der Flyer selbst registriert auch bei offenem Lostopf kein Los", async () => {
    mock.get.mockReturnValue({ value: "A".repeat(43) });
    expect(await registerFlyer()).toEqual({ status: "unavailable" });
    expect(mock.rpc).not.toHaveBeenCalled();
  });

  it("in der getrennten Teamprobe bleibt ein gespeichertes Los bei verlorener Antwort erhalten", async () => {
    mock.profile.mockResolvedValue({ role: "team", nickname: "Probe" });
    mock.get.mockReturnValue({ value: "A".repeat(43) });
    let persisted = false;
    const eq = () => ({ eq, order: () => ({ returns: async () => ({ data: [pool[0]] }) }) });
    mock.from.mockImplementation(table => {
      if (table === "event_pass_rounds") return { select: () => ({ eq }) };
      const maybeSingle = async () => ({
        data: table === "event_pass_tickets" && persisted ? { id: "ticket", round_id: early, number: 42 } : null,
      });
      const filtered = { eq: () => filtered, maybeSingle };
      return { select: () => filtered };
    });
    mock.rpc.mockImplementation(async () => {
      persisted = true;
      return { data: null, error: "Verbindung nach Speichern verloren" };
    });
    const first = await registerFlyer(early);
    expect(first).toEqual({ status: "saved", number: "A-0042", bucket: "early", startsAt: pool[0].starts_at });
    expect(mock.rpc).toHaveBeenCalledWith("event_pass_register", { p_round: early, p_hash: expect.any(String) });
    expect(await registerFlyer(early)).toEqual(first);
    expect(mock.rpc).toHaveBeenCalledTimes(1);
  });

  it("zeigt den Teamzähler, dessen Daten und Testaktionen nicht öffentlich", async () => {
    const unavailable = new FormData();
    expect((await tally()).status).toBe(404);
    expect((await bootstrap(new Request("https://test.invalid/de/messepass/start?probe=" + early))).status).toBe(404);
    expect(await registerFlyer(early)).toEqual({ status: "unavailable" });
    expect(await toggleFlyerPrize("", unavailable)).toBe("unavailable");
    expect(mock.from).not.toHaveBeenCalled();
    expect(mock.rpc).not.toHaveBeenCalled();
  });

  it("Preis-Link ohne Konto: erst testen, mit „konto“ zur Anmeldung oder Registrierung", async () => {
    mock.rpc.mockResolvedValue({ data: 10, error: null });
    const go = async (query: string) => (await priceEntry(new Request("https://test.invalid/de/messepass/preis" + query),
      { params: Promise.resolve({ locale: "de" }) })).headers.get("location");
    expect(await go("")).toBe("https://test.invalid/de/scannen/einstieg");
    expect(mock.set).not.toHaveBeenCalled();
    // Carry only the fixed price intent when a phone opens registration in another browser.
    expect(await go("?konto=neu")).toBe("https://test.invalid/de/registrieren?weiter=preis");
    expect(await go("?konto=login")).toBe("https://test.invalid/de/anmelden?weiter=preis");
    expect(mock.set).toHaveBeenCalledWith("tc_preis_nach_login", "1", expect.anything());
    vi.stubEnv("SCANNER_FUER_ALLE", "0");
    expect(await go("")).toBe("https://test.invalid/de/anmelden?weiter=preis");
  });

  it("wählt nur festgelegtes Preis-Ziel und merkt es erst ab dem Preis-Link", async () => {
    // Migration noch nicht ausgeführt: wie früher zur Anmeldung
    mock.rpc.mockResolvedValue({ data: null, error: { message: "function not found" } });
    const request = new Request("https://test.invalid/de/messepass/preis?next=https://untrusted.invalid/");
    const route = () => priceEntry(request, { params: Promise.resolve({ locale: "de" }) });
    expect((await route()).headers.get("location")).toBe("https://test.invalid/de/anmelden?weiter=preis");
    expect(mock.set).toHaveBeenCalledWith("tc_preis_nach_login", "1", expect.objectContaining({ httpOnly: true }));
    mock.get.mockReturnValue({ value: "https://untrusted.invalid/" });
    expect(await takeFlyerPriceCheck()).toBeNull();
    mock.get.mockReturnValue({ value: "1" });
    expect(await takeFlyerPriceCheck()).toBe("/scannen?modus=preis");
    expect(mock.del).toHaveBeenCalledWith("tc_preis_nach_login");
    mock.profile.mockResolvedValue({ role: "member", nickname: "Gast" });
    expect((await route()).headers.get("location")).toBe("https://test.invalid/de/scannen?modus=preis");
  });
});
