import { describe, expect, it, vi } from "vitest";
import { register } from "@/lib/actions/auth";

const { signUp } = vi.hoisted(() => ({ signUp: vi.fn() }));
vi.mock("next-intl/server", () => ({ getLocale: () => "de" }));
vi.mock("@/i18n/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/checkin", () => ({ takePendingCheckin: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => ({ auth: { signUp } }) }));

function form() {
  const values = new FormData();
  values.set("email", "test@example.test");
  values.set("nickname", "Testname");
  values.set("password", "Muster-Passwort-2027");
  values.set("password2", "Muster-Passwort-2027");
  values.set("confirmAge", "on");
  values.set("acceptTerms", "on");
  return values;
}

describe("Registrierung", () => {
  it.each([
    { data: { user: { identities: [{}] }, session: null }, error: null },
    { data: { user: { identities: [] }, session: null }, error: null },
    { data: null, error: { code: "email_exists" } },
    { data: null, error: { code: "user_already_exists" } },
  ])("liefert immer denselben Codeschritt für neue und bestehende Konten (%#)", async result => {
    signUp.mockResolvedValueOnce(result);
    await expect(register({ step: "form" }, form())).resolves.toEqual({
      step: "code", email: "test@example.test", nickname: "Testname",
    });
  });
});
