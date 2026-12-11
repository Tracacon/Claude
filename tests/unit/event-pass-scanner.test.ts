import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: vi.fn() }));
vi.mock("@/i18n/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import { showEventPriceCheck } from "@/lib/event-pass/scanner";

describe("Preis-Check im Messepass", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the current central permission, not a local role or balance rule", () => {
    const member = { role: "member", nickname: "collector" } as const;
    // Standard: Scanner für alle Mitglieder
    vi.stubEnv("SCANNER_FUER_ALLE", "");
    expect(showEventPriceCheck(null)).toBe(false);
    expect(showEventPriceCheck({ role: "member", nickname: null })).toBe(false);
    expect(showEventPriceCheck(member)).toBe(true);
    // Notschalter: nur noch Team und Admins
    vi.stubEnv("SCANNER_FUER_ALLE", "0");
    expect(showEventPriceCheck(member)).toBe(false);
    expect(showEventPriceCheck({ role: "team", nickname: "staff" })).toBe(true);
  });
});
