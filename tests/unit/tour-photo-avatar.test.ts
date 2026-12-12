import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readPhotoAvatar } from "../../src/lib/tour-photo-avatar";

const f = vi.hoisted(() => ({ profile: vi.fn(), ai: vi.fn(), perUser: vi.fn(), total: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getMyProfile: f.profile }));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: {
  AI: { run: f.ai }, RL_RUNDGANG_FOTO: { limit: f.perUser }, RL_RUNDGANG_FOTO_GESAMT: { limit: f.total },
} }) }));
import { GET, POST } from "../../src/app/api/rundgang/figur/route";

const app = "https://tracacon.example";
const model = { shirt: "koralle", hair: "schwarz", style: "kappe", glasses: true };
function upload(origin = app, size = 300) {
  const img = new Uint8Array(size);
  img.set([255, 216]); img.set([255, 217], size - 2);
  return new Request(app + "/api/rundgang/figur", { method: "POST", headers: { Origin: origin, "Content-Type": "image/jpeg" }, body: img });
}

beforeEach(() => {
  vi.stubEnv("RUNDGANG_TEST", "1");
  vi.stubEnv("RUNDGANG_FOTO_TEST", "1");
  f.profile.mockResolvedValue({ id: "mitglied", nickname: "Sammler", role: "member" });
  f.ai.mockResolvedValue({ response: JSON.stringify(model) });
  f.perUser.mockResolvedValue({ success: true });
  f.total.mockResolvedValue({ success: true });
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

describe("Foto-Avatar", () => {
  it("verwirft Freitext, fremde Werte und ausgeschmückte Attribute", () => {
    expect(readPhotoAvatar("Hallo " + JSON.stringify(model))).toBeNull();
    expect(readPhotoAvatar(JSON.stringify({ ...model, shirt: "<script>" }))).toBeNull();
    expect(readPhotoAvatar(JSON.stringify({ ...model, name: "Rohdaten", skin: "hell" }))).toEqual(model);
    expect(readPhotoAvatar("{}")).toBeNull();
  });
  it.each(["member", "team", "admin"])("funktioniert für vollständige Profile: %s", async role => {
    f.profile.mockResolvedValue({ id: role, nickname: "Sammler", role });
    expect((await GET()).status).toBe(200);
    const res = await POST(upload());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual(model);
    expect(f.perUser).toHaveBeenCalledWith({ key: role });
  });
  it("blockiert Gäste, unvollständige Profile und fremde Origins", async () => {
    f.profile.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "neu", nickname: null });
    expect((await POST(upload())).status).toBe(401);
    expect((await POST(upload())).status).toBe(403);
    expect((await POST(upload("https://fremd.example"))).status).toBe(403);
    expect(f.ai).not.toHaveBeenCalled();
  });
  it("blockiert große Bilder und limitierte Anfragen vor der KI", async () => {
    expect((await POST(upload(app, 350_001))).status).toBe(413);
    f.total.mockResolvedValueOnce({ success: false });
    expect((await POST(upload())).status).toBe(429);
    expect(f.ai).not.toHaveBeenCalled();
  });
  it("bleibt ohne Freigabe und bei schlechter Bildauswertung sicher", async () => {
    vi.stubEnv("RUNDGANG_FOTO_TEST", "0");
    expect((await GET()).status).toBe(404);
    expect((await POST(upload())).status).toBe(404);
    vi.stubEnv("RUNDGANG_FOTO_TEST", "1");
    f.ai.mockResolvedValueOnce({ response: "{}" });
    expect((await POST(upload())).status).toBe(422);
  });
});
