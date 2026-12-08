import { describe, expect, it } from "vitest";
import { mainIndex, neighbor, swipeCommit } from "@/lib/swipe";

describe("Loslassen: wechseln oder zurückfedern", () => {
  it("weit genug gezogen = wechseln, nach links = nächster Bereich", () => {
    expect(swipeCommit(-100, 0, 390)).toBe("next");
    expect(swipeCommit(100, 0, 390)).toBe("prev");
  });
  it("kurz, aber schnell geschnippt = wechseln", () => {
    expect(swipeCommit(-40, -0.6, 390)).toBe("next");
  });
  it("kurz und langsam = zurückfedern", () => {
    expect(swipeCommit(-40, -0.1, 390)).toBeNull();
    expect(swipeCommit(-20, -1, 390)).toBeNull();
  });
  it("weit gezogen, aber schnell zurückgeschnippt = bleiben", () => {
    expect(swipeCommit(-150, 0.8, 390)).toBeNull();
  });
});

describe("Nachbarn", () => {
  const tabs = ["/", "/marktplatz", "/nachrichten", "/profil"];
  it("findet den Nachbarn und hört am Rand auf", () => {
    expect(neighbor(tabs, 0, "next")).toBe("/marktplatz");
    expect(neighbor(tabs, 0, "prev")).toBeNull();
    expect(neighbor(tabs, 3, "next")).toBeNull();
    expect(neighbor(tabs, -1, "next")).toBeNull();
  });
  it("nur genau die Hauptseiten, keine Unterseiten", () => {
    expect(mainIndex("/marktplatz", tabs)).toBe(1);
    expect(mainIndex("/marktplatz/", tabs)).toBe(1);
    expect(mainIndex("/marktplatz/123", tabs)).toBe(-1);
    expect(mainIndex("/", tabs)).toBe(0);
  });
});
