// Einmalige Probe: Feldnamen eines TCGdex-Sets und mögliche Bildadressen anderer Quellen
const j = async (u) => { const r = await fetch(u); return r.ok ? r.json() : `HTTP ${r.status}`; };
const head = async (u) => { try { const r = await fetch(u, { method: "GET" }); return `${r.status} ${r.headers.get("content-type")} ${r.headers.get("content-length")}`; } catch (e) { return String(e); } };
for (const id of ["mep", "svp", "miscp", "tk-xy-sy", "sm7.5", "2021swsh", "30th-c"]) {
  const s = await j(`https://api.tcgdex.net/v2/en/sets/${id}`);
  console.log("SET", id, typeof s === "string" ? s : JSON.stringify({ ...s, cards: (s.cards || []).slice(0, 3) }).slice(0, 700));
}
const tries = [
  "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/MEP/MEP_001_R_EN_LG.png",
  "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/MEP/MEP_001_R_EN.png",
  "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/SVP/SVP_205_R_EN_LG.png",
  "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/DRM/DRM_1_R_EN_LG.png",
  "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/DRM/DRM_001_R_EN_LG.png",
  "https://limitlesstcg.nyc3.digitaloceanspaces.com/tpci/MEP/MEP_001_R_DE_LG.png",
  "https://images.pokemontcg.io/mep/1_hires.png",
  "https://images.scrydex.com/pokemon/mep-1/large",
  "https://dz3we2x72f7ol.cloudfront.net/expansions/mega-evolution-black-star-promos/en-us/MEP_EN_1.png",
];
for (const u of tries) console.log("PROBE", await head(u), u);
for (const u of ["https://limitlesstcg.com/cards/MEP/1", "https://pkmncards.com/?s=ancient+mew"]) {
  const r = await fetch(u); const t = await r.text(); console.log("PAGE", r.status, u, (t.match(/https:\/\/[^"' ]+\.(png|jpg|webp)/g) || []).filter((x) => /MEP|mew|card/i.test(x)).slice(0, 8).join(" "));
}
