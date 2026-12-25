import { describe, expect, it } from "vitest";
import { mainIndex, mainSwipeHrefs, neighbor, swipeCommit } from "@/lib/swipe";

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
  const tabs = mainSwipeHrefs("/scannen?modus=preis", "/profil");
  it("findet den Nachbarn und hört am Rand auf", () => {
    expect(neighbor(tabs, 0, "next")).toBe("/termine");
    expect(neighbor(tabs, 0, "prev")).toBeNull();
    expect(neighbor(tabs, 4, "next")).toBeNull();
    expect(neighbor(tabs, -1, "next")).toBeNull();
  });
  it("folgt in beiden Richtungen der sichtbaren Leiste, ohne per Swipe die Kamera zu öffnen", () => {
    expect(tabs).toEqual(["/", "/termine", "/scannen?modus=preis&einstieg=1", "/marktplatz", "/profil"]);
    expect(mainSwipeHrefs("/scannen?modus=preis&einstieg=1", "/profil")).toEqual(tabs);
    expect(mainSwipeHrefs("/scannen/einstieg", "/anmelden")).toEqual(["/", "/termine", "/scannen/einstieg", "/marktplatz", "/anmelden"]);
    for (let i=0;i<tabs.length-1;i++) {
      expect(neighbor(tabs,i,"next")).toBe(tabs[i+1]);
      expect(neighbor(tabs,i+1,"prev")).toBe(tabs[i]);
    }
    expect(mainIndex("/nachrichten",tabs)).toBe(-1);
    expect(mainIndex("/scannen?modus=preis&einstieg=1",tabs)).toBe(2);
    expect(mainIndex("/scannen",tabs)).toBe(-1);
    expect(mainIndex("/scannen?modus=seite",tabs)).toBe(-1);
    expect(mainIndex("/scannen?modus=preis&binder=7",tabs)).toBe(-1);
  });
  it("nur genau die Hauptseiten, keine Unterseiten", () => {
    expect(mainIndex("/marktplatz", tabs)).toBe(3);
    expect(mainIndex("/marktplatz/", tabs)).toBe(3);
    expect(mainIndex("/marktplatz/123", tabs)).toBe(-1);
    expect(mainIndex("/", tabs)).toBe(0);
  });
});
