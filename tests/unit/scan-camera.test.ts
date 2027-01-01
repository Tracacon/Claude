import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function fakeStream() {
  const track = { enabled: true, muted: false, readyState: "live", getSettings: () => ({}), stop() { this.readyState = "ended"; } };
  return { track, getTracks: () => [track], getVideoTracks: () => [track] };
}

describe("Kamera des Scanners", () => {
  let streams: ReturnType<typeof fakeStream>[];
  let ask: ReturnType<typeof vi.fn>;
  let cam: typeof import("@/lib/scan-camera");

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    streams = [];
    ask = vi.fn(async () => { const s = fakeStream(); streams.push(s); return s; });
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: ask } });
    cam = await import("@/lib/scan-camera");
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("fragt nach dem Verlassen nicht noch einmal", async () => {
    await cam.openCamera({ video: true });
    cam.parkCamera();
    expect(streams[0].track).toMatchObject({ enabled: false, readyState: "live" });
    await cam.openCamera({ video: true });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(streams[0].track.enabled).toBe(true);
    await vi.advanceTimersByTimeAsync(cam.PARK_MS * 2);
    expect(streams[0].track.readyState).toBe("live");
  });

  it("beendet die Kamera gleich nach dem Verlassen, auf dem iPhone etwas später", async () => {
    await cam.openCamera({ video: true });
    cam.leaveCamera();
    expect(streams[0].track.enabled).toBe(false);
    await vi.advanceTimersByTimeAsync(cam.LEAVE_MS);
    expect(streams[0].track.readyState).toBe("ended");

    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: ask }, userAgent: "iPhone" });
    await cam.openCamera({ video: true });
    cam.leaveCamera();
    await vi.advanceTimersByTimeAsync(cam.LEAVE_MS);
    expect(streams[1].track).toMatchObject({ enabled: false, readyState: "live" });
    await vi.advanceTimersByTimeAsync(cam.LEAVE_IOS_MS);
    expect(streams[1].track.readyState).toBe("ended");
  });

  it("beendet auch eine erst nach dem Verlassen erlaubte Kamera", async () => {
    const late = cam.openCamera({ video: true });
    cam.leaveCamera();
    await late;
    await vi.advanceTimersByTimeAsync(cam.LEAVE_MS);
    expect(streams[0].track.readyState).toBe("ended");
  });

  it("geht nach einer Weile ohne Scan ganz aus", async () => {
    await cam.openCamera({ video: true });
    cam.parkCamera();
    await vi.advanceTimersByTimeAsync(cam.PARK_MS);
    expect(streams[0].track.readyState).toBe("ended");
    await cam.openCamera({ video: true });
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it("hält eine zu spät erlaubte Kamera an und fragt bei zwei Starts nur einmal", async () => {
    const a = cam.openCamera({ video: true });
    const b = cam.openCamera({ video: true });
    cam.parkCamera();
    await Promise.all([a, b]);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(streams[0].track.enabled).toBe(false);
  });

  it("wartet kurz auf eine unterbrochene Kamera", async () => {
    await cam.openCamera({ video: true });
    cam.parkCamera();
    streams[0].track.muted = true;
    const again = cam.openCamera({ video: true });
    await vi.advanceTimersByTimeAsync(300);
    streams[0].track.muted = false;
    await vi.advanceTimersByTimeAsync(300);
    await again;
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("fragt nach einer Ablehnung beim nächsten Versuch neu", async () => {
    ask.mockRejectedValueOnce(new Error("NotAllowed"));
    await expect(cam.openCamera({ video: true })).rejects.toThrow();
    await cam.openCamera({ video: true });
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
