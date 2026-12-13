import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({ profile: vi.fn(), set: vi.fn(), del: vi.fn(), cookieReads: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  getMyProfile: mock.profile,
  isViewMode: (view: unknown) => view === "haendler" || view === "besucher",
  VIEW_COOKIE: "ansicht",
}));
vi.mock("next/headers", () => ({ cookies: async () => {
  mock.cookieReads();
  return { set: mock.set, delete: mock.del };
} }));
vi.mock("next-intl/server", () => ({ getLocale: async () => "de" }));
vi.mock("@/i18n/navigation", () => ({
  redirect: ({ href, locale }: { href: string; locale: string }) => {
    throw new Error(`redirect:/${locale}${href}`);
  },
}));

import { setViewMode } from "@/lib/actions/view-mode";

function change(view: string) {
  const fd = new FormData();
  fd.set("view", view);
  return setViewMode(fd);
}

describe("Admin-Bereich über den Ansichtswechsel öffnen", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([{ role: "admin" }, { role: "member", real_role: "admin", view: "haendler" }])(
    "nutzt ausschließlich die echte Admin-Rolle: %o",
    async profile => {
      mock.profile.mockResolvedValue(profile);
      await expect(change("admin")).rejects.toThrow("redirect:/de/admin");
      expect(mock.del).toHaveBeenCalledWith("ansicht");
      expect(mock.set).not.toHaveBeenCalled();
    },
  );

  it.each([null, { role: "member" }, { role: "team" }, { role: "member", real_role: "team" }])(
    "lässt ohne Admin-Rolle weder Ansicht noch Cookies verändern: %o",
    async profile => {
      mock.profile.mockResolvedValue(profile);
      await expect(change("admin")).rejects.toThrow(/^redirect:\/de\/$/);
      expect(mock.cookieReads).not.toHaveBeenCalled();
    },
  );

  it("lässt Teammitglieder weiterhin in die Vorschau und zurück", async () => {
    mock.profile.mockResolvedValue({ role: "team" });
    await expect(change("besucher")).rejects.toThrow("redirect:/de/profil");
    expect(mock.set).toHaveBeenCalledWith("ansicht", "besucher", expect.objectContaining({ httpOnly: true }));
    await expect(change("team")).rejects.toThrow("redirect:/de/profil");
    expect(mock.del).toHaveBeenCalledWith("ansicht");
  });
});
