/** Freunde des Axolotls auf den Monitoren: Händler, Team und Creator als Legetrickfiguren, dazu die Zebi Art-Originale. */
export type Friend = { name: string; src: string; art?: "pikachu" | "gengar" | "aufkleber"; tall?: number; guest?: boolean };

const paper = (name: string, file: string): Friend => ({ name, src: `/park/freunde/${file}.webp` });
/** Ausgeblendet auf Wunsch von Daniel (26.12.2026): Julian, Patrick und Micha. Bilder bleiben, zum Wiedereinblenden hier entfernen. */
export const HIDDEN_FRIENDS = new Set(["micha-ticketkontrolle", "patrick-ticketkontrolle", "julian-tageskasse"]);
const ALL_FRIENDS: Friend[] = [
  paper("Barry · Game-Shop", "barry-game-shop"), paper("Marco · Game-Shop", "marco-game-shop"),
  paper("Schwaben TCG", "schwaben-tcg-legetrick"), paper("Reiskanzler", "reiskanzler-stand"),
  paper("Emre Er.", "emre-er-stand"), paper("Pokémago", "pokemago-stand"), paper("Chan · Doka Cards", "chan-doca-cards"),
  paper("Devid", "devid-stand"), paper("Theo Ge.", "theo-ge-stand"), paper("Andy · Strong Vision", "strongvision-andy"),
  paper("Atelier Love", "atelier-love-links"), paper("Atelier Love", "atelier-love-rechts"), paper("Mark · PokéPrime", "mark-pokeprime"),
  paper("Cartel de Cards", "cartel-de-cards-blau"), paper("Cartel de Cards", "cartel-de-cards-rot"), paper("Sandro S.I.R.", "sandro-sir"),
  paper("Dani", "dani-new-year"), paper("Micha", "micha-ticketkontrolle"), paper("Patrick", "patrick-ticketkontrolle"),
  paper("Julian", "julian-tageskasse"), paper("Cat", "cat-catering"), paper("Denny", "denny-fotograf"),
  { name: "", src: "/park/pikachu.webp", art: "pikachu" }, { name: "", src: "/park/gengar.webp", art: "gengar" },
  // Von Daniel gelieferte Originale und Partnerlogos als Papieraufkleber; `tall` ist die Höhe auf der Bühne
  { name: "", src: "/park/teile/axolotl-lacht.webp", art: "aufkleber", tall: 21 },
  { name: "", src: "/park/teile/tracacon-schrift.webp", art: "aufkleber", tall: 13 },
  { name: "", src: "/park/teile/kobra-collect.webp", art: "aufkleber", tall: 11 },
  { name: "", src: "/park/teile/zebi-art.webp", art: "aufkleber", tall: 14 },
];
export const PARK_FRIENDS: Friend[] = ALL_FRIENDS.filter((f) => !HIDDEN_FRIENDS.has(f.src.replace(/^.*\/|\.webp$/g, "")));

/** Papierschnipsel aus den Originalbildern von Zebi Art, die zwischen den Strichzeichnungen aufsteigen */
export const SCRAPS = Array.from({ length: 15 }, (_, i) => `/park/teile/schnipsel-${i + 1}.webp`);

/**
 * Zieht völlig frei, ohne erkennbare Runde. Je länger etwas nicht zu sehen war, desto wahrscheinlicher wird es,
 * damit niemand den ganzen Tag fehlt. Gerade erst Gezeigtes pausiert kurz. Die Liste darf sich laufend ändern;
 * neu Hinzugekommenes ist schnell an der Reihe.
 */
export function loosePick<T>(list: readonly T[] | (() => readonly T[]), random: () => number = Math.random, key: (item: T) => unknown = (item) => item): () => T {
  const waited = new Map<unknown, number>();
  let first = true;
  return () => {
    const items = typeof list === "function" ? list() : list;
    const rest = Math.min(3, items.length - 1), present = new Set(items.map(key));
    for (const k of waited.keys()) if (!present.has(k)) waited.delete(k);
    for (const k of present) if (!waited.has(k)) waited.set(k, rest + 1 + (first ? Math.floor(random() * items.length) : items.length * 2));
    first = false;
    const weights = items.map((item) => Math.max(0, waited.get(key(item))! - rest) ** 2);
    let left = random() * weights.reduce((a, b) => a + b, 0);
    let chosen = weights.findIndex((w) => (left -= w) < 0);
    if (chosen < 0) chosen = Math.max(0, weights.findLastIndex((w) => w > 0));
    for (const [k, n] of waited) waited.set(k, k === key(items[chosen]) ? 1 : n + 1);
    return items[chosen];
  };
}

/** Strichzeichnungen im Hintergrund, jeweils in einem Feld von 100 × 100 */
export const DOODLES: Record<string, string> = {
  karte: "M28 12 L74 16 L68 88 L22 83 Z M35 24 L65 27 L62 52 L32 49 Z M33 62 L58 64 M32 71 L50 73",
  stapel: "M20 34 L58 22 L74 72 L36 85 Z M32 26 L70 20 L84 66 L75 70 M40 48 C46 36 58 42 54 52 C52 62 42 62 40 48",
  booster: "M28 14 L72 14 L74 86 L26 86 Z M28 24 L72 24 M27 76 L73 76 M50 34 L55 46 L68 47 L58 55 L62 68 L50 60 L38 68 L42 55 L32 47 L45 46 Z",
  wuerfel: "M22 36 L52 22 L80 36 L78 70 L50 86 L22 70 Z M22 36 L50 50 L80 36 M50 50 L50 86 M50 36 L52 37 M34 56 L36 58 M36 68 L38 70 M62 62 L64 60 M68 52 L70 50",
  muenze: "M50 14 C76 14 86 34 86 50 C86 70 72 86 50 86 C26 86 14 70 14 50 C14 30 28 14 50 14 M62 36 C50 28 38 38 38 50 C38 64 52 72 63 63 M32 46 L54 46 M32 54 L52 54",
  stern: "M50 10 L60 38 L90 40 L66 58 L75 88 L50 70 L25 88 L34 58 L10 40 L40 38 Z",
  herz: "M50 84 C20 60 10 44 18 28 C26 14 44 18 50 34 C56 18 74 14 82 28 C90 44 80 60 50 84",
  blitz: "M58 8 L26 54 L48 54 L38 92 L76 40 L53 41 Z",
  becher: "M24 34 L70 34 L64 86 L30 86 Z M69 44 C88 42 88 66 67 66 M36 24 C30 16 42 14 37 6 M52 24 C46 16 58 14 53 6",
  bohne: "M30 24 C52 6 84 30 78 58 C72 86 40 94 24 72 C14 56 16 36 30 24 M32 26 C52 38 38 58 54 66 C64 70 66 78 62 84",
  note: "M36 74 C36 84 18 86 18 76 C18 66 36 64 36 74 L36 24 L78 14 L78 64 C78 74 60 76 60 66 C60 56 78 54 78 64 M36 36 L78 26",
  zickzack: "M6 60 L20 38 L34 62 L48 38 L62 62 L76 38 L92 60",
  pyramide: "M50 16 L88 80 L12 80 Z M50 16 L62 80 M30 50 L56 50 M20 66 L59 66",
  gesicht: "M50 12 C78 12 90 32 88 52 C86 76 70 88 48 88 C24 88 10 70 12 48 C14 26 28 12 50 12 M36 36 L36 46 M62 36 L62 46 M30 60 C40 76 60 76 70 58",
  krone: "M14 76 L10 30 L32 52 L50 20 L68 52 L90 30 L86 76 Z M16 86 L84 86",
  lupe: "M42 14 C62 14 70 28 70 42 C70 58 58 70 42 70 C26 70 14 58 14 42 C14 26 26 14 42 14 M62 62 L88 88 M28 40 C28 32 34 28 40 27",
  spirale: "M50 50 C56 44 62 54 52 60 C38 66 30 50 40 38 C54 24 76 38 72 60 C68 84 32 88 20 62 C10 34 34 10 60 14",
  ticket: "M10 34 L90 24 L92 42 C82 44 84 56 94 58 L96 74 L16 84 L14 66 C24 64 22 52 12 50 Z M66 28 L68 34 M68 42 L69 48 M70 56 L71 62 M72 70 L72 76 M30 52 L54 49 M32 62 L50 60",
  pfeil: "M10 80 C30 40 50 70 58 46 C64 30 74 24 88 18 M70 12 L90 17 L82 36",
  ordner: "M18 16 L78 16 L78 86 L18 86 Z M30 16 L30 86 M40 28 L54 28 L54 46 L40 46 Z M58 28 L70 28 L70 46 L58 46 Z M40 54 L54 54 L54 74 L40 74 Z M58 54 L70 54 L70 74 L58 74 Z",
  eis: "M30 42 C24 12 76 12 70 42 M24 42 C36 52 40 40 50 48 C60 40 64 52 76 42 M30 47 L50 92 L70 47 M40 66 L60 60 M36 56 L56 74",
  pizza: "M14 26 C38 8 66 10 88 28 L48 90 Z M20 34 C42 20 62 22 82 38 M46 42 C52 38 58 44 53 49 C48 53 42 48 46 42 M42 62 C46 58 52 64 47 68",
  brezel: "M50 78 C10 74 6 26 30 24 C52 24 58 60 74 80 M50 78 C90 74 94 26 70 24 C48 24 42 60 26 80 M38 74 C44 68 56 68 62 74",
  kreuze: "M12 38 L32 62 M32 38 L12 62 M40 38 L60 62 M60 38 L40 62 M68 38 L88 62 M88 38 L68 62",
  kringel: "M6 58 C18 20 34 30 26 50 C18 68 38 72 46 46 C52 24 66 32 58 52 C52 70 72 70 92 36",
  knall: "M50 8 L58 28 L78 16 L72 38 L94 44 L74 56 L86 78 L62 70 L52 92 L42 70 L18 80 L28 58 L6 48 L28 38 L20 16 L42 28 Z",
  hand: "M34 88 L30 56 L18 40 C16 30 26 32 34 46 L34 16 C36 8 44 10 44 18 L46 40 L50 12 C54 4 60 8 59 16 L57 42 L66 20 C72 14 76 20 73 27 L67 48 L78 38 C86 36 86 44 80 50 L66 72 L64 88 Z",
  hi: "M16 20 L18 78 M48 18 L48 78 M17 50 L48 46 M68 42 L68 78 M68 22 L69 26 M86 16 L85 60 M85 74 L86 78",
  tausch: "M14 38 L78 34 M62 20 L80 34 L64 48 M86 66 L22 70 M38 54 L20 70 L36 84",
  ballon: "M50 6 C76 6 82 30 76 46 C70 62 56 70 50 72 C44 70 30 62 24 46 C18 30 24 6 50 6 M50 72 L44 80 L57 79 Z M36 22 C32 28 32 34 34 40",
};
