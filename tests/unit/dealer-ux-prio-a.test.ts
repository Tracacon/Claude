import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FLOOR_DEALERS, formatStationDisplayName, standLabel } from "@/lib/event-floor-plan";

describe("Händler-UX Prio-A Korrekturen (#277)", () => {
  it("formatiert Challenge-Stationsnamen immer mit öffentlicher Standnummer statt interner ID", () => {
    for (const dealer of FLOOR_DEALERS) {
      const raw = `Händler-Challenge · Stand ${dealer.nr} · ${dealer.name}`;
      const expected = `Händler-Challenge · Stand ${standLabel(dealer.nr)} · ${dealer.name}`;
      expect(formatStationDisplayName(raw)).toBe(expected);
      expect(formatStationDisplayName(raw, dealer.nr)).toBe(expected);
    }
    // Unbekannte interne Stand-IDs blenden die Nummer aus, statt eine ungeprüfte ID anzuzeigen
    expect(formatStationDisplayName("Händler-Challenge · Stand 999 · Testshop")).toBe("Händler-Challenge · Testshop");
    expect(formatStationDisplayName("Händler-Challenge · Stand 999 · Testshop", 999)).toBe("Händler-Challenge · Testshop");
    // Reguläre Messestationen bleiben unverändert
    expect(formatStationDisplayName("Eingang · Bonus")).toBe("Eingang · Bonus");
    expect(formatStationDisplayName("Tageskasse · Stand 99")).toBe("Tageskasse · Stand 99");
  });

  it("hält alle neuen DE/EN-Übersetzungsschlüssel synchron und entfernt veraltete Tischbuchung-Fehlertexte", () => {
    const de = JSON.parse(readFileSync("messages/de.json", "utf8"));
    const en = JSON.parse(readFileSync("messages/en.json", "utf8"));

    const requiredPairs: [string, string][] = [
      ["DealerProfile", "editNotDealerAction"],
      ["DealerProfile", "privateWarningTitle"],
      ["DealerProfile", "privateWarningText"],
      ["DealerProfile", "privateWarningAction"],
      ["Settings", "dealerShopHintTitle"],
      ["Settings", "dealerShopHintText"],
      ["Settings", "dealerShopHintAction"],
      ["DealerChallenge", "notDealerAction"],
      ["DealerChallenge", "changeApprovedWarning"],
      ["DealerAccounts", "toDealerProfile"],
      ["FloorPlan", "toDealerProfile"],
    ];

    for (const [ns, key] of requiredPairs) {
      expect(typeof de[ns]?.[key], `de.${ns}.${key}`).toBe("string");
      expect(de[ns][key].trim().length, `de.${ns}.${key} non-empty`).toBeGreaterThan(0);
      expect(typeof en[ns]?.[key], `en.${ns}.${key}`).toBe("string");
      expect(en[ns][key].trim().length, `en.${ns}.${key} non-empty`).toBeGreaterThan(0);
    }

    expect(de.Errors.shop_not_dealer).toContain("Freigabe");
    expect(de.Errors.dealer_not_dealer).toContain("freigegeben");
    expect(de.Labels.notDealer).toContain("freigegebene Händler");
  });

  it("verlinkt im Hallenplan bei 0 Inseraten aufs Händlerprofil und schützt Einladungen ohne Hallenplan vor 404", () => {
    const floorPlan = readFileSync("src/components/event-floor-plan.tsx", "utf8");
    expect(floorPlan).toContain('activeInfo.shop.listings > 0');
    expect(floorPlan).toContain('t("toDealerProfile")');

    const inviteAction = readFileSync("src/lib/actions/dealer-accounts.ts", "utf8");
    expect(inviteAction).toContain("hasDasKHallPlan");

    const invitePage = readFileSync("src/app/[locale]/haendler/einladung/[code]/page.tsx", "utf8");
    expect(invitePage).toContain("hasDasKHallPlan");

    const stationPage = readFileSync("src/app/[locale]/stationen/[code]/page.tsx", "utf8");
    expect(stationPage).toContain("formatStationDisplayName");

    const teamStations = readFileSync("src/app/[locale]/team/stationen/page.tsx", "utf8");
    expect(teamStations).toContain("formatStationDisplayName");
  });
});
