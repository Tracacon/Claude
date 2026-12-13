import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../../src/app/api/community/new-members/route";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: {} }) }));
vi.mock("@/lib/env", () => ({ isSupabaseConfigured: () => true, supabaseEnv: () => ({ url: "https://example.test", key: "public-test" }) }));

const request = (origin?: string) =>
  new Request("https://app.example.test/api/community/new-members", { headers: origin ? { Origin: origin } : {} });

describe("Öffentliche Community-Daten für tracacon.de", () => {
  beforeEach(() => {
    rpc.mockReset();
  });

  it("liefert nur validierte Nicknames, ohne Cookies oder Zugriffsdaten zu senden", async () => {
    rpc.mockResolvedValue({
      data: [
        { nickname: "Neuling.42", email: "private@example.test", created_at: "private", id: "private", avatar_id: "private" },
        { nickname: "<private>" },
        { avatar_id: "private" },
      ],
      error: null,
    });
    const res = await GET(request("https://www.tracacon.de"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://www.tracacon.de");
    expect(res.headers.get("Access-Control-Allow-Credentials")).toBeNull();
    expect(res.headers.get("Vary")).toBe("Origin");
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ members: [{ nickname: "Neuling.42" }] });
    expect(rpc).toHaveBeenCalledWith("website_new_members");
  });

  it("lehnt andere Webseiten ab, bevor die Datenbank angefragt wird", async () => {
    const res = await GET(request("https://other.example.test"));
    expect(res.status).toBe(403);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("liefert bei fehlender Migration einen leeren, sicheren Ausweichzustand", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "private database error" } });
    const res = await GET(request("https://tracacon.de"));
    expect(res.status).toBe(503);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("https://tracacon.de");
    expect(await res.json()).toEqual({ members: [] });
  });
});
