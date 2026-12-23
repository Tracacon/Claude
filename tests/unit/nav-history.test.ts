// Zurück wie in Instagram: immer zur übergeordneten Seite, nie den getippten Weg Schritt für Schritt zurück.
import { describe, expect, it } from "vitest";
import { backHref, safeAppPath, decideBack, defaultParent, fixedParent, TOP_LEVEL } from "@/lib/nav-history";

/** Spur aufbauen; die letzte Seite ist die aktuelle. */
function back(trail: string[], declared: { href: string; fixed: boolean } | null = null) {
  const pos = trail.length - 1;
  return decideBack(trail, pos, trail[pos].split("?")[0], declared);
}

describe("Menüstruktur", () => {
  it("kein Zurück auf den Seiten der unteren Leiste", () => {
    expect([...TOP_LEVEL]).toEqual(["/", "/marktplatz", "/nachrichten", "/suche", "/profil"]);
    expect(back(["/marktplatz/1", "/profil"])).toEqual({ kind: "none" });
  });

  it("feste übergeordnete Seiten", () => {
    expect(fixedParent("/einstellungen")).toBe("/profil");
    expect(fixedParent("/einstellungen/privatsphaere")).toBe("/einstellungen");
    expect(fixedParent("/kummerkasten")).toBe("/profil");
    expect(fixedParent("/suchauftraege")).toBe("/profil");
    expect(fixedParent("/team/scan-test")).toBe("/profil");
    expect(fixedParent("/team/zahlen")).toBe("/profil");
    expect(fixedParent("/team/termine/abc/aushang")).toBe("/team/termine");
    expect(fixedParent("/termine/abc")).toBe("/termine");
    expect(fixedParent("/termine")).toBe("/");
    expect(fixedParent("/anfragen")).toBe("/aktivitaet");
    expect(fixedParent("/u/ana/follower")).toBe("/u/ana");
    expect(fixedParent("/u/ana/binder/7")).toBe("/u/ana?tab=sammlung");
    expect(fixedParent("/marktplatz/1/bearbeiten")).toBe("/marktplatz/1");
    expect(fixedParent("/binder/neu")).toBe("/profil?tab=sammlung");
    expect(fixedParent("/marktplatz/1")).toBeNull();
    expect(fixedParent("/p/1")).toBeNull();
  });

  it("Ersatzziel ohne passende Spur", () => {
    expect(defaultParent("/marktplatz/1")).toBe("/marktplatz");
    expect(defaultParent("/nachrichten/1")).toBe("/nachrichten");
    expect(defaultParent("/p/1")).toBe("/");
    expect(defaultParent("/u/ana")).toBe("/");
  });
});

describe("Zurück", () => {
  it("überspringt Reiter- und Filterwechsel und springt im Verlauf direkt ins Menü", () => {
    // Profil → Menü → Einstellungen: Zurück = Profil, auch wenn vorher Reiter gewechselt wurden
    expect(back(["/profil", "/profil?tab=sammlung", "/profil?tab=inserate", "/einstellungen"])).toEqual({ kind: "go", delta: -1 });
    expect(back(["/profil", "/profil?tab=sammlung", "/termine", "/einstellungen"])).toEqual({ kind: "go", delta: -2 });
  });

  it("geht nie zurück ins Formular", () => {
    // Inserat → Bearbeiten → Speichern → Inserat: Zurück = Marktplatz, nicht das Formular
    expect(back(["/marktplatz", "/marktplatz/1", "/marktplatz/1/bearbeiten", "/marktplatz/1"])).toEqual({ kind: "go", delta: -3 });
  });

  it("Seiten mit mehreren Wegen führen dorthin zurück, wo man herkam", () => {
    expect(back(["/", "/p/9", "/marktplatz/1"])).toEqual({ kind: "go", delta: -1 });
    expect(back(["/nachrichten", "/nachrichten/5", "/marktplatz/1"])).toEqual({ kind: "go", delta: -1 });
    // Vom Binder aus geöffnet → zurück in den Binder
    expect(back(["/profil?tab=sammlung", "/u/ana/binder/7", "/marktplatz/1"])).toEqual({ kind: "go", delta: -1 });
  });

  it("aus einem Unterbereich wieder hoch: nicht zurück in die Unterseite", () => {
    // Profil → Follower-Liste → zurück zum Profil → Zurück = Feed, nicht wieder die Follower-Liste
    expect(back(["/", "/u/ana", "/u/ana/follower", "/u/ana"])).toEqual({ kind: "go", delta: -3 });
  });

  it("Binder → Zurück = Sammlung im Profil (genau dieser Reiter)", () => {
    expect(back(["/u/ana?tab=sammlung", "/u/ana/binder/7"])).toEqual({ kind: "go", delta: -1 });
    expect(back(["/u/ana", "/u/ana/binder/7"])).toEqual({ kind: "replace", href: "/u/ana?tab=sammlung" });
  });

  it("Binder → Zurück: das Profil ohne Reiterangabe zählt auch als Sammlung", () => {
    const target = { href: "/profil?tab=sammlung", fixed: true, alias: "/profil" };
    expect(back(["/profil", "/u/ana/binder/7"], target)).toEqual({ kind: "go", delta: -1 });
    expect(back(["/profil?tab=beitraege", "/u/ana/binder/7"], target)).toEqual({ kind: "replace", href: "/profil?tab=sammlung" });
  });

  it("nach dem Löschen einer Karte geht es dorthin, wo sie geöffnet wurde", () => {
    const after = (trail: string[]) => backHref(trail, trail.length - 1, "/marktplatz/1", "/profil?tab=sammlung");
    expect(after(["/profil", "/u/ana/binder/7", "/marktplatz/1"])).toBe("/u/ana/binder/7");
    expect(after(["/u/ana/binder/7", "/marktplatz/1", "/marktplatz/1/bearbeiten", "/marktplatz/1"])).toBe("/u/ana/binder/7");
    expect(after(["/meine-inserate?filter=a", "/marktplatz/1"])).toBe("/meine-inserate?filter=a");
    expect(after(["/marktplatz/1"])).toBe("/profil?tab=sammlung");
  });

  it("nimmt nur Adressen dieser App als Rücksprung an", () => {
    for (const ok of ["/profil?tab=sammlung", "/u/M%C3%BCller/binder/7?seite=2", "/"]) expect(safeAppPath(ok)).toBe(ok);
    for (const bad of ["//fremd.de", "https://fremd.de", "/\\fremd.de", "profil", "", null, "/x\ny"]) expect(safeAppPath(bad)).toBeNull();
  });

  it("von außen geöffnet: übergeordnete Seite statt Ende der App", () => {
    expect(back(["/marktplatz/1"])).toEqual({ kind: "replace", href: "/marktplatz" });
    expect(back(["/termine/abc"])).toEqual({ kind: "replace", href: "/termine" });
  });

  it("von der Seite festgelegtes Ziel", () => {
    expect(back(["/u/ana/binder/7", "/marktplatz/1/bearbeiten"], { href: "/u/ana/binder/7", fixed: true })).toEqual({ kind: "go", delta: -1 });
    expect(back(["/marktplatz/1"], { href: "/u/ana", fixed: false })).toEqual({ kind: "replace", href: "/u/ana" });
    expect(back(["/", "/marktplatz/1"], { href: "/u/ana", fixed: false })).toEqual({ kind: "go", delta: -1 });
  });
});
