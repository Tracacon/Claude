import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ signInWithPassword: vi.fn(), signUp: vi.fn(), resend: vi.fn(), signInWithOtp: vi.fn() }));
const allowed = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ RedirectType: { replace: "replace" } }));
vi.mock("next-intl/server", () => ({ getLocale: async () => "de" }));
vi.mock("@/i18n/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/post-login", () => ({ postLoginDestination: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getSessionUser: async () => null }));
vi.mock("@/lib/dealer-portal-server", () => ({ dealerCodeAllowed: allowed }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth }) }));

import { register, requestResetCode, resendRegistration, signInWithPassword } from "@/lib/actions/auth";
import { dealerLogin } from "@/lib/actions/dealer-login";
import { botCheckKey, botToken } from "@/lib/bot-check";

const form = (values: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) fd.set(k, v);
  return fd;
};
const email = "test@example.org";
const secret = crypto.randomUUID();
const signup = { email, nickname: "Sammler", password: secret, password2: secret, confirmAge: "on", acceptTerms: "on" };
const failed = { data: { user: null, session: null }, error: { status: 400, code: "captcha_failed" } };

beforeEach(() => {
  vi.resetAllMocks();
  for (const f of Object.values(auth)) f.mockResolvedValue(failed);
});
afterEach(() => vi.unstubAllEnvs());

describe("Schutz vor Bots", () => {
  it("ist ohne Websiteschlüssel aus", () => {
    vi.stubEnv("TURNSTILE_SITE_KEY", " ");
    expect(botCheckKey()).toBeNull();
    vi.stubEnv("TURNSTILE_SITE_KEY", "abc");
    expect(botCheckKey()).toBe("abc");
  });

  it("nimmt nur ein brauchbares Ergebnis an", () => {
    expect(botToken(form({ bot_token: "x" }))).toBe("x");
    expect(botToken(form({ bot_token: "" }))).toBeUndefined();
    expect(botToken(form({ bot_token: "x".repeat(2049) }))).toBeUndefined();
    expect(botToken(form({}))).toBeUndefined();
  });

  it("gibt das Ergebnis bei jedem Weg an Supabase weiter und meldet eine Ablehnung", async () => {
    const t = { bot_token: "tok" };
    const opts = expect.objectContaining({ options: expect.objectContaining({ captchaToken: "tok" }) });
    expect((await signInWithPassword({}, form({ email, password: secret, ...t }))).errors?._form).toBe("bot_check_failed");
    expect(auth.signInWithPassword).toHaveBeenCalledWith(opts);
    expect((await register({ step: "form" }, form({ ...signup, ...t }))).errors?._form).toBe("bot_check_failed");
    expect(auth.signUp).toHaveBeenCalledWith(opts);
    const resent = await resendRegistration({ step: "code" }, form({ email, ...t }));
    expect(resent).toMatchObject({ step: "code", errors: { token: "bot_check_failed" } });
    expect(resent.resent).toBeUndefined();
    expect(auth.resend).toHaveBeenCalledWith(opts);
    expect(await requestResetCode({ step: "email" }, form({ email, ...t }))).toMatchObject({ step: "email", errors: { _form: "bot_check_failed" } });
    expect(auth.signInWithOtp).toHaveBeenCalledWith(opts);
  });

  it("verrät beim Händlerzugang nicht, ob es die Adresse gibt", async () => {
    vi.stubEnv("TRACACON_DEALER_PORTAL", "active");
    vi.stubEnv("TURNSTILE_SITE_KEY", "abc");
    allowed.mockResolvedValue(true);
    expect((await dealerLogin({ step: "email" }, form({ email, intent: "send" }))).problem).toBe("botError");
    expect(allowed).not.toHaveBeenCalled();
    await dealerLogin({ step: "email" }, form({ email, intent: "send", bot_token: "tok" }));
    expect(auth.signInWithOtp).toHaveBeenCalledWith({ email, options: { shouldCreateUser: true, captchaToken: "tok" } });
  });
});
