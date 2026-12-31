// Termine müssen in der deutschen Fassung geholt werden, sonst liefert Odoo die Sprache des API-Benutzers.
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOdooEvents } from "@/lib/odoo";

vi.mock("server-only", () => ({}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Sprache der Termine aus Odoo", () => {
  it("holt die deutsche Beschreibung, auch wenn der API-Benutzer eine andere Sprache hat", async () => {
    vi.stubEnv("ODOO_URL", "https://odoo.invalid");
    vi.stubEnv("ODOO_API_KEY", "test");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const day = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 19).replace("T", " ");
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as { context?: { lang?: string } };
      if (url.endsWith("/event.event/fields_get")) {
        return Response.json({ name: { type: "char" }, date_begin: { type: "datetime" }, date_end: { type: "datetime" }, description: { type: "html" } });
      }
      if (url.endsWith("/event.event/search_read")) {
        const bis = body.context?.lang === "de_DE" ? "18:00" : "17:00";
        return Response.json([{ id: 23, name: "Filder Cup", date_begin: day(20), date_end: day(21), description: `<p>Cardshow: 10:00–${bis} Uhr</p>` }]);
      }
      return new Response("", { status: 500 });
    }));
    const [event] = await fetchOdooEvents(new Date("2026-01-01"));
    expect(JSON.stringify(event.details?.description)).toContain("10:00–18:00 Uhr");
  });
});
