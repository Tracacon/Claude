import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { voicePlan, readyVoicePlan, VOICE_SCRIPT, INSTALLED_VOICE } from "../../src/lib/park-voice";
describe("Dani-only offline voice", () => {
  it("maps the actual pause and changed-estimate prompts", () => {
    for (const id of ["pause-general","pause-full","pause-short","pause-wardrobe","pause-spread"]) {
      expect(voicePlan(VOICE_SCRIPT[id] + " " + VOICE_SCRIPT["pause-tickets"])).toEqual([id,"pause-tickets"]);
      for (let i=1;i<=180;i++) {
        const estimate = " " + VOICE_SCRIPT[`estimate-${i}`];
        expect(voicePlan(VOICE_SCRIPT[id] + estimate + " " + VOICE_SCRIPT["pause-tickets"])).toEqual([id,`estimate-${i}`,"pause-tickets"]);
        expect(voicePlan(VOICE_SCRIPT["estimate-updated"] + estimate + " " + VOICE_SCRIPT["watch-display"])).toEqual(["estimate-updated",`estimate-${i}`,"watch-display"]);
      }
    }
  });
  it("reads actual ticket identifiers without relying on browser speech", () => {
    expect(voicePlan("Wartenummer E 108, bitte zum Haupteingang.")).toEqual(["call-e","digit-1","digit-0","digit-8","to-entrance"]);
    expect(voicePlan("Wartenummern E 97 bis 105, bitte zum Haupteingang.")).toEqual(["call-e-many","digit-9","digit-7","until","digit-1","digit-0","digit-5","to-entrance"]);
    expect(voicePlan("Tageskassen-Wartenummer K 8, bitte zum Haupteingang.")).toEqual(["call-k","digit-8","to-entrance"]);
    expect(voicePlan("Tageskassen-Wartenummern K 8, 24, bitte zum Haupteingang.")).toEqual(["call-k-many","digit-8","and","digit-2","digit-4","to-entrance"]);
  });
  it("requires the complete approved voice manifest, never partial phrases", () => {
    const plan = voicePlan("Wartenummer E 108, bitte zum Haupteingang.");
    expect(readyVoicePlan(plan)).toEqual(plan);
    expect(readyVoicePlan(plan, new Set(["call-e","digit-1","digit-0","digit-8"]))).toBeNull();
    expect(readyVoicePlan(plan, new Set(plan!))).toEqual(plan);
    expect(voicePlan("Unbekannte Ansage")).toBeNull();
    expect(readyVoicePlan(["late16"])).toEqual(["late16"]);
    expect([...INSTALLED_VOICE].sort()).toEqual(Object.keys(VOICE_SCRIPT).sort());
    const folder=join(process.cwd(),"public/park/voice");
    const files=readdirSync(folder).filter(name=>name.endsWith(".mp3"));
    expect(files.sort()).toEqual([...INSTALLED_VOICE].map(id=>id+".mp3").sort());
    for (const name of files) expect(statSync(join(folder,name)).size).toBeGreaterThan(1000);
  });
});
