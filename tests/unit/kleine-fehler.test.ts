import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { safeDecode } from "@/lib/safe-decode";

describe("Adressteile lesbar machen", () => {
  it("wandelt um und stürzt bei kaputten Zeichen nicht ab", () => {
    expect(safeDecode("m%C3%BCller")).toBe("müller");
    expect(safeDecode("%E0%A4%A")).toBe("%E0%A4%A");
  });
});

/** public/sw.js mit nachgebauten Fenstern ausführen und auf eine Mitteilung tippen */
async function tap(windows: { url: string; navigate?: () => Promise<unknown> }[]) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const clients = windows.map((w) => ({ url: w.url, navigate: vi.fn(w.navigate ?? (async () => null)), focus: vi.fn(async () => null) }));
  const openWindow = vi.fn(async () => null);
  const matchAll = vi.fn(async () => clients);
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL, Promise,
    self: {
      addEventListener: (name: string, fn: (e: unknown) => void) => (handlers[name] = fn),
      location: { origin: "https://app.example.com" },
      clients: { matchAll, openWindow },
    },
  });
  let done: Promise<unknown> = Promise.resolve();
  handlers.notificationclick({ notification: { close() {}, data: { url: "/de/nachrichten" } }, waitUntil: (p: Promise<unknown>) => (done = p) });
  await done;
  return { clients, openWindow, matchAll };
}

describe("Mitteilung antippen", () => {
  it("leitet das offene Fenster weiter und holt es nach vorn, auch wenn das Weiterleiten scheitert", async () => {
    const r = await tap([{ url: "https://app.example.com/de", navigate: async () => { throw new TypeError("Netz weg"); } }]);
    expect(r.clients[0].navigate).toHaveBeenCalledWith("https://app.example.com/de/nachrichten");
    expect(r.clients[0].focus).toHaveBeenCalledOnce();
    expect(r.openWindow).not.toHaveBeenCalled();
  });
  it("öffnet ein neues Fenster, wenn keins gesteuert wird", async () => {
    const r = await tap([]);
    expect(r.openWindow).toHaveBeenCalledWith("https://app.example.com/de/nachrichten");
    expect(r.matchAll).toHaveBeenCalledWith({ type: "window" }); // nicht steuerbare Fenster bleiben außen vor
  });
});
