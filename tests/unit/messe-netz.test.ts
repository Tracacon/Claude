// Viele Gäste hinter einer Internetadresse, Wiederholung nach Netzabbruch, Listen über 1.000 Zeilen
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { allRows, ROWS_PER_PAGE } from "@/lib/all-rows";
import { issueAttempt } from "@/lib/issue-retry";
import { validDeskCode } from "@/lib/desk-wait";

describe("Hallen-WLAN", () => {
  const live = readFileSync("wrangler.jsonc", "utf8").split('"env"')[0];
  const limit = (name: string) => Number(new RegExp(`"${name}"[^}]*"limit": (\\d+)`).exec(live)?.[1]);

  it("lässt 200 Seitenaufrufe von Gästen pro Minute über eine Adresse zu", () => {
    const requestsPerPage = 28; // höchster gemessener Wert (Marktplatz)
    expect(limit("RL_ANON_READ")).toBeGreaterThanOrEqual(200 * requestsPerPage);
    expect(limit("RL_IP_FLOOD")).toBeGreaterThanOrEqual(2 * limit("RL_ANON_READ"));
    expect(limit("RL_ANON_WRITE")).toBeGreaterThanOrEqual(300);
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
