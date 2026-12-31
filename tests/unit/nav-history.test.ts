// Zurück wie in Instagram: immer zur übergeordneten Seite, nie den getippten Weg Schritt für Schritt zurück.
import { describe, expect, it } from "vitest";
import { backHref, safeAppPath, decideBack, defaultParent, fixedParent, TOP_LEVEL, isMainPage, mainSection } from "@/lib/nav-history";

/** Spur aufbauen; die letzte Seite ist die aktuelle. */
function back(trail: string[], declared: { href: string; fixed: boolean } | null = null) {
  const pos = trail.length - 1;
  return decideBack(trail, pos, trail[pos], declared);
}

describe("Menüstruktur", () => {
  it("kein Zurück auf den Seiten der unteren Leiste", () => {
    expect([...TOP_LEVEL]).toEqual(["/", "/termine", "/scannen", "/scannen/einstieg", "/marktplatz", "/profil"]);
    expect(back(["/marktplatz/1", "/profil"])).toEqual({ kind: "none" });
  });

  it("feste übergeordnete Seiten", () => {
    expect(fixedParent("/einstellungen")).toBe("/profil");
    expect(fixedParent("/einstellungen/privatsphaere")).toBe("/einstellungen");
    expect(defaultParent("/kummerkasten")).toBe("/profil");
    expect(fixedParent("/suchauftraege")).toBe("/profil");
    expect(fixedParent("/team/scan-test")).toBe("/team");
    expect(fixedParent("/team/zahlen")).toBe("/team");
    expect(fixedParent("/team/termine/abc/aushang")).toBe("/team/termine");
    expect(defaultParent("/termine/abc")).toBe("/termine");
    expect(fixedParent("/termine")).toBeNull();
    expect(fixedParent("/anfragen")).toBe("/aktivitaet");
    expect(fixedParent("/u/ana/follower")).toBe("/u/ana");
    expect(defaultParent("/u/ana/binder/7")).toBe("/u/ana?tab=sammlung");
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

describe("Haupt- und Unterwege", () => {
  it("nur die fünf Hauptwege haben keinen Pfeil, Preischeck im Kontext bleibt ein Unterweg", () => {
    for (const p of ["/", "/termine?filter=1", "/scannen/einstieg", "/scannen?modus=preis", "/scannen?modus=preis&einstieg=1", "/marktplatz", "/profil?tab=inserate"]) expect(isMainPage(p)).toBe(true);
    for (const p of ["/suche", "/nachrichten", "/scannen", "/scannen?modus=seite", "/scannen?modus=preis&binder=1", "/termine/1", "/profil/unterseite"]) expect(isMainPage(p)).toBe(false);
  });
  it("Gruppen markieren ihren Elternbereich, nicht einen zweiten gleichzeitig", () => {
    expect(mainSection("/team/einlass/1")).toBe("profile");
    expect(mainSection("/marktplatz/neu?sammlung=1")).toBe("profile");
    expect(mainSection("/termine/1/rundgang")).toBe("events");
    expect(mainSection("/u/Ana/binder/1", "ana")).toBe("profile");
    expect(mainSection("/u/Bob/binder/1", "ana")).toBeNull();
    expect(mainSection("/suche")).toBeNull();
  });
  it("Team, Geräte und Proberäume führen zur jeweiligen echten Übersicht", () => {
    expect(back(["/profil", "/team", "/team/einlass", "/team/einlass/1?probe=1&tageskasse=1"])).toEqual({kind:"go",delta:-1});
    expect(back(["/team/rollen"])).toEqual({kind:"replace",href:"/team"});
    expect(back(["/team/messepass-test/abc/gast"])).toEqual({kind:"replace",href:"/team/messepass-test/abc"});
    expect(back(["/team", "/team/termine"])).toEqual({kind:"go",delta:-1});
  });
  it("Event-Unterwege behalten den passenden Abschnitt; alternative Einstiege kehren zu ihrer Quelle zurück", () => {
    expect(back(["/termine/1/mitbringen"])).toEqual({kind:"replace",href:"/termine/1#mitbringen"});
    expect(back(["/termine/1?stand=6#hallenplan", "/termine/1/rundgang"])).toEqual({kind:"go",delta:-1});
    expect(back(["/u/ana", "/termine/1"])).toEqual({kind:"go",delta:-1});
    expect(back(["/profil", "/suche?q=Glurak"])).toEqual({kind:"go",delta:-1});
    expect(back(["/nachrichten/1"])).toEqual({kind:"replace",href:"/nachrichten"});
  });
  it("Anmeldewechsel und Scan-Formular: zurück bevor man etwas abschickt, nicht nachher", () => {
    expect(back(["/anmelden", "/registrieren"])).toEqual({kind:"go",delta:-1});
    expect(back(["/passwort-vergessen"])).toEqual({kind:"replace",href:"/anmelden"});
    expect(back(["/u/ana/binder/7", "/scannen?modus=seite&binder=7"])).toEqual({kind:"go",delta:-1});
    expect(back(["/u/ana/binder/7", "/scannen?modus=seite&binder=7", "/u/ana/binder/7"])).toEqual({kind:"replace",href:"/u/ana?tab=sammlung"});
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
    expect(back(["/u/ana", "/u/ana/binder/7"])).toEqual({ kind: "go", delta: -1 });
    expect(back(["/p/9", "/u/ana/binder/7"], {href:"/u/ana?tab=sammlung", fixed:false})).toEqual({kind:"go",delta:-1});
    expect(back(["/u/ana/binder/7"])).toEqual({ kind:"replace", href:"/u/ana?tab=sammlung" });
  });

  it("Binder → Zurück: das Profil ohne Reiterangabe zählt auch als Sammlung", () => {
    const target = { href: "/profil?tab=sammlung", fixed: true, alias: "/profil" };
    expect(back(["/profil", "/u/ana/binder/7"], target)).toEqual({ kind: "go", delta: -1 });
    expect(back(["/profil?tab=beitraege", "/u/ana/binder/7"], target)).toEqual({ kind: "replace", href: "/profil?tab=sammlung" });
    expect(back(["/profil?binder=123&tab=sammlung&filter=tausch", "/u/ana/binder/7"], target)).toEqual({ kind:"go",delta:-1 });
  });

  it("nach dem Löschen einer Karte geht es dorthin, wo sie geöffnet wurde", () => {
    const after = (trail: string[]) => backHref(trail, trail.length - 1, "/marktplatz/1", "/profil?tab=sammlung");
    expect(after(["/profil", "/u/ana/binder/7", "/marktplatz/1"])).toBe("/u/ana/binder/7");
    expect(after(["/u/ana/binder/7", "/marktplatz/1", "/marktplatz/1/bearbeiten", "/marktplatz/1"])).toBe("/u/ana/binder/7");
    expect(after(["/meine-inserate?filter=a", "/marktplatz/1"])).toBe("/meine-inserate?filter=a");
    expect(after(["/marktplatz/1"])).toBe("/profil?tab=sammlung");
  });

  it("nimmt nur Adressen dieser App als Rücksprung an", () => {
    for (const ok of ["/profil?tab=sammlung", "/u/M%C3%BCller/binder/7?seite=2", "/termine/1#hallenplan", "/"]) expect(safeAppPath(ok)).toBe(ok);
    for (const bad of ["//fremd.de", "https://fremd.de", "/\\fremd.de", "profil", "", null, "/x\ny", "/%2f%2fevil.com", "/a/../x", "/x/%5c%5cevil.com"]) expect(safeAppPath(bad)).toBeNull();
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
