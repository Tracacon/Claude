import { describe, expect, it } from "vitest";
import { recordedParkAsset, recordedParkSequence } from "../../src/lib/park-recorded-cues";
describe("original recorded visitor monitor cues", () => {
  it("uses the established recordings for their existing fixed states", () => {
    for (const id of ["early", "regular", "late", "pause", "kasse-auf", "kasse-zu", "ende", "fanfare"]) {
      expect(recordedParkAsset(id)).toBe(id);
    }
    expect(recordedParkAsset("late16")).toBe("voice/late16");
    expect(recordedParkAsset("unknown")).toBeNull();
  });
  it("plays the established full-hall recording only for its static meaning", () => {
    expect(recordedParkAsset({speech:"Die Halle ist momentan voll. Sobald wieder Platz frei ist, geht der Einlass weiter. Eure Tickets bleiben gültig. Achtet bitte auf die Anzeige.",fallback:"pause"})).toBe("pause");
    expect(recordedParkAsset({speech:"Die Halle ist momentan voll. Sobald wieder Platz frei ist, geht der Einlass weiter. Die geschätzte Wartezeit beträgt etwa 10 Minuten. Eure Tickets bleiben gültig. Achtet bitte auf die Anzeige.",fallback:"pause"})).toBeNull();
    expect(recordedParkAsset({speech:"Wir machen eine kurze Einlasspause, damit sich die Besucher in der Halle verteilen können.",fallback:"pause"})).toBe("voice/pause-spread");
  });
  it("plays only complete recordings and never falls back to incorrect speech", () => {
    for (const speech of ["Wartenummer E 32, bitte zum Haupteingang.", "Tageskassen-Wartenummer K 16, bitte zum Haupteingang.", "Unbekannter Text"]) {
      expect(recordedParkAsset({speech,fallback:"early"})).toBeNull();
    }
    expect(recordedParkSequence({speech:"Wartenummer E 32, bitte zum Haupteingang."})).toEqual(["voice/call-e","voice/digit-3","voice/digit-2","voice/to-entrance"]);
    expect(recordedParkAsset({speech:"Dies ist eine Testdurchsage. Der Ton am Besuchermonitor funktioniert."})).toBe("voice/test");
    expect(recordedParkAsset({speech:"Die geschätzte Wartezeit beträgt etwa 1 Minute."})).toBe("voice/estimate-1");
    expect(recordedParkAsset({signal:"confirm"})).toBeNull();
  });
});
