import { describe, expect, it } from "vitest";
import {
  binderPageStorageKey,
  clampBinderPage,
  pageForPocket,
  readSavedBinderPage,
  writeSavedBinderPage,
} from "@/lib/binder-page-state";

describe("Binder-Seiten-Wiederherstellung beim Zurückkehren (#248)", () => {
  it("berechnet die exakte Binder-Seite für ein Fach auf Handy (1 Seite) und Desktop (Doppelseite)", () => {
    expect(pageForPocket(0, 9, 1)).toBe(0);
    expect(pageForPocket(8, 9, 1)).toBe(0);
    expect(pageForPocket(9, 9, 1)).toBe(1);
    expect(pageForPocket(27, 9, 1)).toBe(3);

    // Doppelseite: Seite 3 (Index 3, also Fächer 27–35) gehört zur Doppelseite [2, 3]
    expect(pageForPocket(27, 9, 2)).toBe(2);
    expect(pageForPocket(18, 9, 2)).toBe(2);
    expect(pageForPocket(9, 9, 2)).toBe(0);
  });

  it("begrenzt gespeicherte Seitennummern sicher auf die vorhandene Seitenanzahl", () => {
    expect(clampBinderPage(-2, 6, 1)).toBe(0);
    expect(clampBinderPage(3, 6, 1)).toBe(3);
    expect(clampBinderPage(99, 6, 1)).toBe(5);
    expect(clampBinderPage(99, 6, 2)).toBe(4);
  });

  it("speichert und liest die Binder-Seite aus sessionStorage und bevorzugt explizites ?seite=", () => {
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    const key = "/u/Dani/binder/b1";
    expect(readSavedBinderPage(key, "", fakeStorage)).toBeNull();

    writeSavedBinderPage(key, 4, fakeStorage);
    expect(store.get(binderPageStorageKey(key))).toBe("4");
    expect(readSavedBinderPage(key, "", fakeStorage)).toBe(4);

    // Expliziter URL-Parameter ?seite=2 (1-basiert → Index 1) hat Vorrang
    expect(readSavedBinderPage(key, "?seite=2", fakeStorage)).toBe(1);
    // Ungültige Werte fallen sauber auf sessionStorage zurück
    expect(readSavedBinderPage(key, "?seite=abc", fakeStorage)).toBe(4);
    expect(readSavedBinderPage(key, "?seite=0", fakeStorage)).toBe(4);
  });
});
