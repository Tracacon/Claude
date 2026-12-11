// Scanner löst nur aus, wenn eine Karte im Rahmen liegt: Umriss-Suche (findCard) mit Karten und Alltagsbildern.
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { distortImage, distortion, grayOf, normalizeImage, seededRandom } from "../../scripts/katalog/bild";
import { findCard } from "@/lib/scan-detect";

const W = 300;
const H = 420;
const find = async (img: Buffer) => {
  const g = await grayOf(img, 120);
  return findCard(g.data, g.width, g.height);
};
const svg = (body: string, bg = "#8a7") => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="${bg}"/>${body}</svg>`)).jpeg().toBuffer();

describe("Karte im Rahmen erkennen", () => {
  it("findet Karten, auch leicht schräg, mit Rand und Lichtreflex", async () => {
    const r = seededRandom(3);
    let found = 0;
    for (let i = 0; i < 12; i++) {
      const shapes = Array.from({ length: 8 }, () => `<circle cx="${60 + r() * 480}" cy="${110 + r() * 300}" r="${20 + r() * 80}" fill="rgb(${(r() * 255) | 0},${(r() * 255) | 0},${(r() * 255) | 0})"/>`).join("");
      const border = ["#f2d33c", "#c0c0c0", "#e8e8e8"][i % 3];
      const card = await normalizeImage(
        await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="825"><rect width="600" height="825" rx="30" fill="${border}"/><rect x="40" y="90" width="520" height="340" fill="#6aa7d8"/>${shapes}<rect x="40" y="470" width="520" height="240" fill="#fff6c8"/></svg>`)).png().toBuffer(),
      );
      if ((await find(await distortImage(card, distortion(r)))).found) found++;
    }
    expect(found).toBeGreaterThanOrEqual(10);
  });

  it("löst nicht aus bei Holzboden, Fliesen, Schuh, Hand oder Teppich", async () => {
    const scenes = [
      Array.from({ length: 12 }, (_, k) => `<rect x="0" y="${k * 35}" width="${W}" height="34" fill="rgb(${150 + ((k * 37) % 40)},${100 + ((k * 13) % 30)},60)"/>`).join(""),
      `<rect width="${W}" height="${H}" fill="#ddd"/>` + Array.from({ length: 4 }, (_, k) => `<rect x="${k * 100}" y="0" width="4" height="${H}" fill="#666"/><rect x="0" y="${k * 100}" width="${W}" height="4" fill="#666"/>`).join(""),
      `<ellipse cx="150" cy="230" rx="110" ry="170" fill="#222"/><ellipse cx="150" cy="150" rx="60" ry="50" fill="#eee"/>`,
      `<ellipse cx="150" cy="260" rx="100" ry="150" fill="#e0b090"/><rect x="60" y="40" width="30" height="160" rx="15" fill="#e0b090"/>`,
    ];
    for (const body of scenes) expect((await find(await svg(body))).found).toBe(false);
    const r = seededRandom(5);
    const noise = Buffer.alloc(W * H * 3);
    for (let i = 0; i < noise.length; i++) noise[i] = (r() * 255) | 0;
    expect((await find(await sharp(noise, { raw: { width: W, height: H, channels: 3 } }).blur(1.2).jpeg().toBuffer())).found).toBe(false);
  });

  it("ein Rechteck im falschen Format (z. B. quadratisch) ist keine Karte", async () => {
    const square = await svg(`<rect x="15" y="65" width="270" height="270" fill="#f2d33c"/>`, "#333");
    expect((await find(square)).found).toBe(false);
    const card = await svg(`<rect x="12" y="16" width="276" height="388" fill="#f2d33c"/><rect x="40" y="60" width="220" height="150" fill="#6aa7d8"/>`, "#333");
    expect((await find(card)).found).toBe(true);
  });

  it("findet auch Karten, die den Rahmen nur zur Hälfte füllen (man muss nicht nah ran)", async () => {
    for (const [scale, dx, dy] of [[0.5, 0, 0], [0.45, -20, 15], [0.6, 25, -20], [0.4, 0, 0]]) {
      const ch = H * scale;
      const cw = ch * (63 / 88);
      const x = (W - cw) / 2 + dx;
      const y = (H - ch) / 2 + dy;
      const card = await svg(`<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="6" fill="#f2d33c"/><rect x="${x + cw * 0.08}" y="${y + ch * 0.12}" width="${cw * 0.84}" height="${ch * 0.4}" fill="#6aa7d8"/>`, "#333");
      const f = await find(card);
      expect(f.found).toBe(true);
      expect(Math.abs(f.box!.bottom - f.box!.top - scale)).toBeLessThan(0.04);
    }
  });

  it("Karte in der Hand: Daumen auf der Kante, schräg gehalten, Hand dahinter", async () => {
    const ch = H * 0.7;
    const cw = ch * (63 / 88);
    const x = (W - cw) / 2;
    const y = (H - ch) / 2;
    const card = `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="6" fill="#f2d33c"/><rect x="${x + cw * 0.08}" y="${y + ch * 0.12}" width="${cw * 0.84}" height="${ch * 0.4}" fill="#6aa7d8"/>`;
    const thumb = `<ellipse cx="${x + cw * 0.3}" cy="${y + ch}" rx="${cw * 0.14}" ry="${ch * 0.09}" fill="#d9a07c"/>`;
    const finger = `<ellipse cx="${x + cw * 0.85}" cy="${y}" rx="${cw * 0.1}" ry="${ch * 0.06}" fill="#d9a07c"/>`;
    const hand = `<ellipse cx="150" cy="380" rx="140" ry="120" fill="#d9a07c"/>`;
    for (const [bg, extra] of [["#333", ""], ["#eee", ""], ["#555", hand]] as const) {
      for (const rot of [0, 5, 9]) {
        for (const parts of [thumb, thumb + finger]) {
          const img = await sharp(await svg(`${extra}<g transform="rotate(${rot} ${W / 2} ${H / 2})">${card}${parts}</g>`, bg)).blur(0.8).jpeg().toBuffer();
          expect((await find(img)).found, `${bg} ${rot}°`).toBe(true);
        }
      }
    }
  });

  it("zu kleine Bilder werden abgelehnt", () => {
    expect(findCard(new Uint8Array(10 * 10), 10, 10).found).toBe(false);
  });
});
