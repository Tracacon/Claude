import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FLOOR_STAND_ORDER, standLabel } from "@/lib/event-floor-plan";
import { parsePublicStand, tourBackHref, tourHref, tourIframeSrc } from "@/lib/tour-stand-link";

describe("2D→3D Standübergang und Marken-/Link-Prüfung", () => {
  it("löst gültige öffentliche Standnummern exakt zur internen Hallenplan-Nummer auf", () => {
    const first = parsePublicStand("1");
    expect(first).toEqual({ publicStand: 1, internalStand: FLOOR_STAND_ORDER[0] });
    expect(standLabel(first!.internalStand)).toBe(1);

    const lastPublic = FLOOR_STAND_ORDER.length;
    const last = parsePublicStand(String(lastPublic));
    expect(last).toEqual({ publicStand: lastPublic, internalStand: FLOOR_STAND_ORDER[lastPublic - 1] });
    expect(standLabel(last!.internalStand)).toBe(lastPublic);
    expect(parsePublicStand("46")).toEqual({ publicStand: 46, internalStand: 46 });
  });

  it("fällt bei unbekannten oder ungültigen Standnummern sauber auf den normalen Einstieg zurück", () => {
    for (const invalid of ["", "0", "-1", "47", "999", "1.5", "1a", "abc", null, undefined, ["1"]]) {
      expect(parsePublicStand(invalid)).toBeNull();
    }
    expect(tourHref("ev-1", 999)).toBe("/termine/ev-1/rundgang");
    expect(tourHref("ev-1", 0)).toBe("/termine/ev-1/rundgang");
    expect(tourHref("ev-1", null)).toBe("/termine/ev-1/rundgang");
    expect(tourIframeSrc("ev-1", "de", 999)).toBe("/rundgang-das-k/index.html?termin=ev-1&sprache=de");
    expect(tourBackHref("ev-1", 999)).toBe("/termine/ev-1#hallenplan");
    expect(tourBackHref("ev-1", null)).toBe("/termine/ev-1#hallenplan");
  });

  it("baut konsistente Vorwärts- und Rücksprung-Links mit öffentlicher bzw. interner Nummer (inkl. Stand 6 -> ID 34)", () => {
    const firstInternal = FLOOR_STAND_ORDER[0];
    expect(tourHref("ev-1", 1)).toBe("/termine/ev-1/rundgang?stand=1");
    expect(tourIframeSrc("ev-1", "de", 1)).toBe("/rundgang-das-k/index.html?termin=ev-1&sprache=de&stand=1");
    expect(tourBackHref("ev-1", firstInternal)).toBe(`/termine/ev-1?stand=${firstInternal}#hallenplan`);

    // Stand 6 (About Mew) hat intern die Buchungs-ID 34
    const stand6 = parsePublicStand("6");
    expect(stand6).toEqual({ publicStand: 6, internalStand: 34 });
    expect(standLabel(34)).toBe(6);
    expect(tourHref("ev-1", 6)).toBe("/termine/ev-1/rundgang?stand=6");
    expect(tourIframeSrc("ev-1", "en", 6)).toBe("/rundgang-das-k/index.html?termin=ev-1&sprache=en&stand=6");
    expect(tourBackHref("ev-1", 34)).toBe("/termine/ev-1?stand=34#hallenplan");
    expect(tourHref("ev-1", 46)).toBe("/termine/ev-1/rundgang?stand=46");
    expect(tourIframeSrc("ev-1", "de", 46)).toBe("/rundgang-das-k/index.html?termin=ev-1&sprache=de&stand=46");
    expect(tourBackHref("ev-1", 46)).toBe("/termine/ev-1?stand=46#hallenplan");
    expect(tourHref("ev-1", 47)).toBe("/termine/ev-1/rundgang");
    // TRACACON WORLD zeigt nach der Figur die Map-Auswahl, ein Stand-Direktlink nie.
    expect(tourIframeSrc("ev-1", "de", null, true)).toBe("/rundgang-das-k/index.html?termin=ev-1&sprache=de&welt=1");
    expect(tourIframeSrc("ev-1", "de", 1, true)).toBe("/rundgang-das-k/index.html?termin=ev-1&sprache=de&stand=1");
  });

  it("hält Ticketlink außerhalb des Iframes, nutzt Tracacon im Titel, lokalisiert den Stand-Hinweis (DE/EN) und lässt die bewusste Startaktion stehen", () => {
    const html = readFileSync(new URL("../../public/rundgang-das-k/index.html", import.meta.url), "utf8");
    const script = readFileSync(new URL("../../public/rundgang-das-k/spiel.v20.js", import.meta.url), "utf8");

    expect(html).toContain("<title>Tracacon · Messerundgang im DAS K</title>");
    expect(html).not.toContain("<title>TRACACON");
    expect(html).toMatch(/<a[^>]+href="https:\/\/www\.tracacon\.de\/event\/[^"]+"[^>]+target="_blank"[^>]+rel="noopener noreferrer"/);
    expect(html).toContain('id="stand-target-hint"');
    expect(html).toContain('id="explore"');
    expect(script).toContain('params.get("sprache")==="en"?"en":"de"');
    expect(script).toContain('"Going to: Stand "');
    expect(script).toContain('"Ziel: Stand "');
    // Auswahl alleine startet nicht. Beide bewussten Aktionen nutzen denselben gemeinsamen Einstieg.
    const commonStart = script.match(/function startTogether\(showAvatar=false\)\{([\s\S]*?)\n  \}/)?.[1];
    expect(commonStart).toBeDefined();
    expect(commonStart).toContain("ZusammenProbe.join()");
    expect(commonStart).toContain("if(requestedStand)guideTo(requestedStand.station,true)");
    expect(script).toContain('ui.explore.addEventListener("click",()=>startTogether(!!ZusammenProbe.picture()))');
    expect(script).toContain('window.addEventListener("rundgang-figur-geladen"');
    expect(script).toContain('window.addEventListener("rundgang-gemeinsam-starten",e=>{');
    expect(script).toContain('startTogether(e.detail?.showAvatar===true)');
  });
});
