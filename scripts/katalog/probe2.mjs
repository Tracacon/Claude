const head = async (u) => { try { const r = await fetch(u, { method: "GET", headers: { Range: "bytes=0-100" } }); return `${r.status} ${r.headers.get("content-type")}`; } catch (e) { return String(e).slice(0, 60); } };
const j = async (u) => { const r = await fetch(u); return r.ok ? r.json() : null; };
for (const id of ["mfb", "tk-hs-r", "tk-dp-m", "exu", "2023sv", "2024sv", "xya", "ex5.5", "2017sm", "2018sm"]) {
  const s = await j(`https://api.tcgdex.net/v2/en/sets/${id}`);
  console.log("SET", id, s?.name, JSON.stringify(s?.abbreviation), s?.serie?.id, s?.releaseDate, (s?.cards || []).slice(0, 2).map((c) => c.id + " " + c.name).join(", "));
}
const urls = [
  "https://images.scrydex.com/pokemon/mcd23-1/large", "https://images.scrydex.com/pokemon/mcd24-1/large",
  "https://images.scrydex.com/pokemon/svp-85/large", "https://images.scrydex.com/pokemon/svp-190/large", "https://images.scrydex.com/pokemon/mep-93/large",
  "https://images.scrydex.com/pokemon/tk-hs-r-1/large", "https://images.scrydex.com/pokemon/hstk1-1/large",
  "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/SVP/SVP_085_R_EN_LG.png", "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/SVP/SVP_190_R_EN_LG.png",
  "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/MEP/MEP_093_R_EN_LG.png", "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/MCD23/MCD23_001_R_EN_LG.png",
];
for (const u of urls) console.log("PROBE", await head(u), u);
for (const q of ["my first battle", "trainer kit raichu", "unown a unseen forces", "mcdonalds 2023", "pikachu grey felt hat"]) {
  const r = await fetch(`https://pkmncards.com/?s=${encodeURIComponent(q)}`); const t = await r.text();
  console.log("PKMN", r.status, q, [...new Set(t.match(/https:\/\/pkmncards\.com\/wp-content\/uploads\/[a-z0-9.\-]+\.(jpg|png)/g) || [])].slice(0, 6).join(" "));
}
for (const u of ["https://www.tcgcollector.com/sets/1/base-set", "https://bulbapedia.bulbagarden.net/wiki/My_First_Battle_(TCG)"]) {
  const r = await fetch(u); console.log("PAGE", r.status, u);
}
