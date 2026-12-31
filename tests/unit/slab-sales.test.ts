import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/card-scan", () => ({ matchReading: async (reading: object) => ({ reading, sure: true, hits: [{ id: "a", name: "Zobiris", name_en: "Sableye", number: "060" }] }) }));

const answer = { cert: "81234567", grade: "10", card: { brand: "POKEMON", subject: "SABLEYE", cardNumber: "060" }, items: [{ saleDate: "2026-12-28", salePrice: 150, marketplace: "eBay" }] };
const rates = "<Cube currency='USD' rate='1.2'/>";
let status = 200;
const calls: string[] = [];

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  status = 200;
  calls.length = 0;
  process.env.COMPSNIPER_API_KEY = " Bearer cs-test ";
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.includes("ecb.europa.eu")) return new Response(rates);
    calls.push(`${url} ${new Headers(init.headers).get("authorization")}`);
    return Response.json(answer, { status });
  });
});
const load = async () => (await import("@/lib/slab-sales")).slabMarket;

describe("Abfrage der letzten Verkäufe", () => {
  it("fragt jede Nummer nur einmal und rechnet mit dem Tageskurs", async () => {
    const slabMarket = await load();
    expect(await slabMarket("PSA", "81234567")).toMatchObject({ usdPerEur: 1.2, market: { sales: [{ usd: 150 }] } });
    await slabMarket("PSA", "81234567");
    expect(calls).toEqual(["https://api.compsniper.com/v1/psa/cert?cert=81234567&count=10 Bearer cs-test"]);
  });
  it("macht nach leerem Kontingent Pause", async () => {
    const slabMarket = await load();
    status = 429;
    expect(await slabMarket("PSA", "81234567")).toBeNull();
    status = 200;
    expect(await slabMarket("PSA", "81234567")).toBeNull();
    expect(calls).toHaveLength(1);
  });
  it("ist ohne Zugang aus", async () => {
    process.env.COMPSNIPER_API_KEY = "";
    expect(await (await load())("PSA", "81234567")).toBeNull();
    expect(calls).toHaveLength(0);
  });
  it("findet die Karte zum QR-Code auch ohne Zugang bei PSA, mit einer einzigen Abfrage", async () => {
    delete process.env.PSA_API_TOKEN;
    const { lookUpSlab } = await import("@/lib/slab-lookup");
    expect(await lookUpSlab("PSA", "81234567")).toMatchObject({ slab: { company: "PSA", name: "SABLEYE", grade: "10", language: "en" }, hits: [{ id: "a" }], sales: { market: { sales: [{ usd: 150 }] } } });
    expect(calls).toHaveLength(1);
  });
});
