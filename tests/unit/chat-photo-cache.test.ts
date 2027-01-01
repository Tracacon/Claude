import { describe, expect, it, vi } from "vitest";
import { createChatPhotoCache } from "@/lib/chat-photo-cache";

describe("private Chat-Foto-Adressen", () => {
  it("bündelt parallele beziehungsweise wiederholte Signatur-Anfragen", async () => {
    const cache = createChatPhotoCache();
    const sign = vi.fn(async () => "signed");
    const a = cache.get("chat/photo.jpg", sign);
    const b = cache.get("chat/photo.jpg", sign);
    expect(a).toBe(b);
    expect(await a).toBe("signed");
    expect(await cache.get("chat/photo.jpg", sign)).toBe("signed");
    expect(sign).toHaveBeenCalledTimes(1);
  });

  it("versucht eine fehlende oder fehlgeschlagene Signatur erneut", async () => {
    const cache = createChatPhotoCache();
    const sign = vi.fn<() => Promise<string | null>>().mockRejectedValueOnce(new Error("net")).mockResolvedValueOnce(null).mockResolvedValueOnce("ok");
    expect(await cache.get("chat/photo.jpg", sign)).toBeNull();
    expect(await cache.get("chat/photo.jpg", sign)).toBeNull();
    expect(await cache.get("chat/photo.jpg", sign)).toBe("ok");
    expect(sign).toHaveBeenCalledTimes(3);
  });

  it("erneuert vor Ablauf, und getrennte Chat-Mounts teilen keine signierten URLs", async () => {
    let time = 0;
    const cache = createChatPhotoCache(() => time);
    const sign = vi.fn(async () => "signed");
    await cache.get("chat/photo.jpg", sign);
    time = 54 * 60_000;
    await cache.get("chat/photo.jpg", sign);
    expect(sign).toHaveBeenCalledTimes(1);
    time = 55 * 60_000;
    await cache.get("chat/photo.jpg", sign);
    expect(sign).toHaveBeenCalledTimes(2);
    const otherViewer = createChatPhotoCache(() => time);
    await otherViewer.get("chat/photo.jpg", sign);
    expect(sign).toHaveBeenCalledTimes(3);
  });
});
