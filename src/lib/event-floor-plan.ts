/**
 * Ausstellerplan der New Year Cardshow am 3. Januar 2027 im DAS K Kornwestheim.
 * Ausgelesen aus „03.01.27-DAS-K-Ausstellerplan.pdf“ (Tracacon): Tische, Standnummern und Händler.
 * Privatpersonen nur mit Vorname und zwei Buchstaben des Nachnamens (Wunsch von Tracacon), sonst Shop-Name.
 * Koordinaten in PDF-Punkten, auf den Planausschnitt verschoben. Gilt nur für diesen einen Termin.
 */

export type FloorTable = { x: number; y: number; w: number; h: number; angle?: number; nr: number | null; color: "purple" | "red" | "lime" | "turquoise" };
export type FloorArea = { key: string; d?: string; rect?: [number, number, number, number]; fill: string; label: { x: number; y: number } };

export const FLOOR_VIEWBOX = "0 0 1050 620";

/** Gehbereich der Messe (hellgrün) */
export const FLOOR_PATH = "M27.4 77.6 297.5 77.6 297.5 43.5 336.1 43.5 336.1 77.6 962.6 77.6 962.6 8.4 1042.1 8.4 1042.1 244.4 972.8 244.4 972.8 457.8 745.8 457.8 745.8 311.4 574.4 311.4 574.4 292.1 504.1 292.1 504.1 317.1 476.8 317.1 476.8 292.1 423.5 292.1 423.5 496.4 345.2 496.4 345.2 293.2 189.7 293.2 189.7 222.9 98.9 222.9 98.9 496.4 27.4 496.4Z";

export const FLOOR_AREAS: FloorArea[] = [
  { key: "wc", rect: [336.1, 8.4, 279.2, 69.2], fill: "#abd9f7", label: { x: 475, y: 41 } },
  { key: "coat", rect: [145.4, 44.7, 152.1, 34.0], fill: "#ffe69b", label: { x: 221.5, y: 61.7 } },
  { key: "trade", d: "M440.5 317.1 534.7 317.1 534.7 489.6 510.9 489.6 510.9 494.1 463.2 494.1 463.2 489.6 440.5 489.6Z", fill: "#acf1ef", label: { x: 487.6, y: 403 } },
  { key: "food", d: "M443.9 522.5 487.0 522.5 487.0 494.1 532.4 494.1 532.4 523.6 703.8 523.6 703.8 615.6 443.9 615.6Z", fill: "#dbee9d", label: { x: 572, y: 557 } },
  { key: "chill", rect: [790.1, 458.9, 91.9, 123.8], fill: "#ffdcae", label: { x: 836, y: 522 } },
];

/** Direkter Besucher-Durchgang zwischen Restaurant und Chill Area. Keine angenommene Türposition. */
export const FLOOR_FOOD_CHILL = {
  bridge: [703, 524, 88, 58],
  arrows: "M692 553H802 M692 553l7-6 M692 553l7 6 M802 553l-7-6 M802 553l-7 6",
} as const;

/** Feste Punkte: Eingang, Ausgang, Tageskasse */
export const FLOOR_MARKERS = [
  { key: "entrance", x: 62.5, y: 445, fill: "#147653" },
  { key: "exit", x: 383.8, y: 477.7, fill: "#a82142" },
  { key: "cashDesk", x: 165, y: 478, fill: "#120d17" },
] as const;

/** Reihenfolge = fortlaufende öffentliche Standnummer (siehe unten). odoo = Kontakt-ID (res.partner) der Tischbuchung in Odoo, aus Tracacons Händlerliste (Zeile = Standnummer) abgeglichen. Fehlt, wo keine Buchung eindeutig passt. */
export const FLOOR_DEALERS: { nr: number; name: string; odoo?: number }[] = [
  { nr: 33, name: "Game-Shop", odoo: 326 },
  { nr: 7, name: "Tayfun", odoo: 283 },
  { nr: 18, name: "Reiskanzler" },
  { nr: 11, name: "Theo Ge.", odoo: 68 },
  { nr: 19, name: "7-Eleven Games", odoo: 82 },
  { nr: 34, name: "About Mew", odoo: 67 },
  { nr: 31, name: "CardToon" },
  { nr: 2, name: "Alexander Ro.", odoo: 87 },
  { nr: 9, name: "Schwaben TCG", odoo: 317 },
  { nr: 40, name: "Atelier Love Murrat", odoo: 371 },
  { nr: 35, name: "Strongvision" },
  { nr: 47, name: "TRACACON" },
  { nr: 6, name: "Nick 3 Corners", odoo: 409 },
  { nr: 4, name: "Robin Gi.", odoo: 305 },
  { nr: 17, name: "Theodoros Pa.", odoo: 279 },
  { nr: 43, name: "Emre Il.", odoo: 336 },
  { nr: 5, name: "Franken Cards", odoo: 390 },
  { nr: 3, name: "Hooked Cards", odoo: 260 },
  { nr: 37, name: "Dream Cards", odoo: 311 },
  { nr: 10, name: "Tobis Pokémon Shop", odoo: 75 },
  { nr: 24, name: "Verleihnix", odoo: 19 },
  { nr: 21, name: "Slabline", odoo: 324 },
  { nr: 27, name: "Nick Kö.", odoo: 277 },
  { nr: 12, name: "RoCollector", odoo: 284 },
  { nr: 8, name: "Pascal Be." },
  { nr: 36, name: "Hey, Tze!", odoo: 286 },
  { nr: 30, name: "Pokémago & DOCA CARDS", odoo: 393 },
  { nr: 42, name: "Ahmet Is.", odoo: 391 },
  { nr: 25, name: "Poke J J J", odoo: 290 },
  { nr: 14, name: "Pierre Kü.", odoo: 270 },
  { nr: 29, name: "BeNguyen", odoo: 288 },
  { nr: 13, name: "Emre Er.", odoo: 59 },
  { nr: 45, name: "Robin St.", odoo: 80 },
  { nr: 44, name: "Sabrinas Poke-Lädle", odoo: 407 },
  { nr: 15, name: "ZensMansion", odoo: 247 },
  { nr: 16, name: "Daniel Sw.", odoo: 299 },
  { nr: 23, name: "Devid De.", odoo: 58 },
  { nr: 26, name: "Ignazio Ba.", odoo: 50 },
  { nr: 28, name: "CardStorage", odoo: 281 },
  { nr: 32, name: "Luke", odoo: 73 },
  { nr: 38, name: "Mirco La.", odoo: 310 },
  { nr: 39, name: "Manuel Ha.", odoo: 267 },
  { nr: 41, name: "Patriks Trödelladen", odoo: 320 },
  { nr: 20, name: "Michael Be.", odoo: 349 },
  { nr: 22, name: "Dejan", odoo: 25 },
  // Finaler Aufbauplan 01.01.2027, Blatt 4–6: Stand 46; Kurzname Burak Ko. vom Veranstalter am 01.01. bestätigt.
  { nr: 46, name: "Burak Ko." },
];

/**
 * Fortlaufende Standnummern im Plan, in der App und im 3D-Rundgang: Weg vom Eingang durch die Halle.
 * Die „interne Nummer“ (nr, fester Schlüssel im Plan) bleibt der feste Schlüssel für Buchung, Konten und
 * Datenbank. Gezeigt wird überall standLabel(nr). Reihenfolge = Reihenfolge von FLOOR_DEALERS.
 */
export const FLOOR_STAND_ORDER: readonly number[] = FLOOR_DEALERS.map((d) => d.nr);
/** Links speichern die ID. Auf dem Schild steht die aktuelle Laufnummer. */
export function standPath(event: string, nr: number) {
  return `/termine/${event}?stand=${nr}#hallenplan`;
}
const LABELS = new Map(FLOOR_STAND_ORDER.map((nr, i) => [nr, i + 1]));
/** Auf Schildern, Listen und Karten gezeigte Standnummer zur internen Nummer */
export const standLabel = (nr: number): number => LABELS.get(nr) ?? nr;

/**
 * Ersetzt bei automatisch erzeugten Händler-Challenge-Stationen („Händler-Challenge · Stand <intern> · …“)
 * die interne Stand-ID durch die öffentliche Laufnummer, damit Besucher und Team nie interne Nummern sehen.
 * Ist eine interne Stand-ID unbekannt/nicht mehr zugeordnet, wird der Standnummer-Teil weggelassen.
 */
export function formatStationDisplayName(name: string, internalStandNr?: number | null): string {
  const match = /^(Händler-Challenge\s*·\s*)Stand\s+(\d+)(\s*·\s*)(.*)$/.exec(name);
  if (!match) return name;
  const nr = internalStandNr ?? Number(match[2]);
  const pub = LABELS.get(nr);
  return pub !== undefined ? `${match[1]}Stand ${pub}${match[3]}${match[4]}` : `${match[1]}${match[4]}`;
}

/** Standnummer-Schilder: [Nummer, x, y] */
export const FLOOR_BADGES: [number, number, number][] = [[2, 301.7, 211.6], [3, 930.9, 72.9], [43, 832, 72.9], [5, 874.1, 72.4], [6, 581.5, 273.6], [7, 312.8, 90.9], [8, 1012.6, 189.3], [9, 387.3, 212], [9, 486, 212], [10, 913, 128.4], [45, 950.1, 286.9], [44, 950.1, 315.1], [12, 949.3, 164.4], [13, 873.1, 297.1], [14, 892.8, 260.8], [15, 778, 318.5], [16, 778, 347.2], [17, 749.2, 72.4], [18, 380.8, 95.1], [19, 167.7, 167], [20, 950.5, 386.2], [21, 756.7, 185], [22, 950.5, 429], [23, 778, 375.4], [24, 1012.6, 119.1], [25, 856, 240.7], [26, 778, 403.8], [27, 870.1, 185], [28, 778, 432.4], [29, 844.4, 297.1], [30, 757.5, 242.3], [31, 450.8, 152.5], [32, 856, 353.3], [33, 60.6, 139.6], [34, 287.5, 152.5], [35, 266.9, 268], [36, 720.7, 288.6], [37, 771.2, 128.9], [38, 884.2, 352.8], [39, 844.8, 409.7], [40, 570.9, 191.8], [41, 892.8, 401.1], [47, 525.5, 274.1], [4, 624.4, 273.6], [42, 777.7, 276.2], [11, 574.1, 94.3], [46, 950.2, 258.6]];

/** Einzelne Tische; nr = Standnummer, null = freier Tisch (laut Tracacon steht dort niemand). */
export const FLOOR_TABLES: FloorTable[] = [
  { x: 273.8, y: 206.4, w: 27.4, h: 10.3, nr: 2, color: "red" },
  { x: 302.1, y: 206.4, w: 27.4, h: 10.3, nr: 2, color: "red" },
  { x: 931.3, y: 66.8, w: 27.4, h: 10.3, nr: 3, color: "red" },
  { x: 903.1, y: 67.7, w: 27.4, h: 10.3, nr: 3, color: "red" },
  { x: 818.3, y: 67.7, w: 27.4, h: 10.3, nr: 43, color: "red" },
  { x: 845.7, y: 66.8, w: 28.2, h: 11.2, nr: 5, color: "purple" },
  { x: 874.8, y: 66.8, w: 27.4, h: 11.2, nr: 5, color: "purple" },
  { x: 546.1, y: 89.1, w: 27.4, h: 10.3, nr: 11, color: "red" },
  { x: 574.3, y: 89.1, w: 28.3, h: 10.3, nr: 11, color: "red" },
  { x: 298.6, y: 85.7, w: 28.3, h: 10.3, nr: 7, color: "purple" },
  { x: 288, y: 73.8, w: 10.6, h: 22.2, nr: 7, color: "purple" },
  { x: 1007.5, y: 161.9, w: 10.3, h: 27.4, nr: 8, color: "purple" },
  { x: 1007.5, y: 189.3, w: 10.3, h: 27.4, nr: 8, color: "purple" },
  { x: 344.9, y: 206.4, w: 27.4, h: 11.1, nr: 9, color: "purple" },
  { x: 373.1, y: 206.4, w: 28.3, h: 11.1, nr: 9, color: "purple" },
  { x: 402.2, y: 206.4, w: 27.4, h: 11.1, nr: 9, color: "purple" },
  { x: 443.3, y: 206.4, w: 28.3, h: 11.1, nr: 9, color: "purple" },
  { x: 472.4, y: 206.4, w: 27.4, h: 11.1, nr: 9, color: "purple" },
  { x: 500.7, y: 206.4, w: 27.4, h: 11.1, nr: 9, color: "purple" },
  { x: 870.5, y: 123.3, w: 27.4, h: 10.3, nr: 10, color: "red" },
  { x: 899.6, y: 123.3, w: 27.4, h: 10.3, nr: 10, color: "red" },
  { x: 927.9, y: 123.3, w: 27.4, h: 10.3, nr: 10, color: "red" },
  { x: 945.0, y: 244.9, w: 10.3, h: 27.4, nr: 46, color: "red" },
  { x: 955.2, y: 217.1, w: 10.3, h: 27.4, angle: 40, nr: 46, color: "red" },
  { x: 945.0, y: 273.2, w: 10.3, h: 27.4, nr: 45, color: "purple" },
  { x: 944.2, y: 150.7, w: 10.2, h: 27.4, nr: 12, color: "purple" },
  { x: 927.0, y: 179.9, w: 27.4, h: 10.2, nr: 12, color: "purple" },
  { x: 859.4, y: 292.0, w: 27.4, h: 10.3, nr: 13, color: "red" },
  { x: 870.5, y: 235.5, w: 27.4, h: 10.3, nr: 14, color: "purple" },
  { x: 887.6, y: 246.6, w: 10.3, h: 28.3, nr: 14, color: "purple" },
  { x: 772.1, y: 248.3, w: 11.1, h: 27.4, nr: 42, color: "purple" },
  { x: 772.1, y: 276.6, w: 11.1, h: 27.4, nr: 42, color: "purple" },
  { x: 772.9, y: 304.8, w: 10.3, h: 27.4, nr: 15, color: "red" },
  { x: 772.9, y: 333.1, w: 10.3, h: 28.2, nr: 16, color: "purple" },
  { x: 679.6, y: 66.8, w: 27.4, h: 11.2, nr: 17, color: "purple" },
  { x: 707.9, y: 66.8, w: 27.4, h: 11.2, nr: 17, color: "purple" },
  { x: 736.1, y: 66.8, w: 27.4, h: 11.2, nr: 17, color: "purple" },
  { x: 790.9, y: 66.8, w: 26.5, h: 11.2, nr: 17, color: "purple" },
  { x: 763.5, y: 67.7, w: 27.4, h: 10.3, nr: 17, color: "purple" },
  { x: 338.9, y: 90.0, w: 27.4, h: 10.2, nr: 18, color: "red" },
  { x: 367.1, y: 90.0, w: 27.4, h: 10.2, nr: 18, color: "red" },
  { x: 395.4, y: 90.0, w: 27.4, h: 10.2, nr: 18, color: "red" },
  { x: 125.7, y: 161.9, w: 27.4, h: 10.2, nr: 19, color: "red" },
  { x: 154.0, y: 161.9, w: 27.4, h: 10.2, nr: 19, color: "red" },
  { x: 125.7, y: 172.1, w: 10.3, h: 27.4, nr: 19, color: "red" },
  { x: 181.4, y: 173.0, w: 10.2, h: 27.4, nr: 19, color: "red" },
  { x: 125.7, y: 200.4, w: 10.3, h: 27.4, nr: 19, color: "red" },
  { x: 181.4, y: 202.1, w: 11.1, h: 27.4, nr: 19, color: "red" },
  { x: 945.0, y: 372.5, w: 11.1, h: 27.4, nr: 20, color: "red" },
  { x: 700.2, y: 179.9, w: 28.2, h: 10.2, nr: 21, color: "purple" },
  { x: 728.4, y: 179.9, w: 28.3, h: 10.2, nr: 21, color: "purple" },
  { x: 756.7, y: 179.9, w: 28.2, h: 10.2, nr: 21, color: "purple" },
  { x: 784.9, y: 179.9, w: 28.3, h: 10.2, nr: 21, color: "purple" },
  { x: 945.0, y: 400.7, w: 11.1, h: 28.3, nr: 22, color: "purple" },
  { x: 945.0, y: 429.0, w: 11.1, h: 28.2, nr: 22, color: "purple" },
  { x: 772.9, y: 361.3, w: 10.3, h: 28.3, nr: 23, color: "red" },
  { x: 1007.5, y: 77.1, w: 10.3, h: 27.4, nr: 24, color: "red" },
  { x: 1007.5, y: 105.4, w: 10.3, h: 27.4, nr: 24, color: "red" },
  { x: 1007.5, y: 133.6, w: 10.3, h: 27.4, nr: 24, color: "red" },
  { x: 831.1, y: 235.5, w: 10.3, h: 27.4, nr: 25, color: "red" },
  { x: 842.3, y: 235.5, w: 27.4, h: 10.3, nr: 25, color: "red" },
  { x: 772.9, y: 389.6, w: 10.3, h: 28.3, nr: 26, color: "purple" },
  { x: 814.0, y: 179.9, w: 27.4, h: 10.2, nr: 27, color: "red" },
  { x: 842.3, y: 179.9, w: 27.4, h: 10.2, nr: 27, color: "red" },
  { x: 870.5, y: 179.9, w: 27.4, h: 10.2, nr: 27, color: "red" },
  { x: 898.8, y: 179.9, w: 27.4, h: 10.2, nr: 27, color: "red" },
  { x: 772.9, y: 418.7, w: 10.3, h: 27.4, nr: 28, color: "red" },
  { x: 830.3, y: 263.8, w: 11.1, h: 27.3, nr: 29, color: "purple" },
  { x: 830.3, y: 292.0, w: 28.2, h: 10.3, nr: 29, color: "purple" },
  { x: 715.6, y: 237.2, w: 27.4, h: 10.3, nr: 30, color: "purple" },
  { x: 743.8, y: 237.2, w: 27.4, h: 10.3, nr: 30, color: "red" },
  { x: 715.6, y: 247.5, w: 10.2, h: 27.4, nr: 30, color: "purple" },
  { x: 338.0, y: 147.3, w: 27.4, h: 10.3, nr: 31, color: "purple" },
  { x: 366.3, y: 147.3, w: 27.4, h: 10.3, nr: 31, color: "purple" },
  { x: 394.5, y: 147.3, w: 27.4, h: 10.3, nr: 31, color: "purple" },
  { x: 422.8, y: 147.3, w: 27.4, h: 10.3, nr: 31, color: "purple" },
  { x: 451.0, y: 147.3, w: 28.3, h: 10.3, nr: 31, color: "purple" },
  { x: 479.3, y: 147.3, w: 28.2, h: 10.3, nr: 31, color: "purple" },
  { x: 507.5, y: 147.3, w: 28.3, h: 10.3, nr: 31, color: "purple" },
  { x: 535.8, y: 147.3, w: 28.2, h: 10.3, nr: 31, color: "purple" },
  { x: 830.3, y: 347.7, w: 11.1, h: 28.2, nr: 32, color: "purple" },
  { x: 842.3, y: 347.7, w: 27.4, h: 11.1, nr: 32, color: "purple" },
  { x: 55.5, y: 75.4, w: 27.4, h: 10.3, nr: 33, color: "red" },
  { x: 83.8, y: 75.4, w: 27.4, h: 10.3, nr: 33, color: "red" },
  { x: 55.5, y: 86.5, w: 27.4, h: 10.3, nr: 33, color: "red" },
  { x: 55.5, y: 97.7, w: 10.3, h: 27.4, nr: 33, color: "red" },
  { x: 55.5, y: 125.9, w: 10.3, h: 27.4, nr: 33, color: "red" },
  { x: 55.5, y: 154.2, w: 10.3, h: 27.4, nr: 33, color: "red" },
  { x: 38.4, y: 182.4, w: 27.4, h: 10.3, nr: 33, color: "red" },
  { x: 273.8, y: 147.3, w: 27.4, h: 10.3, nr: 34, color: "red" },
  { x: 302.1, y: 147.3, w: 27.4, h: 10.3, nr: 34, color: "red" },
  { x: 273.8, y: 158.4, w: 10.3, h: 27.4, nr: 34, color: "red" },
  { x: 195.9, y: 262.9, w: 28.3, h: 10.3, nr: 35, color: "red" },
  { x: 225.0, y: 262.9, w: 27.4, h: 10.3, nr: 35, color: "red" },
  { x: 253.3, y: 262.9, w: 27.4, h: 10.3, nr: 35, color: "red" },
  { x: 281.5, y: 262.9, w: 27.4, h: 10.3, nr: 35, color: "red" },
  { x: 309.8, y: 262.9, w: 27.4, h: 10.3, nr: 35, color: "red" },
  { x: 715.6, y: 274.9, w: 10.2, h: 27.4, nr: 36, color: "red" },
  { x: 701.0, y: 123.3, w: 27.4, h: 11.2, nr: 37, color: "purple" },
  { x: 729.3, y: 123.3, w: 27.4, h: 11.2, nr: 37, color: "purple" },
  { x: 757.5, y: 123.3, w: 27.4, h: 11.2, nr: 37, color: "purple" },
  { x: 785.8, y: 123.3, w: 27.4, h: 11.2, nr: 37, color: "purple" },
  { x: 814.0, y: 123.3, w: 27.4, h: 11.2, nr: 37, color: "purple" },
  { x: 842.3, y: 123.3, w: 28.2, h: 11.2, nr: 37, color: "purple" },
  { x: 701.0, y: 134.5, w: 10.3, h: 28.2, nr: 37, color: "purple" },
  { x: 870.5, y: 347.7, w: 27.4, h: 10.2, nr: 38, color: "red" },
  { x: 831.1, y: 376.8, w: 10.3, h: 27.4, nr: 39, color: "red" },
  { x: 831.1, y: 405.0, w: 27.4, h: 9.4, nr: 39, color: "red" },
  { x: 565.7, y: 178.1, w: 10.3, h: 27.4, nr: 40, color: "red" },
  { x: 548.6, y: 206.4, w: 27.4, h: 10.3, nr: 40, color: "red" },
  { x: 887.6, y: 387.0, w: 10.3, h: 28.3, nr: 41, color: "purple" },
  { x: 858.5, y: 404.2, w: 28.3, h: 11.1, nr: 41, color: "purple" },
  { x: 498.1, y: 268.9, w: 27.4, h: 10.3, nr: 47, color: "turquoise" },
  { x: 525.5, y: 268.9, w: 27.4, h: 10.3, nr: 47, color: "turquoise" },
  { x: 554.6, y: 268.9, w: 26.6, h: 9.4, nr: 6, color: "red" },
  { x: 582.9, y: 268.9, w: 26.5, h: 9.4, nr: 6, color: "red" },
  { x: 611.1, y: 268.9, w: 26.6, h: 9.4, nr: 4, color: "red" },
  { x: 945.0, y: 301.4, w: 10.3, h: 27.4, nr: 44, color: "red" },
];
