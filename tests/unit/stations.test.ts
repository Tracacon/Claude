import { describe, expect, it } from "vitest";
import { berlinLocalToIso, isReturnTarget, RETURN_TARGETS, STATION_CODE_PATTERN, stationError } from "@/lib/stations-shared";

describe("Messe-Stationen", () => {
  it("rechnet Eingaben in deutscher Zeit um (Winter- und Sommerzeit)", () => {
    expect(berlinLocalToIso("2026-12-12T09:00")).toBe("2026-12-12T08:00:00.000Z");
    expect(berlinLocalToIso("2027-06-12T09:00")).toBe("2027-06-12T07:00:00.000Z");
    expect(berlinLocalToIso("")).toBeNull();
    expect(berlinLocalToIso("morgen")).toBeUndefined();
  });

  it("lässt nur bekannte Ziele nach der Anmeldung zu", () => {
    expect(isReturnTarget("preis")).toBe(true);
    expect(RETURN_TARGETS.preis).toBe("/scannen?modus=preis");
    expect(isReturnTarget("//evil.example")).toBe(false);
    expect(isReturnTarget("constructor")).toBe(false);
  });

  it("prüft Codes und erkennt Fehler", () => {
    expect(STATION_CODE_PATTERN.test("a1b2c3d4e5f6")).toBe(true);
    expect(STATION_CODE_PATTERN.test("../x")).toBe(false);
    expect(stationError("station_gone")).toBe("station_gone");
    expect(stationError("irgendwas")).toBe("generic");
  });
});
