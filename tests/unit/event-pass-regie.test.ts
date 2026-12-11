import { describe, expect, it, vi } from "vitest";
import { berlinIso, parseRegieSchedule } from "@/lib/event-pass/regie-model";
import { saveRegieSchedule, setRegieLive } from "@/lib/event-pass/regie-actions";

const mock = vi.hoisted(() => ({ profile: vi.fn(), rpc: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/event-pass/physical-visit", () => ({ configuredVisitEvent: async () => "fixture-event" }));
vi.mock("@/lib/auth", () => ({ getMyProfile: mock.profile }));
vi.mock("@/lib/service", () => ({ hasServiceKey: () => true, serviceClient: () => ({ rpc: mock.rpc }) }));

const example = { date: "2027-01-03", early_open: "10:00", early_cutoff: "12:30", early_draw: "13:00",
  early_end: "13:45", late_open: "14:00", late_cutoff: "16:45", late_draw: "17:00", late_end: "18:00" };

describe("Einstellung der Regie", () => {
  it("rechnet Berliner Winter-/Sommerzeit korrekt und lehnt unklare lokale Zeiten ab", () => {
    expect(berlinIso("2027-01-03","10:00")).toBe("2027-01-03T09:00:00.000Z");
    expect(berlinIso("2027-07-03","10:00")).toBe("2027-07-03T08:00:00.000Z");
    expect(berlinIso("2027-03-28","02:30")).toBeNull();
    expect(berlinIso("2027-10-31","02:30")).toBeNull();
    expect(berlinIso("2027-02-31","10:00")).toBeNull();
    expect(parseRegieSchedule({...example,late_open:"12:00"})).toBeNull();
    expect(parseRegieSchedule({...example,late_cutoff:""})).toBeNull();
    expect(parseRegieSchedule(example)?.p_late_draw).toBe("2027-01-03T16:00:00.000Z");
  });

  it("nur Admins speichern Zeiten oder schalten mit Bestätigung und Serverfreigabe live", async () => {
    vi.stubEnv("EVENT_PASS_ENABLED","false");
    mock.profile.mockResolvedValue({role:"team",nickname:"Team"});
    const cfg=new FormData();
    for(const [k,v] of Object.entries(example)) cfg.set(k,v);
    const togg=new FormData();
    togg.set("switch","on");
    togg.set("confirm","yes");
    expect(await saveRegieSchedule("idle",cfg)).toBe("unavailable");
    expect(await setRegieLive("idle",togg)).toBe("unavailable");
    expect(mock.rpc).not.toHaveBeenCalled();
    mock.profile.mockResolvedValue({role:"admin",nickname:"Admin"});
    mock.rpc.mockResolvedValue({data:"ok"});
    expect(await saveRegieSchedule("idle",cfg)).toBe("ok");
    expect(await setRegieLive("idle",togg)).toBe("unavailable");
    vi.stubEnv("EVENT_PASS_ENABLED","true");
    togg.delete("confirm");
    expect(await setRegieLive("idle",togg)).toBe("unavailable");
    togg.set("confirm","yes");
    expect(await setRegieLive("idle",togg)).toBe("ok");
    expect(mock.rpc).toHaveBeenLastCalledWith("event_pass_set_live",{p_enabled:true});
    vi.unstubAllEnvs();
  });
});
