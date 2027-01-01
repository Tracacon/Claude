import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(), remove: vi.fn(), oldLogo: vi.fn(), revalidate: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/dealer-portal-server", () => ({ myPortal: async () => [] }));
vi.mock("@/lib/auth", () => ({ requireProfile: async () => ({ id: "owner" }) }));
vi.mock("@/lib/profiles", () => ({ getDealerShop: mocks.oldLogo }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc, storage: { from: () => ({ remove: mocks.remove }) } }) }));
const { saveDealerProfile } = await import("@/lib/actions/dealer-profile");
const oldLogo = "owner/old.jpg";
const newId = "12345678-1234-4123-a123-123456789012";
function form(logo = "") {
  const fd = new FormData();
  for (const [k,v] of Object.entries({ logo, shop_name: "Shop", about: "Karten", bill_name: "Shop", bill_street: "Hauptstraße", bill_zip: "12345", bill_city: "Teststadt", bill_country: "DE", phone: "123" })) fd.set(k,v);
  return fd;
}
afterEach(() => vi.resetAllMocks());
describe("Händlerprofil schützt vorhandenes Logo", () => {
  it("Textänderung ohne Upload entfernt kein Storage-Objekt", async () => {
    mocks.oldLogo.mockResolvedValue({ logo: oldLogo });
    mocks.rpc.mockResolvedValue({ data: "ok" });
    expect(await saveDealerProfile({}, form())).toEqual({ ok: true });
    expect(mocks.rpc).toHaveBeenCalledWith("dealer_profile_save", expect.objectContaining({ p_logo: null, p_remove_logo: false }));
    expect(mocks.remove).not.toHaveBeenCalled();
  });
  it("erst nach erfolgreichem Ersatz wird das alte Logo entfernt", async () => {
    mocks.oldLogo.mockResolvedValue({ logo: oldLogo });
    mocks.rpc.mockResolvedValue({ data: "ok" });
    expect(await saveDealerProfile({}, form(newId))).toEqual({ ok: true });
    expect(mocks.remove).toHaveBeenCalledWith([oldLogo]);
  });
  it("fehlgeschlagener Save lässt das alte Logo unangetastet", async () => {
    mocks.oldLogo.mockResolvedValue({ logo: oldLogo });
    mocks.rpc.mockResolvedValue({ data: "logo" });
    expect(await saveDealerProfile({}, form(newId))).toEqual({ error: "logo" });
    expect(mocks.remove).not.toHaveBeenCalled();
  });
});
