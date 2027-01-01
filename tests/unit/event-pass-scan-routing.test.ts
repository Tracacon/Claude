import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as station } from "@/app/[locale]/qr/[code]/route";
import { GET as checkin } from "@/app/[locale]/checkin/[code]/route";
import { postLoginDestination } from "@/lib/post-login";

const { rpc, token, profile, reward, oldCheckin, pendingCheckin, pendingStation, pendingPrice, pendingDesk, pendingBring, paused } = vi.hoisted(() => ({
  rpc: vi.fn(), token: vi.fn(), profile: vi.fn(), reward: vi.fn(), oldCheckin: vi.fn(),
  pendingCheckin: vi.fn(), pendingStation: vi.fn(), pendingPrice: vi.fn(), pendingDesk: vi.fn(), pendingBring: vi.fn(), paused: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/service", () => ({
  hasServiceKey: () => true,
  serviceClient: () => ({
    rpc,
    from: () => ({ select: () => ({ eq: () => ({
      maybeSingle: async () => ({ data: { source_event_id: "event" } }),
    }) }) }),
  }),
}));
vi.mock("@/lib/event-pass/data", () => ({
  passConfigured: () => true,
  serverToken: token,
  browserHash: () => "a".repeat(64),
}));
vi.mock("@/lib/auth", () => ({ getMyProfile: profile }));
vi.mock("@/lib/stations", () => ({
  PENDING_STATION_COOKIE: "tc_station", pendingCookie: () => ({}), runStation: reward, takePendingStationOrReturn: pendingStation,
}));
vi.mock("@/lib/checkin", () => ({ PENDING_CHECKIN_COOKIE: "tc_checkin", runCheckin: oldCheckin, takePendingCheckin: pendingCheckin }));
vi.mock("@/lib/dealer-challenge-data", () => ({ pausedDealerChallengeStation: paused }));
vi.mock("@/lib/dealer-portal-server", () => ({ enterPortal: async () => false }));
vi.mock("@/lib/event-pass/price-entry", () => ({ takeFlyerPriceCheck: pendingPrice }));
vi.mock("@/lib/bring-login", () => ({ takeBring: pendingBring }));
vi.mock("@/lib/desk-wait-return", () => ({ takeDeskWait: pendingDesk }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ from: () => ({ select: () => ({ eq: () => ({
    maybeSingle: async () => ({ data: { nickname: "Gast", locale: "de" } }),
  }) }) }) }),
}));

const QR = "stationone1";
const POSTER = "b".repeat(24);
const invoke = async (handler: typeof station, route: string, code: string, query = "") =>
  handler(new NextRequest(`https://app.example/de/${route}/${code}${query}`),
    { params: Promise.resolve({ locale: "de", code }) });

beforeEach(() => {
  vi.resetAllMocks();
  profile.mockResolvedValue({ id: "registered", nickname: "Gast" });
  paused.mockResolvedValue(false);
});

describe("QR-Routen bei verknüpftem Messepass", () => {
  it.each([undefined, "existing-cookie"])("übergibt fremde oder nicht verwaltete QR-Codes ohne Cookie-Umweg (%s)", async (cookie) => {
    token.mockResolvedValue(cookie);
    rpc.mockResolvedValue({ data: { status: "unmanaged" } });
    reward.mockResolvedValue("/stationen?fehler=station_closed");
    oldCheckin.mockResolvedValue("/termine?checkin=checkin_invalid");
    expect((await invoke(station, "qr", QR)).headers.get("location")).toBe("/de/stationen?fehler=station_closed");
    expect((await invoke(checkin, "checkin", POSTER)).headers.get("location")).toBe("/de/termine?checkin=checkin_invalid");
    expect(reward).toHaveBeenCalledWith(QR);
    expect(oldCheckin).toHaveBeenCalledWith(POSTER);
    expect(token).not.toHaveBeenCalledWith(true);
  });

  it("verwendet für gültige Gastscans erst die Vorprüfung, dann den gespeicherten Browserbeleg", async () => {
    token.mockResolvedValue(undefined);
    rpc.mockResolvedValueOnce({ data: { status: "eligible" } });
    expect((await invoke(station, "qr", QR)).headers.get("location")).toBe(`/de/qr/${QR}?vorort=1`);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("event_pass_station_scan", { p_kind: "station", p_code: QR, p_hash: null });
    expect(token).toHaveBeenCalledWith(true);

    token.mockResolvedValue("existing-cookie");
    profile.mockResolvedValue(null);
    rpc.mockResolvedValueOnce({ data: { status: "ok", first: true } });
    expect((await invoke(station, "qr", QR, "?vorort=1")).headers.get("location")).toBe("/de/messepass");
    expect(rpc).toHaveBeenLastCalledWith("event_pass_station_scan",
      { p_kind: "station", p_code: QR, p_hash: "a".repeat(64), p_user: null });
    expect(reward).not.toHaveBeenCalled();
  });

  it.each([true, false])("zeigt die eingelöste Stationsbelohnung beim ersten oder wiederholten Besuch (%s)", async first => {
    token.mockResolvedValue("existing-cookie");
    rpc.mockResolvedValue({ data: { status: "ok", first } });
    reward.mockResolvedValue(`/stationen/${QR}?neu=1`);
    const response = await invoke(station, "qr", QR);
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(`/de/stationen/${QR}?neu=1`);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(reward).toHaveBeenCalledExactlyOnceWith(QR);
  });

  it("bewahrt den Vor-Ort-Beleg bei einem vorübergehenden Belohnungsfehler", async () => {
    token.mockResolvedValue("existing-cookie");
    rpc.mockResolvedValue({ data: { status: "ok", first: true } });
    reward.mockRejectedValue(new Error("network"));
    expect((await invoke(station, "qr", QR)).headers.get("location")).toBe("/de/messepass");
  });

  it("hält die pausierte Händler-Challenge geschlossen", async () => {
    paused.mockResolvedValue(true);
    token.mockResolvedValue("existing-cookie");
    expect((await invoke(station, "qr", QR)).headers.get("location")).toBe("/de/stationen?fehler=station_closed");
    expect(rpc).not.toHaveBeenCalled();
    expect(reward).not.toHaveBeenCalled();
  });

  it("zeigt für einen geschlossenen Messepass-Code direkt die passende Meldung", async () => {
    token.mockResolvedValue(undefined);
    rpc.mockResolvedValue({ data: { status: "closed" } });
    expect((await invoke(checkin, "checkin", POSTER)).headers.get("location")).toBe("/de/messepass?scan=closed");
    expect(token).not.toHaveBeenCalledWith(true);
    expect(oldCheckin).not.toHaveBeenCalled();
  });
});

describe("Rückweg nach Gastbesuch und Anmeldung", () => {
  const NEW_REWARD = `/stationen/${QR}?neu=1`;
  beforeEach(() => {
    token.mockResolvedValue("existing-cookie");
    rpc.mockResolvedValue({ data: { status: "ok", station_codes: [QR, QR, "invalid?"] } });
    reward.mockResolvedValue(NEW_REWARD);
  });

  it.each([undefined, "/messepass", "/profil"])("zeigt neu eingelöste Station statt generischem Ziel (%s)", async href => {
    if (href === "/messepass") pendingStation.mockResolvedValue(href);
    expect(await postLoginDestination("registered", "de", href)).toEqual({ href: NEW_REWARD, locale: "de" });
    expect(reward).toHaveBeenCalledExactlyOnceWith(QR);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("event_pass_attach_visit", { p_hash: "a".repeat(64), p_user: "registered" });
  });

  it("lässt den ausdrücklichen Preis-Check- bzw. Wartelisten-Rückweg unberührt", async () => {
    pendingPrice.mockResolvedValue("/scannen?modus=preis");
    expect((await postLoginDestination("registered", "de")).href).toBe("/scannen?modus=preis");
    pendingPrice.mockResolvedValue(null);
    pendingDesk.mockResolvedValue("/einlass/testevent");
    expect((await postLoginDestination("registered", "de")).href).toBe("/einlass/testevent");
  });

  it("leitet bei einem bereits eingelösten Beleg nicht jedes Mal zur Station um", async () => {
    reward.mockResolvedValue(`/stationen/${QR}`);
    pendingStation.mockResolvedValue("/messepass");
    expect((await postLoginDestination("registered", "de")).href).toBe("/messepass");
  });

  it("leitet gesperrte/abgelaufene Zuordnungen oder Fehler nicht zur Station um", async () => {
    rpc.mockResolvedValue({ data: { status: "locked" } });
    expect((await postLoginDestination("registered", "de")).href).toBe("/profil");
    expect(reward).not.toHaveBeenCalled();
  });
});
