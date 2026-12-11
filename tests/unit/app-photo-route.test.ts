import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/media/[bucket]/[owner]/[file]/route";

const { rpc, download, from } = vi.hoisted(() => ({ rpc: vi.fn(), download: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({ rpc, storage: { from } }),
}));

const owner = "61f30000-0000-4201-8000-000000000001";
const file = "61f30000-0000-4201-8000-000000000002_t.jpg";
const request = new Request("https://example.test/api/media/listing-photos/test");
const responseFor = (bucket: string) => GET(request, { params: Promise.resolve({ bucket, owner, file }) });

describe("Bildabruf der App", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    rpc.mockResolvedValue({ data: true, error: null });
    from.mockReturnValue({ download });
    download.mockResolvedValue({ data: new Blob(["test"], { type: "image/jpeg" }) });
  });

  it("liefert erlaubte Bilder mit privatem Browsercache", async () => {
    const response = await responseFor("listing-photos");
    expect(rpc).toHaveBeenCalledWith("can_read_app_photo", { p_bucket: "listing-photos", p_path: `${owner}/${file}` });
    expect(response.status).toBe(200);
    expect(response.headers.get("vary")).toBe("Cookie");
    expect(response.headers.get("cache-control")).toBe("private, max-age=300, must-revalidate");
    expect(response.headers.get("content-type")).toBe("image/jpeg");
  });

  it("fragt andere Bildspeicher nicht an", async () => {
    expect((await responseFor("avatars")).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });

  it("lädt bei fehlender Freigabe keine Datei", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    const response = await responseFor("post-photos");
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(download).not.toHaveBeenCalled();
  });

  it("liefert keine fremden Dateitypen als Bild aus", async () => {
    download.mockResolvedValue({ data: new Blob(["test"], { type: "text/plain" }) });
    expect((await responseFor("post-photos")).status).toBe(404);
  });
});
