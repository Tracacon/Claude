// Erzeugt das Planbild public/hallenplan/new-year-cardshow-2027.jpg (Homepage tracacon.de, Odoo-Block auf der Eventseite)
// aus src/lib/event-floor-plan.ts. Nach jeder Planänderung neu erzeugen:
//   node --experimental-strip-types scripts/hallenplan/planbild.mjs
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const plan = await import(pathToFileURL(resolve("src/lib/event-floor-plan.ts")).href);
const font = (w) => readFileSync(`node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-${w}-normal.woff2`).toString("base64");
const FILL = { purple: "#653aa5", red: "#d84b60", lime: "#b9ed74", turquoise: "#52cbd4" };
const AREA = { wc: "WC", coat: "GARDEROBE", trade: "TRADE AREA", food: "DRINKS & FOOD", chill: "CHILL AREA" };
const MARK = { entrance: "EINGANG", exit: "AUSGANG", cashDesk: "TAGESKASSE" };

const areas = plan.FLOOR_AREAS.map((a) => {
  const shape = a.rect
    ? `<rect x="${a.rect[0]}" y="${a.rect[1]}" width="${a.rect[2]}" height="${a.rect[3]}" rx="6" fill="${a.fill}" stroke="#120d17" stroke-width="1.5"/>`
    : `<path d="${a.d}" fill="${a.fill}" stroke="#120d17" stroke-width="1.5"/>`;
  return `${shape}<text x="${a.label.x}" y="${a.label.y}" text-anchor="middle" dominant-baseline="central" font-size="17" font-weight="800" fill="#120d17">${AREA[a.key]}</text>`;
}).join("");
const bridge = plan.FLOOR_FOOD_CHILL;
const markers = plan.FLOOR_MARKERS.map((m) => {
  const w = MARK[m.key].length * 9 + 18;
  return `<g transform="translate(${m.x} ${m.y})"><rect x="${-w / 2}" y="-13" width="${w}" height="26" rx="6" fill="${m.fill}"/><text text-anchor="middle" dominant-baseline="central" fill="#fff" font-size="15" font-weight="800">${MARK[m.key]}</text></g>`;
}).join("");
const tables = plan.FLOOR_TABLES.map((t) => t.nr
  ? `<rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}"${t.angle ? ` transform="rotate(${t.angle} ${t.x+t.w/2} ${t.y+t.h/2})"` : ""} rx="1.5" fill="${FILL[t.color]}" stroke="#fff" stroke-width="0.8"/>`
  : `<rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}" rx="1.5" fill="#fff" stroke="#8a8f98" stroke-width="1.2" stroke-dasharray="3 2"/>`).join("");
// Fortlaufende Standnummer statt interner Nummer
const badges = plan.FLOOR_BADGES.map(([nr, x, y]) =>
  `<g transform="translate(${x} ${y})"><circle r="11" fill="#fff" stroke="#120d17" stroke-width="1.3"/><text text-anchor="middle" dominant-baseline="central" fill="#120d17" font-size="10.5" font-weight="900" font-family="system-ui,sans-serif">${plan.standLabel(nr)}</text></g>`).join("");

const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:BC;font-weight:700;src:url(data:font/woff2;base64,${font(700)})}
@font-face{font-family:BC;font-weight:800;src:url(data:font/woff2;base64,${font(800)})}
body{margin:0;width:1100px;height:735px;background:#191516;font-family:system-ui,sans-serif}
.card{position:absolute;inset:2px;background:#fff;border:3px solid #120d17;border-radius:24px;box-sizing:border-box;padding:28px 28px}
h1{margin:0;font:800 34px/1 BC,sans-serif;text-transform:uppercase;color:#120d17;letter-spacing:.01em}
p{margin:6px 0 14px;font-size:16px;color:#3a3a3a}
.map{border:2px solid #120d17;border-radius:14px;background:#fbf8f3;padding:6px}
svg{display:block;width:100%;height:auto}svg text{font-family:BC,sans-serif}svg text[font-family^=system]{font-family:system-ui,sans-serif}
</style><div class="card"><h1>Hallenplan &amp; Händler</h1><p>Alle Händlertische der New Year Cardshow im DAS K. Start am Eingang unten links.</p>
<div class="map"><svg viewBox="${plan.FLOOR_VIEWBOX}"><path d="${plan.FLOOR_PATH}" fill="#e1f4ef" stroke="#7cc8b4" stroke-width="1.5"/>${areas}
<rect x="${bridge.bridge[0]}" y="${bridge.bridge[1]}" width="${bridge.bridge[2]}" height="${bridge.bridge[3]}" fill="#d4f4e9"/><path d="${bridge.arrows}" fill="none" stroke="#146456" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
${markers}${tables}${badges}</svg></div></div>`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 1100, height: 735 }, deviceScaleFactor: 1 });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: process.argv[2] ?? "public/hallenplan/new-year-cardshow-2027.jpg", type: "jpeg", quality: 88 });
await browser.close();
