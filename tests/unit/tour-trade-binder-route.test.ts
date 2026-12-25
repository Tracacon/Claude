import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { GET } from "../../src/app/api/rundgang/tauschtisch/binder/route";

const { profile, binders, event } = vi.hoisted(() => ({ profile: vi.fn(), binders: vi.fn(), event: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getMyProfile: profile }));
vi.mock("@/lib/binders", () => ({ getMyBinders: binders }));
vi.mock("@/lib/events", () => ({ getEvent: event }));
vi.mock("@/lib/marketplace", () => ({ UUID_PATTERN: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/ }));

const req = (termin = "11111111-1111-4111-8111-111111111111") =>
  new Request("https://example.test/api/rundgang/tauschtisch/binder?termin=" + termin);
beforeEach(() => {
  vi.stubEnv("RUNDGANG_TEST", "1");
  profile.mockReset().mockResolvedValue({ id: "owner", nickname: "Sammler", profile_visibility: "public" });
  event.mockReset().mockResolvedValue({ published: true, website_url: "https://www.tracacon.de/event/new-year-cardshow-9/register" });
  binders.mockReset().mockResolvedValue([
    { id: "public", name: "Tauschbinder", visibility: "public", cover_image: "not-shared" },
    { id: "private", name: "Privat", visibility: "private" },
    { id: "followers", name: "Freunde", visibility: "followers" },
  ]);
});
afterEach(() => vi.unstubAllEnvs());

test("only owner-public binder IDs/names, without cover, card or restricted binder data", async () => {
  const res = await GET(req());
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  expect(res.headers.get("Vary")).toBe("Cookie");
  expect(await res.json()).toEqual({ user: "owner", nickname: "Sammler", binders: [{ id: "public", name: "Tauschbinder" }] });
});
test("private audience at profile level is not expanded by a public binder", async () => {
  profile.mockResolvedValue({ id: "owner", nickname: "Sammler", profile_visibility: "followers" });
  expect((await (await GET(req())).json()).binders).toEqual([]);
  expect(binders).not.toHaveBeenCalled();
});
test("requires real signed-in account and matching published DAS K event", async () => {
  profile.mockResolvedValueOnce(null);
  expect((await GET(req())).status).toBe(401);
  event.mockResolvedValueOnce({ published: false, website_url: "https://www.tracacon.de/event/new-year-cardshow-9/register" });
  expect((await GET(req())).status).toBe(404);
  expect((await GET(req("not-an-event"))).status).toBe(400);
  vi.stubEnv("RUNDGANG_TEST", "0");
  expect((await GET(req())).status).toBe(404);
  expect(binders).not.toHaveBeenCalled();
});
