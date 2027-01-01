// Viele Gäste hinter einer Internetadresse, Wiederholung nach Netzabbruch, Listen über 1.000 Zeilen
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { allRows, ROWS_PER_PAGE } from "@/lib/all-rows";
import { issueAttempt, storedAttempt } from "@/lib/issue-retry";
import { checkRateLimit, type Limiters } from "@/lib/rate-limit";
import { validDeskCode } from "@/lib/desk-wait";

describe("Hallen-WLAN", () => {
  const live = readFileSync("wrangler.jsonc", "utf8").split('"env"')[0];
  const NAMES = ["RL_USER_READ", "RL_USER_WRITE", "RL_ANON_READ", "RL_ANON_WRITE", "RL_IP_FLOOD", "RL_MESSE_SCAN"] as const;
  /** Zähler einer einzelnen Minute mit den echten Grenzen aus wrangler.jsonc */
  function minute(change: Partial<Record<(typeof NAMES)[number], number>> = {}): Limiters {
    return Object.fromEntries(NAMES.map((name) => {
      const max = change[name] ?? Number(new RegExp(`"${name}"[^}]*"limit": (\\d+)`).exec(live)![1]);
      const used = new Map<string, number>();
      return [name, { limit: async ({ key }: { key: string }) => {
        const n = (used.get(key) ?? 0) + 1;
        used.set(key, n);
        return { success: n <= max };
      } }];
    }));
  }
  const ip = "203.0.113.7";
  /** 500 Gäste in derselben Minute: Startseite mit Vorladen (höchster Wert, 18), 10 Scans, jeder zweite löst einen Warteplatz ein */
  async function burst(env: Limiters) {
    let blocked = 0;
    const send = async (method: string, messeGuest: string | null = null) => {
      if (!await checkRateLimit(env, { method, ip, userId: null, messeGuest })) blocked++;
    };
    for (let guest = 0; guest < 500; guest++) {
      for (let i = 0; i < 18; i++) await send("GET");
      for (let i = 0; i < 10; i++) await send("POST", `gast-${guest}`);
      if (guest % 2) await send("POST");
    }
    return blocked;
  }

  it("lässt 500 gleichzeitig ankommende Gäste über eine Adresse durch", async () => {
    expect(await burst(minute())).toBe(0);
  });
  it("mit den alten Grenzen wären Tausende Anfragen abgewiesen worden", async () => {
    expect(await burst(minute({ RL_ANON_READ: 1200, RL_ANON_WRITE: 120, RL_IP_FLOOD: 4000 }))).toBeGreaterThan(7000);
  });
  it("bremst einen einzelnen Gast beim Scannen weiter nach 30 und ungezügeltes Schreiben nach 300", async () => {
    const env = minute();
    const tries = async (n: number, messeGuest: string | null) => {
      let ok = 0;
      for (let i = 0; i < n; i++) if (await checkRateLimit(env, { method: "POST", ip, userId: null, messeGuest })) ok++;
      return ok;
    };
    expect(await tries(50, "einer")).toBe(30);
    expect(await tries(500, null)).toBe(300);
  });
});

describe("Ausgabe nach Netzabbruch", () => {
  it("wiederholt dieselbe Gruppe, aber nie für eine andere Personenzahl", () => {
    const first = issueAttempt(null, 2);
    expect(validDeskCode(first.handoff)).toBe(true);
    expect(issueAttempt(first, 2)).toBe(first);
    expect(issueAttempt(JSON.parse(JSON.stringify(first)), 2)).toEqual(first);
    const other = issueAttempt(first, 3);
    expect(other.persons).toBe(3);
    expect(other.request).not.toBe(first.request);
    expect(other.handoff).not.toBe(first.handoff);
  });

  it("liest eine offene Ausgabe nach dem Neuladen wieder ein", () => {
    const first = issueAttempt(null, 4);
    expect(storedAttempt(JSON.stringify(first))).toEqual(first);
    expect(storedAttempt('{"request":"a","code":"b","persons":2}')).toEqual({ request: "a", handoff: "b", persons: 2 }); // alte Fassung
    for (const bad of [null, "", "{", "{}", '{"request":"a","handoff":"b"}']) expect(storedAttempt(bad)).toBeNull();
  });

  it("verwirft unbrauchbare gespeicherte Werte", () => {
    for (const bad of [undefined, {}, "x", { request: "a", code: "b", persons: 1 }]) expect(issueAttempt(bad, 1).persons).toBe(1);
  });
});

describe("Mehr als 1.000 Zeilen", () => {
  const source = (n: number) => vi.fn(async (from: number, to: number) => ({
    data: Array.from({ length: Math.max(0, Math.min(n, to + 1) - from) }, (_, i) => from + i), error: null,
  }));

  it("holt alle Seiten ohne Lücke", async () => {
    for (const n of [0, 999, 1000, 2500]) {
      const { data } = await allRows(source(n));
      expect(data).toEqual(Array.from({ length: n }, (_, i) => i));
    }
    expect(ROWS_PER_PAGE).toBe(1000);
  });

  it("liefert bei einem Fehler keine halbe Liste", async () => {
    const page = vi.fn(async (from: number) => from === 0
      ? { data: Array.from({ length: 1000 }, () => 1), error: null } : { data: null, error: { message: "weg" } });
    expect(await allRows(page)).toEqual({ data: null, error: { message: "weg" } });
  });
});
