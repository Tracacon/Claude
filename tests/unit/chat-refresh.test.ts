import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createVisibleRefreshQueue, startVisiblePolling } from "@/lib/chat-refresh";

class Page extends EventTarget {
  visibilityState: DocumentVisibilityState = "visible";
  visibility(state: DocumentVisibilityState) {
    this.visibilityState = state;
    this.dispatchEvent(new Event("visibilitychange"));
  }
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("sichtbares Chat-Nachladen", () => {
  it("verbraucht während einer Stunde verdeckter App keine Abfragen, holt nach Rückkehr sofort nach", async () => {
    const page = new Page();
    const read = vi.fn(async () => {});
    const poller = startVisiblePolling(read, () => 4000, page as unknown as Document);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(read).toHaveBeenCalledTimes(3);
    page.visibility("hidden");
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(read).toHaveBeenCalledTimes(3); // vorher: weitere 900 Abfragen
    page.visibility("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(4000);
    expect(read).toHaveBeenCalledTimes(5);
    poller.dispose();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(read).toHaveBeenCalledTimes(5);
  });

  it("hat bei langsamem Netz höchstens eine aktive Anfrage, bündelt Reconnect-Signale", async () => {
    const page = new Page();
    let active = 0, peak = 0;
    const read = vi.fn(async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 12_000));
      active--;
    });
    let interval = 4000;
    const poller = startVisiblePolling(read, () => interval, page as unknown as Document);
    await vi.advanceTimersByTimeAsync(4000);
    expect(read).toHaveBeenCalledTimes(1);
    interval = 30_000;
    poller.reschedule();
    for (let i = 0; i < 10; i++) poller.refresh();
    await vi.advanceTimersByTimeAsync(12_000);
    expect(read).toHaveBeenCalledTimes(2);
    expect(peak).toBe(1);
    await vi.advanceTimersByTimeAsync(12_000);
    expect(active).toBe(0);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(read).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(read).toHaveBeenCalledTimes(3);
    poller.dispose();
  });

  it("bricht verdeckte oder verlassene Abfragen ab; Rückkehr während eines Abbruchs wird nicht verschluckt", async () => {
    const page = new Page();
    const requests: AbortSignal[] = [];
    let finish: (() => void) | undefined;
    const read = vi.fn((signal: AbortSignal) => {
      requests.push(signal);
      return new Promise<void>(resolve => { finish = resolve; });
    });
    const poller = startVisiblePolling(read, () => 4000, page as unknown as Document);
    poller.refresh();
    page.visibility("hidden");
    expect(requests[0].aborted).toBe(true);
    page.visibility("visible");
    expect(read).toHaveBeenCalledTimes(1); // warten, bis der abgebrochene Request beendet ist
    finish?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(read).toHaveBeenCalledTimes(2);
    poller.dispose();
    expect(requests[1].aborted).toBe(true);
    finish?.();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("wiederholt die nächste Abfrage nach einem Fehler ohne unhandled rejection", async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error("net")).mockResolvedValueOnce(undefined);
    const poller = startVisiblePolling(read, () => 4000, new Page() as unknown as Document);
    await vi.advanceTimersByTimeAsync(8000);
    expect(read).toHaveBeenCalledTimes(2);
    poller.dispose();
  });
});

describe("Postfach-Refresh", () => {
  it("bündelt 40 neue Nachrichten in einem Refresh, ignoriert Hintergrundtab", async () => {
    const refresh = vi.fn();
    const page = new Page();
    const queue = createVisibleRefreshQueue(refresh, page);
    for (let i = 0; i < 40; i++) queue.request();
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).toHaveBeenCalledTimes(1);
    queue.request();
    page.visibility("hidden");
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 40; i++) queue.request();
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).toHaveBeenCalledTimes(1);
    page.visibility("visible");
    queue.request();
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).toHaveBeenCalledTimes(2);
    queue.request();
    queue.dispose();
    await vi.advanceTimersByTimeAsync(300);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
