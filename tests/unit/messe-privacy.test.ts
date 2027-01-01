import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import de from "../../messages/de.json";
import en from "../../messages/en.json";
import MesseScanPage from "@/app/[locale]/scannen/messe/page";

type Lang = "de" | "en";
const state = vi.hoisted(() => ({ locale: "de" as Lang, remaining: 50 as number | null }));
const dictionaries = { de, en };

vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: Lang) => { state.locale = locale; },
  getTranslations: async () => (key: keyof typeof de.GuestScan) => dictionaries[state.locale].GuestScan[key],
}));
vi.mock("@/lib/messe-scan", () => ({ messeScanLeft: async () => state.remaining }));
vi.mock("@/components/scan/scan-mode-loader", () => ({
  ScanModeLoader: ({ left, guest, messe }: { left: number; guest: boolean; messe: boolean }) =>
    createElement("div", { "data-remaining": left, "data-guest": guest, "data-messe": messe }),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, ...props }: { children: ReactNode; href: string }) =>
    createElement("a", props, children),
}));

describe("Datenschutzhinweis beim Messe-Preischeck", () => {
  beforeEach(() => { state.remaining = 50; });
  it.each(["de", "en"] as const)("shows privacy link on the active %s QR destination", async (locale) => {
    const html = renderToStaticMarkup(await MesseScanPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({}) }));
    expect(html).toContain('data-remaining="50"');
    expect(html).toContain('data-guest="true"');
    expect(html).toContain('data-messe="true"');
    expect(html).toContain('href="/datenschutz"');
    expect(html).toContain(dictionaries[locale].GuestScan.messePrivacy);
  });
  it.each(["de", "en"] as const)("keeps privacy notice available when the %s event grant is unavailable", async (locale) => {
    state.remaining = null;
    const html = renderToStaticMarkup(await MesseScanPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({}) }));
    expect(html).not.toContain('data-remaining');
    expect(html).toContain(dictionaries[locale].GuestScan.messeClosed);
    expect(html).toContain('href="/datenschutz"');
  });
  it.each(["de", "en"] as const)("states actual cookie lifetime, attempt quota and retention in %s", (locale) => {
    const scanner = dictionaries[locale].Privacy.sections.find((s) => s.h === (locale === "de" ? "Kartenscanner" : "Card scanner"));
    const notice = scanner?.p.find((p) => p.startsWith(locale === "de" ? "Kostenloser Messe-Preischeck" : "Free event price check")) ?? "";
    expect(notice).toContain("50");
    expect(notice).toContain(locale === "de" ? "24 Stunden" : "24 hours");
    expect(notice).toContain(locale === "de" ? "drei Minuten" : "three minutes");
    expect(notice).toContain(locale === "de" ? "administrativen Bereinigung" : "administrative cleanup");
    expect(notice).toContain(locale === "de" ? "Messe-Konfiguration" : "event configuration");
  });
});
