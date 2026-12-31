import { describe, expect, it } from "vitest";
import { googleBrowserHandoffPath, isEmbeddedAuthBrowser } from "@/lib/google-browser";

describe("Google sign-in browser context", () => {
  const android = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
  const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  it.each([android, ios, ios.replace(" Safari/604.1", ""), "Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36", "", null])("allows full browsers or unknown context: %s", ua => {
    expect(isEmbeddedAuthBrowser(ua)).toBe(false);
  });
  it.each([android + " Instagram 360.0", ios + " FBAN/FBIOS;FBAV/2", "Mozilla/5.0 (Linux; Android 13; Pixel; wv) AppleWebKit/537.36 Version/4.0 Chrome/131 Mobile Safari/537.36", ios + " TikTok", ios + " Line/13.0", "WKWebView"])("recognises embedded browser: %s", ua => {
    expect(isEmbeddedAuthBrowser(ua)).toBe(true);
  });
  it("only generates fixed scanner or sign-in routes, no credentials or arbitrary return URL", () => {
    expect(googleBrowserHandoffPath("de", "neu", true)).toBe("/de/messepass/preis?konto=neu");
    expect(googleBrowserHandoffPath("en", "login", true)).toBe("/en/messepass/preis?konto=login");
    expect(googleBrowserHandoffPath("https://evil.example/", "login", false)).toBe("/de/anmelden");
    expect(googleBrowserHandoffPath("en", "neu", false)).toBe("/en/registrieren");
  });
});
