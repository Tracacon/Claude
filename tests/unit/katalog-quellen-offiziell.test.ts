import { describe, expect, it } from "vitest";
import { bandaiImage } from "@/lib/card-catalog";
import { parseJapanDetail } from "@/lib/pokemon-japan";
import { parseBandaiJapanList } from "../../scripts/katalog/bandai-japan";
import { parseJapanList } from "../../scripts/katalog/pokemon-japan-offiziell";
import { imageCandidates, isRealImage, ptcgCardImage, ptcgSetFor } from "../../scripts/katalog/bildsuche";
import { numberIsShared, pickByNumber } from "@/lib/card-number-match";
import { KLASSISCHE_SAMMLUNG, cardNumber, japanNumbersByName, pokemontcgImage, tcgdexCards } from "../../scripts/katalog/quellen";

describe("Offizielle Quellen für den Kartenkatalog", () => {
  it("Pokémon Japan: Detailseite liefert Name, Bild, Set und Nummer", () => {
    const html = `<h1 class="Heading1 mt20">ユキワラシ</h1>
      <div class="LeftBox"><img class="fit" src="/assets/images/card_images/large/SVM/046488_P_YUKIWARASHI.jpg"  alt="ユキワラシ" />
      <div class="subtext Text-fjalla">
        <img src="/assets/images/card/regulation_logo_1/SVM.gif" class="img-regulation" alt="SVM" />
&nbsp;034&nbsp;/&nbsp;175&nbsp;
<img src="/assets/images/card/rarity/ic_rare_c_c.gif" width="24" />
      </div></div>`;
    expect(parseJapanDetail("46488", html)).toEqual({
      id: "pk:ja:jp-46488",
      game: "pokemon",
      lang: "ja",
      ref: "pokemon-ja:46488",
      set: "SVM",
      setName: "SVM",
      number: "034/175",
      name: "ユキワラシ",
      image: "https://www.pokemon-card.com/assets/images/card_images/large/SVM/046488_P_YUKIWARASHI.jpg",
    });
    // Fremde Bildadressen und Sonderzeichen im Kürzel (passen nicht zur Datenbankregel) werden nicht übernommen
    expect(parseJapanDetail("1", html.replace("/large/SVM/", "/large/SM1+/"))).toBeNull();
    expect(parseJapanDetail("x1", html)).toBeNull();
  });

  it("Pokémon Japan: Kartenliste ohne Nummer, Set aus dem Bildpfad", () => {
    const cards = parseJapanList({
      cardList: [
        { cardID: "50856", cardThumbFile: "/assets/images/card_images/large/M7/050856_P_MADATSUBOMI.jpg", cardNameViewText: "マダツボミ" },
        { cardID: "1", cardThumbFile: "https://fremd.example/x.jpg", cardNameViewText: "X" },
      ],
    });
    expect(cards.map((c) => [c.id, c.set, c.number, c.name])).toEqual([["pk:ja:jp-50856", "M7", "", "マダツボミ"]]);
  });

  it("One Piece englisch (Bandai): gleiche Kennung wie OPTCG, Kürzel in eckigen Klammern", () => {
    const entry = (file: string) => `<dl class="modalCol"><dt>
      <div class="infoCol"><span>OP18-001</span> | <span>L</span></div>
      <div class="cardName">Monkey.D.Luffy</div>
      </dt><dd><img data-src="../images/cardlist/card/${file}?261124"></dd></dl>`;
    const html = `<select name="series" id="series">
      <option value="569118" selected>BOOSTER PACK &lt;br class=&quot;spInline&quot;&gt;-THE DOMINANCE OF GOD- [OP-18]</option>
      </select>${entry("OP18-001.png")}${entry("OP18-001_p1.png")}`;
    const cards = parseBandaiJapanList(html, "569118", "en");
    expect(cards.map(({ id, ref, lang, set, image }) => [id, ref, lang, set, image])).toEqual([
      ["op:en:OP18-001", "bandai-en:OP18-001.png", "en", "OP-18", "https://en.onepiece-cardgame.com/images/cardlist/card/OP18-001.png"],
      ["op:en:OP18-001_p1", "bandai-en:OP18-001_p1.png", "en", "OP-18", "https://en.onepiece-cardgame.com/images/cardlist/card/OP18-001_p1.png"],
    ]);
    expect(bandaiImage("bandai-ja:OP01-001.png")).toBe("https://www.onepiece-cardgame.com/images/cardlist/card/OP01-001.png");
    expect(bandaiImage("bandai-en:../x.png")).toBeNull();
  });

  it("Pokémon ohne TCGdex-Bild: tcgdexCards lässt sie aus, die Bildsuche probiert pokemontcg.io, Limitless und Scrydex", () => {
    expect(tcgdexCards({ id: "basep", name: "Wizards Black Star Promos", cards: [{ id: "basep-7", localId: "7", name: "Mewtwo" }] }, "en")).toEqual([]);
    expect(imageCandidates({ id: "basep", name: "Wizards Black Star Promos" }, "7", "basep-7", "en", "basep")).toEqual([
      "https://images.pokemontcg.io/basep/7_hires.png",
      "https://images.scrydex.com/pokemon/basep-7/large",
    ]);
    // McDonald's 2023: Scrydex über das offizielle Kürzel
    expect(imageCandidates({ id: "2023sv", name: "McDonald's Collection 2023", abbreviation: { official: "MCD23" } }, "1", "2023sv-1", "en", null)).toContain(
      "https://images.scrydex.com/pokemon/mcd23-1/large",
    );
    // Neue Promos (bei TCGdex ohne Bild): Limitless mit offiziellem Kürzel, deutsch zuerst das deutsche Bild
    const mep = { id: "mep", name: "MEP Black Star Promos", abbreviation: { official: "MEP" } };
    expect(imageCandidates(mep, "001", "mep-001", "de", null)).toEqual([
      "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/MEP/MEP_001_R_DE_LG.png",
      "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/MEP/MEP_001_R_EN_LG.png",
      "https://images.scrydex.com/pokemon/mep-1/large",
      "https://images.pokemontcg.io/mep/001_hires.png",
    ]);
    // Dragon Majesty: Nummer dreistellig bei Limitless, ohne führende Nullen bei Scrydex
    expect(imageCandidates({ id: "sm7.5", name: "Dragon Majesty", abbreviation: { official: "DRM" } }, "1", "sm7.5-1", "en", "sm75")).toEqual([
      "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/DRM/DRM_001_R_EN_LG.png",
      "https://images.scrydex.com/pokemon/sm75-1/large",
      "https://images.scrydex.com/pokemon/drm-1/large",
      "https://images.scrydex.com/pokemon/sm7.5-1/large",
    ]);
    // Trainer-Kit: TCGdex-Bild derselben Karte in anderen Sprachen
    expect(imageCandidates({ id: "tk-xy-sy", name: "XY trainer Kit (Sylveon)", serie: { id: "tk" } }, "1", "tk-xy-sy-1", "en", null)).toEqual([
      "https://images.scrydex.com/pokemon/tk-xy-sy-1/large",
      ...["de", "fr", "es", "it", "pt"].map((l) => `https://assets.tcgdex.net/${l}/tk/tk-xy-sy/1/high.webp`),
    ]);
    // Einzelfälle von Hand (Ancient Mew)
    expect(imageCandidates({ id: "miscp", name: "Miscellaneous Promos" }, "001", "miscp-001", "en", null)[0]).toContain("ancient-mew");
    expect(pokemontcgImage("sv03.5", "1")).toBeNull();
    expect(pokemontcgImage("base1", "../1")).toBeNull();
  });

  it("Platzhalterbilder (Scrydex liefert für unbekannte Karten ein Ersatzbild) gelten nicht als Kartenbild", () => {
    const placeholders = new Map([["https://images.scrydex.com/pokemon", 275368]]);
    expect(isRealImage("https://images.scrydex.com/pokemon/zz-1/large", 275368, placeholders)).toBe(false);
    expect(isRealImage("https://images.scrydex.com/pokemon/mcd23-1/large", 319797, placeholders)).toBe(true);
    expect(isRealImage("https://images.pokemontcg.io/base1/4_hires.png", 275368, placeholders)).toBe(true);
    expect(isRealImage("https://images.pokemontcg.io/base1/4_hires.png", 0, placeholders)).toBe(false);
  });

  it("Bild aus den Daten von pokemontcg.io: Nummer und Name, Icognito und Classic Collection", () => {
    const unown = [{ name: "Unown", number: "A", images: { large: "a.png" } }, { name: "Unown", number: "!", images: { large: "excl.png" } }];
    expect(ptcgCardImage(unown, "Unown", "!", "en")).toBe("excl.png");
    const holo = [{ name: "Ampharos", number: "H1", images: { large: "h1.png" } }, { name: "Arcanine", number: "H2", images: { large: "h2.png" } }];
    expect(ptcgCardImage(holo, "Ampharos", "H01", "en")).toBe("h1.png");
    expect(ptcgCardImage(holo, "Ampharos", "H02", "en")).toBeNull();
    // Deutsch: Name anders, Nummer eindeutig
    expect(ptcgCardImage(holo, "Ampharos-DE", "H02", "de")).toBe("h2.png");
    // Classic Collection: andere Nummern, Name eindeutig
    expect(ptcgCardImage([{ name: "Mew ex", number: "88", images: { large: "mew.png" } }], "Mew ex", "CC013", "en")).toBe("mew.png");
    expect(ptcgSetFor({ id: "exu", name: "Unseen Forces Unown Collection" }, [{ id: "ex10", name: "Unseen Forces" }])).toBe("ex10");
  });

  it("Set bei pokemontcg.io zuordnen: gleicher Name, sonst gleicher Tag und gleiche Kartenzahl", () => {
    const ptcg = [
      { id: "sm75", name: "Dragon Majesty", releaseDate: "2018/09/07", total: 80 },
      { id: "mcd21", name: "McDonald's Collection 2021", releaseDate: "2021/02/09", total: 25 },
    ];
    expect(ptcgSetFor({ id: "sm7.5", name: "Dragon Majesty" }, ptcg)).toBe("sm75");
    expect(ptcgSetFor({ id: "2021swsh", name: "McDonald's Collection 2021" }, ptcg)).toBe("mcd21");
    expect(ptcgSetFor({ id: "x", name: "Anders", releaseDate: "2021-02-09", cardCount: { total: 25 } }, ptcg)).toBe("mcd21");
    expect(ptcgSetFor({ id: "y", name: "Unbekannt", releaseDate: "2030-01-01" }, ptcg)).toBeNull();
    const promos = [{ id: "svp", name: "Scarlet & Violet Black Star Promos" }, { id: "sv3pt5", name: "151" }, { id: "hsp", name: "HGSS Black Star Promos" }];
    expect(ptcgSetFor({ id: "svp", name: "SVP Black Star Promos" }, promos)).toBe("svp");
    expect(ptcgSetFor({ id: "sv03.5", name: "Pokémon 151" }, promos)).toBe("sv3pt5");
    expect(ptcgSetFor({ id: "hgssp", name: "HGSS-Promos" }, promos)).toBe("hsp");
  });

  it("Japanische Nummern aus TCGdex: nur bei eindeutigem Namen im Set", () => {
    const numbers = japanNumbersByName([
      { id: "SV8", name: "超電ブレイカー", cardCount: { official: 106 }, cards: [
        { id: "SV8-001", localId: "001", name: "ナゾノクサ" },
        { id: "SV8-033", localId: "033", name: "ピカチュウex" },
        { id: "SV8-132", localId: "132", name: "ピカチュウex" },
      ] },
    ]);
    expect(numbers.get("sv8|ナゾノクサ")).toBe("001/106");
    expect(numbers.has("sv8|ピカチュウex")).toBe(false);
  });

  it("Schwert & Schild: Trainer-Galerie, Galar-Galerie und Glänzendes Schicksal mit Bild von pokemontcg.io, auch deutsch", () => {
    expect(pokemontcgImage("swsh9tg", "TG01")).toBe("https://images.pokemontcg.io/swsh9tg/TG01_hires.png");
    expect(pokemontcgImage("swsh12.5gg", "GG01")).toBe("https://images.pokemontcg.io/swsh12pt5gg/GG01_hires.png");
    expect(pokemontcgImage("swsh4.5sv", "SV001")).toBe("https://images.pokemontcg.io/swsh45sv/SV001_hires.png");
    // Deutsch: bei diesen Teil-Sets bleibt pokemontcg.io die erste Wahl (gleiches Bild wie bisher)
    expect(imageCandidates({ id: "swsh9tg", name: "Strahlende Sterne Trainer-Galerie" }, "TG01", "swsh9tg-TG01", "de", null)[0]).toBe("https://images.pokemontcg.io/swsh9tg/TG01_hires.png");
  });

  describe("30 Jahre: Klassische Sammlung", () => {
    const set = { id: "30th-c", name: "30 Jahre: Klassische Sammlung", abbreviation: { official: "30C" }, cardCount: { official: 30, total: 30 } };

    it("nimmt nur das geprüfte Bild des Nachdrucks, nie eines der Hauptserie mit gleichem Kürzel", () => {
      for (const lang of ["de", "en"] as const) {
        // Falscher Treffer über die Nummer (me55c-5 ist Delcatty, nicht Misty) darf nicht durchkommen
        expect(imageCandidates(set, "005", "30th-c-005", lang, "me55c", "https://images.scrydex.com/pokemon/me55c-5/large")).toEqual(["https://images.scrydex.com/pokemon/me55c-18/large"]);
      }
      expect(imageCandidates(set, "031", "30th-c-031", "en", "me55c")).toEqual([]);
      // Die Hauptserie sucht weiter wie bisher
      expect(imageCandidates({ ...set, id: "30th" }, "005", "30th-005", "en", null)[0]).toContain("30C_005_R_EN_LG.png");
    });

    it("ordnet alle 30 Karten genau einem Bild zu", () => {
      expect(Object.keys(KLASSISCHE_SAMMLUNG)).toEqual(Array.from({ length: 30 }, (_, i) => String(i + 1).padStart(3, "0")));
      expect(new Set(Object.values(KLASSISCHE_SAMMLUNG).map((k) => k.bild)).size).toBe(30);
      for (const k of Object.values(KLASSISCHE_SAMMLUNG)) expect(k.nummer.split("/")[0]).toBe(k.bild.match(/^me55c-(\d+)/)![1]);
    });

    it("führt die aufgedruckte Nummer, damit die gelesene Nummer nicht auf das alte Original umlenkt", () => {
      expect(cardNumber(set, "005")).toBe("18/132");
      expect(cardNumber({ id: "30th", cardCount: { official: 128 } }, "005")).toBe("005/128");
      const reprint = { ref: "tcgdex:30th-c-005", number: cardNumber(set, "005"), name: "Misty" };
      const original = { ref: "tcgdex:gym1-18", number: "18/132", name: "Misty" };
      const reading = { number: "18/132", name: "Misty", name_en: "Misty" };
      expect(pickByNumber([reprint, original], reading)).toBe(reprint);
      expect(pickByNumber([original, reprint], reading)).toBe(original);
      // Beide tragen dieselbe Nummer: nicht als sicher melden. Dieselbe Karte in zwei Sprachen zählt nur einmal.
      expect(numberIsShared([reprint, original], reading)).toBe(true);
      expect(numberIsShared([reprint, { ...reprint }], reading)).toBe(false);
    });
  });
});
