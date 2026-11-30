import { describe, expect, it } from "vitest";
import { cleanFeedbackPage, describeDevice } from "@/lib/feedback";

describe("cleanFeedbackPage", () => {
  it("nimmt App-Pfade ohne Sprachkürzel", () => {
    expect(cleanFeedbackPage("/de/marktplatz/123")).toBe("/marktplatz/123");
    expect(cleanFeedbackPage("/en")).toBe("/");
    expect(cleanFeedbackPage("/profil?tab=binder")).toBe("/profil?tab=binder");
    expect(cleanFeedbackPage("/details")).toBe("/details");
  });

  it("verwirft fremde Adressen, leere Werte und den Kummerkasten selbst", () => {
    expect(cleanFeedbackPage("https://example.com")).toBeNull();
    expect(cleanFeedbackPage("//example.com")).toBeNull();
    expect(cleanFeedbackPage("")).toBeNull();
    expect(cleanFeedbackPage(null)).toBeNull();
    expect(cleanFeedbackPage("/de/kummerkasten")).toBeNull();
  });

  it("kürzt auf 300 Zeichen", () => {
    expect(cleanFeedbackPage(`/${"a".repeat(400)}`)).toHaveLength(300);
  });
});

describe("describeDevice", () => {
  it("erkennt gängige Handys und Browser", () => {
    expect(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("iPhone · Safari");
    expect(describeDevice("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36")).toBe("Android · Chrome");
    expect(describeDevice("Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 SamsungBrowser/26.0 Chrome/122.0 Mobile Safari/537.36")).toBe("Android · Samsung Internet");
    expect(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0")).toBe("Windows · Edge");
    expect(describeDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 14.0; rv:132.0) Gecko/20100101 Firefox/132.0")).toBe("Mac · Firefox");
  });

  it("gibt nichts zurück, wenn keine Kennung da ist", () => {
    expect(describeDevice(null)).toBeNull();
    expect(describeDevice("")).toBeNull();
  });
});
