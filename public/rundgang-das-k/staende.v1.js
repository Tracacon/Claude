// Echte Händlerstände der Messe. Die Tische und Standnummern stehen im Grundriss; Name, Tischzahl, Logo,
// Charakter und Shop kommen aus der App (/api/rundgang/staende), also nur bereits dort gezeigte Angaben.
// Ohne Antwort der App bleibt jeder Stand neutral bei „Stand <Nummer>“.
window.Staende = (() => {
  const params = new URLSearchParams(location.search);
  const termin = params.get("termin") ?? "";
  const sprache = params.get("sprache") === "en" ? "en" : "de";
  const stations = DasK.stations.filter(station => station.stand);
  const images = new Map();
  let version = 0;
  const label = nr => (globalThis.StandNr ? globalThis.StandNr.label(nr) : nr);

  // Öffentliche, freigegebene Odoo-Logos dürfen zusätzlich von genau derselben Quelle
  // wie im Hallenplan kommen. Eigene Shop-Uploads und Figuren bleiben auf der App-Domain.
  function logoSources(src) {
    if (typeof src !== "string" || !src.startsWith("/") || src.startsWith("//")) return [];
    const odoo = /^\/api\/rundgang\/standbild\?b=o[0-2]\.([1-9]\d{0,9})$/.exec(src);
    return odoo ? [`https://www.tracacon.de/web/image/${odoo[1]}/160x160`, src] : [src];
  }

  function image(src) {
    if (!src) return null;
    let entry = images.get(src);
    if (!entry) {
      entry = new Image();
      entry.decoding = "async";
      entry.referrerPolicy = "no-referrer";
      entry.addEventListener("load", () => { version++; }, { once: true });
      entry.src = src;
      images.set(src, entry);
    }
    return entry.complete && entry.naturalWidth > 0 ? entry : null;
  }
  // Erstes Logo, das wirklich geladen werden konnte; die übrigen sind Ersatz.
  function logo(stand) {
    for (const src of stand.logos ?? []) {
      const ready = image(src);
      if (ready) return ready;
      if (!images.get(src).complete) return null;
    }
    return null;
  }
  function disc(ctx, picture, x, y, r, ring, cover) {
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = "#fffaf0"; ctx.fill();
    ctx.clip();
    const fit = cover ? Math.max : Math.min;
    const box = cover ? 2 * r : 1.72 * r;
    const scale = fit(box / picture.naturalWidth, box / picture.naturalHeight);
    const w = picture.naturalWidth * scale, h = picture.naturalHeight * scale;
    ctx.drawImage(picture, x - w / 2, y - h / 2, w, h);
    ctx.restore();
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.lineWidth = 2; ctx.strokeStyle = ring; ctx.stroke();
  }
  /** Rundes Schild am Stand: Logo, sonst Charakter, sonst die Standnummer. */
  function marker(ctx, station, x, y, r, active, plain = false) {
    const stand = station.stand;
    const ring = active ? "#ffb93e" : "#233e37";
    const sign = plain ? null : logo(stand);
    const figure = plain ? null : image(stand.figur);
    if (sign) disc(ctx, sign, x, y, r, ring, false);
    else if (figure) disc(ctx, figure, x, y, r, ring, true);
    else {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = active ? "#ffdb8d" : stand.shop ? "#bfe9dc" : "#eae5c3"; ctx.fill();
      ctx.lineWidth = plain ? 1.5 : 2; ctx.strokeStyle = ring; ctx.stroke();
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = "850 " + Math.round(r * .95) + "px system-ui";
      ctx.fillStyle = "#233e37"; ctx.fillText(String(label(stand.number)), x, y + .5);
    }
    if (sign && figure) disc(ctx, figure, x + r * .78, y + r * .62, r * .58, ring, true);
  }

  function tables(stand) {
    return stand.tische ? (stand.tische === 1 ? "1 Tisch" : stand.tische + " Tische") : "";
  }
  function text(stand) {
    if (stand.shop?.angebote > 0) {
      return "Dieser Händler hat einen Shop in der Tracacon App. Dort kannst du dir schon jetzt "
        + (stand.shop.angebote === 1 ? "sein Angebot" : "seine " + stand.shop.angebote + " Angebote") + " ansehen.";
    }
    if (stand.shop) return "Dieser Händler ist in der Tracacon App dabei. Im Profil siehst du, was er zur Messe mitbringt.";
    return stand.name ? "Hier findest du diesen Händler auf der New Year Cardshow." : "Händlerstand auf der New Year Cardshow.";
  }
  function shopLink(stand) {
    if (!stand.shop) return null;
    const offers = stand.shop.angebote > 0;
    return {
      label: offers ? "Shop in der App öffnen" : "Händlerprofil öffnen",
      href: "/" + sprache + "/u/" + encodeURIComponent(stand.shop.nickname) + "?rundgang=" + encodeURIComponent(termin) + (offers ? "&tab=inserate" : ""),
    };
  }
  /** Bilder fürs Infofenster: alle Logos des Standes, die geladen werden können, und der Charakter. */
  function pictures(stand) {
    const row = document.createElement("div");
    row.className = "stand-pictures";
    const add = (sources, className, alt) => {
      if (!sources.length) return;
      const picture = document.createElement("img");
      picture.className = className;
      picture.alt = alt;
      picture.referrerPolicy = "no-referrer";
      let next = 0;
      picture.addEventListener("error", () => { if (next < sources.length) picture.src = sources[next++]; else picture.remove(); });
      picture.src = sources[next++];
      row.append(picture);
    };
    const logos = stand.logos ?? [];
    // Der erste Eintrag kann das selbst hochgeladene Logo sein, die folgenden sind Ersatz oder ein zweiter Händler.
    add(logos, "stand-logo", "Logo von " + (stand.name ?? "Stand " + label(stand.number)));
    if (stand.figur) add([stand.figur], "stand-figure", "Charakter von " + (stand.name ?? "Stand " + label(stand.number)));
    return row;
  }

  function applyFigure(entry) {
    const station=stations.find(s=>s.stand.number===entry.stand&&s.stand.shop?.nickname===entry.nickname);
    if(!station)return;
    station.stand.model=TourAvatar.normalize(entry.avatar);
    station.stand.picture=TourPicture.path(entry.picture);
    version++;
  }
  function actors(){
    return stations.filter(s=>s.stand.shop&&DasK.dealerSpots[s.stand.number]&&!ZusammenProbe.standOnline(s.stand.number))
      .map(s=>({...DasK.dealerSpots[s.stand.number],avatar:s.stand.model,picture:s.stand.picture,
        name:s.stand.name+" · offline",stand:s.stand.number,offline:true}));
  }
  async function load() {
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(termin)) return;
    try {
      const response = await fetch("/api/rundgang/staende?termin=" + termin, { credentials: "same-origin" });
      if (!response.ok) return;
      const list = (await response.json()).staende;
      if (!Array.isArray(list)) return;
      for (const station of stations) {
        const entry = list.find(item => item && item.nr === station.stand.number);
        if (!entry || typeof entry.name !== "string" || !entry.name.trim()) continue;
        const stand = station.stand;
        stand.name = entry.name.trim().slice(0, 60);
        // Nur zeigen, wenn Ausstellerplan und Rundgang dieselbe Tischzahl haben.
        stand.tische = entry.tische === stand.tables ? stand.tables : null;
        stand.logos = Array.isArray(entry.logos) ? entry.logos.slice(0, 4).flatMap(logoSources) : [];
        stand.figur = typeof entry.figur === "string" && entry.figur.startsWith("/api/rundgang/standbild?") ? entry.figur : null;
        const shop = entry.shop;
        stand.shop = shop && typeof shop.nickname === "string" && shop.nickname
          ? { nickname: shop.nickname, angebote: Number.isInteger(shop.angebote) && shop.angebote > 0 ? shop.angebote : 0 } : null;
        station.name = "Stand " + label(stand.number) + " · " + stand.name;
        station.mapLabel = station.name;
      }
      version++;
      const figures=await fetch("/api/rundgang/standfiguren?termin="+termin,{cache:"no-store"});
      if(figures.ok){
        const {figuren}=await figures.json();
        if(Array.isArray(figuren))figuren.forEach(applyFigure);
      }
    } catch { /* Ohne Verbindung zur App bleiben die Stände neutral. */ }
  }
  load();
  return { stations, label, marker, tables, text, shopLink, pictures, actors, applyFigure, version: () => version };
})();
