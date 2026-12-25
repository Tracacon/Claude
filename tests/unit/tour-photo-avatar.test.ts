import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readPhotoAvatar } from "../../src/lib/tour-photo-avatar";

const f = vi.hoisted(() => ({ profile: vi.fn(), ai: vi.fn(), perUser: vi.fn(), total: vi.fn(), daily: vi.fn(), envExtra: {} as Record<string, string | undefined> }));
vi.mock("@/lib/auth", () => ({ getMyProfile: f.profile }));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: {
  RUNDGANG_FOTO_KONTINGENT: { idFromName: () => "quota", get: () => ({ reserve: f.daily }) },
  AI: { run: f.ai }, RL_RUNDGANG_FOTO: { limit: f.perUser }, RL_RUNDGANG_FOTO_GESAMT: { limit: f.total },
  ...f.envExtra,
} }) }));
import { GET, POST } from "../../src/app/api/rundgang/figur/route";

const app = "https://tracacon.example";
const model = { shirt: "koralle", hair: "schwarz", style: "kappe", glasses: true };
function upload(origin = app, size = 300, art = false, contentType = "image/jpeg") {
  const img = new Uint8Array(size);
  img.set([255, 216]); img.set([255, 217], size - 2);
  return new Request(app + "/api/rundgang/figur" + (art ? "?bild=1" : ""), { method: "POST", headers: { Origin: origin, "Content-Type": contentType }, body: img });
}

beforeEach(() => {
  vi.stubEnv("RUNDGANG_TEST", "1");
  vi.stubEnv("RUNDGANG_FOTO_TEST", "1");
  f.envExtra = {};
  f.profile.mockResolvedValue({ id: "mitglied", nickname: "Sammler", role: "member", age_confirmed_at: "2026-12-01T10:00:00Z", terms_accepted_at: "2026-12-01T10:00:00Z" });
  f.ai.mockResolvedValue({ response: JSON.stringify(model) });
  f.perUser.mockResolvedValue({ success: true });
  f.total.mockResolvedValue({ success: true });
  f.daily.mockResolvedValue(true);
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
    f.profile.mockResolvedValue({ id: role, nickname: "Sammler", role, age_confirmed_at: "2026-12-01T10:00:00Z", terms_accepted_at: "2026-12-01T10:00:00Z" });
    expect((await GET()).status).toBe(200);
    const res = await POST(upload());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await res.json()).toEqual(model);
    expect(f.perUser).toHaveBeenCalledWith({ key: role });
  });
  it("sendet nur die Bildvorlage an Google und liefert die Vorschau", async () => {
    const image = "a".repeat(240);
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ output_image: { data: image } }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await POST(upload(app, 300, true));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ image });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/interactions");
    expect(init.headers["x-goog-api-key"]).toBe("test-key");
    const sent = JSON.parse(init.body);
    expect(sent.model).toBe("gemini-nano-banana-3");
    expect(sent.store).toBe(false);
    expect(sent.input[0].text).toContain("complete the missing lower body");
    expect(f.ai).not.toHaveBeenCalled();
    expect(f.daily).toHaveBeenCalledWith("mitglied");
    vi.unstubAllGlobals();
  });
  it("liest REST-Antworten aus model_output-steps, outputs und interaction.output_image und verwirft Nicht-Ausgabeschritte", async () => {
    const first = "a".repeat(240);
    const second = "b".repeat(240);
    const third = "c".repeat(240);
    const echoedInput = "d".repeat(240);
    f.envExtra = { GEMINI_API_KEY: "  cf-secret  ", GEMINI_BILD_MODELL: "gemini-nano-banana-3-test" };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({
        steps: [
          { type: "user_input", content: [{ type: "image", mime_type: "image/jpeg", data: echoedInput }] },
          { type: "model_output", content: [{ type: "text", text: "ok" }, { type: "image", mime_type: "image/png", data: first }] },
        ],
      }))
      .mockResolvedValueOnce(Response.json({
        steps: [
          { type: "user_input", content: [{ type: "image", mime_type: "image/jpeg", data: echoedInput }] },
          { type: "thought", content: [{ type: "image", mime_type: "image/png", data: echoedInput }] },
        ],
      }))
      .mockResolvedValueOnce(Response.json({
        outputs: [{ type: "image", mime_type: "image/png", data: second }],
      }))
      .mockResolvedValueOnce(Response.json({
        interaction: { output_image: { data: third } },
      }));
    vi.stubGlobal("fetch", fetchMock);

    const r1 = await POST(upload(app, 300, true, "image/jpeg; charset=utf-8"));
    expect(r1.status).toBe(200);
    expect(await r1.json()).toEqual({ image: first });
    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers["x-goog-api-key"]).toBe("cf-secret");
    const sent = JSON.parse(init.body);
    expect(sent.model).toBe("gemini-nano-banana-3-test");
    expect(sent.store).toBe(false);

    const nonModelStep = await POST(upload(app, 300, true));
    expect(nonModelStep.status).toBe(502);
    expect(await nonModelStep.json()).toEqual({ code: "ai_empty" });

    const r2 = await POST(upload(app, 300, true));
    expect(r2.status).toBe(200);
    expect(await r2.json()).toEqual({ image: second });

    const r3 = await POST(upload(app, 300, true));
    expect(r3.status).toBe(200);
    expect(await r3.json()).toEqual({ image: third });
    vi.unstubAllGlobals();
  });
  it("meldet über GET, ob die Google-Bildfigur konfiguriert ist", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const withoutKey = await GET();
    expect(withoutKey.status).toBe(200);
    expect(await withoutKey.json()).toEqual({ enabled: true, artEnabled: false });

    f.envExtra = { GEMINI_API_KEY: "cf-secret" };
    const withKey = await GET();
    expect(withKey.status).toBe(200);
    expect(await withKey.json()).toEqual({ enabled: true, artEnabled: true });
  });
  it("unterscheidet leere Bildantwort und Dienstfehler ohne Rohdetails", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ output_text: "kein Bild" })).mockRejectedValueOnce(new Error("details nicht an den Browser")));
    const empty = await POST(upload(app, 300, true));
    expect(empty.status).toBe(502);
    expect(await empty.json()).toEqual({ code: "ai_empty" });
    const failed = await POST(upload(app, 300, true));
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ code: "ai_unavailable" });
    vi.unstubAllGlobals();
  });
  it("verbraucht ohne Google-Schlüssel kein Tageskontingent", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const res = await POST(upload(app, 300, true));
    expect(res.status).toBe(503);
    expect(f.daily).not.toHaveBeenCalled();
  });
  it("blockiert Gäste, unvollständige Profile und fremde Origins", async () => {
    f.profile.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "neu", nickname: null });
    expect((await POST(upload())).status).toBe(401);
    expect((await POST(upload())).status).toBe(403);
    expect((await POST(upload("https://fremd.example"))).status).toBe(403);
    expect(f.ai).not.toHaveBeenCalled();
  });
  it("sperrt KI-Foto, bevor Kontoalter und Regeln bestätigt sind", async () => {
    for (const profile of [
      { id: "neu", nickname: "Name", age_confirmed_at: null, terms_accepted_at: "now" },
      { id: "neu", nickname: "Name", age_confirmed_at: "now", terms_accepted_at: null },
    ]) {
      f.profile.mockResolvedValue(profile);
      expect((await GET()).status).toBe(403);
      expect((await POST(upload())).status).toBe(403);
    }
    expect(f.ai).not.toHaveBeenCalled();
    expect(f.daily).not.toHaveBeenCalled();
    expect(f.perUser).not.toHaveBeenCalled();
  });
  it("blockiert große Bilder und limitierte Anfragen vor der KI", async () => {
    expect((await POST(upload(app, 350_001))).status).toBe(413);
    f.total.mockResolvedValueOnce({ success: false });
    expect((await POST(upload())).status).toBe(429);
    expect(f.ai).not.toHaveBeenCalled();
  });
  it("berechnet das Tageslimit vor der KI und meldet es getrennt", async () => {
    f.daily.mockResolvedValueOnce(false);
    const res = await POST(upload());
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ code: "daily_limit" });
    expect(f.daily).toHaveBeenCalledWith("mitglied");
    expect(f.ai).not.toHaveBeenCalled();
  });
  it("ruft die KI bei defektem Tageszähler nicht auf", async () => {
    f.daily.mockRejectedValueOnce(new Error("quota offline"));
    const res = await POST(upload());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ code: "quota_unavailable" });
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
