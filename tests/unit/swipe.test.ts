import { describe, expect, it } from "vitest";
import { mainIndex, neighbor, swipeDirection } from "@/lib/swipe";

describe("Wischen erkennen", () => {
  it("schnell nach links = nächster Bereich, nach rechts = voriger", () => {
    expect(swipeDirection(-90, 10, 200, 390)).toBe("next");
    expect(swipeDirection(90, -10, 200, 390)).toBe("prev");
  });
  it("kurze oder schräge Bewegungen sind Scrollen, kein Wischen", () => {
    expect(swipeDirection(-40, 0, 100, 390)).toBeNull();
    expect(swipeDirection(-90, 70, 200, 390)).toBeNull();
  });
  it("langsames Ziehen zählt nur über ein gutes Stück der Breite", () => {
    expect(swipeDirection(-80, 0, 1200, 390)).toBeNull();
    expect(swipeDirection(-160, 0, 1200, 390)).toBe("next");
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
