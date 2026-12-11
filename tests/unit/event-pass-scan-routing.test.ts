import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as station } from "@/app/[locale]/qr/[code]/route";
import { GET as checkin } from "@/app/[locale]/checkin/[code]/route";

const { rpc, token, profile, reward, oldCheckin } = vi.hoisted(() => ({
  rpc: vi.fn(), token: vi.fn(), profile: vi.fn(), reward: vi.fn(), oldCheckin: vi.fn(),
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
  PENDING_STATION_COOKIE: "tc_station", pendingCookie: () => ({}), runStation: reward,
}));
vi.mock("@/lib/checkin", () => ({ PENDING_CHECKIN_COOKIE: "tc_checkin", runCheckin: oldCheckin }));

const QR = "stationone1";
const POSTER = "b".repeat(24);
const invoke = async (handler: typeof station, route: string, code: string, query = "") =>
  handler(new NextRequest(`https://app.example/de/${route}/${code}${query}`),
    { params: Promise.resolve({ locale: "de", code }) });

beforeEach(() => {
  vi.resetAllMocks();
  profile.mockResolvedValue({ id: "registered", nickname: "Gast" });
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

  it("zeigt für einen geschlossenen Messepass-Code direkt die passende Meldung", async () => {
    token.mockResolvedValue(undefined);
    rpc.mockResolvedValue({ data: { status: "closed" } });
    expect((await invoke(checkin, "checkin", POSTER)).headers.get("location")).toBe("/de/messepass?scan=closed");
    expect(token).not.toHaveBeenCalledWith(true);
    expect(oldCheckin).not.toHaveBeenCalled();
  });
});
