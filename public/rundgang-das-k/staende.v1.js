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
    const entry = challengeByStand.get(stand.number);
    const figure = plain ? null : image(entry?.portraits[0]?.src);
    if (sign) disc(ctx, sign, x, y, r, ring, false);
    else if (figure) disc(ctx, figure, x, y, r, ring, true);
    else {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = active ? "#ffdb8d" : entry ? "#deb2ee" : stand.shop ? "#bfe9dc" : "#eae5c3"; ctx.fill();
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
    for (const figure of challengeByStand.get(stand.number)?.portraits ?? [])
      add([figure.src], "stand-figure", "Legetrick-Figur: " + figure.name);
    return row;
  }

  const dasKShow=termin==="c770cd6b-d38a-4269-ab29-d157e2c71f03";
  const teamIllustrations={
    dani:"dani-new-year.webp",
    micha:"micha-ticketkontrolle.webp",
    patrick:"patrick-ticketkontrolle.webp",
    julian:"julian-tageskasse.webp",
    cat:"cat-catering.webp",
    danny:"danny-fotograf.webp",
    "cartel-blue":"cartel-de-cards-blau.webp",
    "cartel-red":"cartel-de-cards-rot.webp",
    sandro:"sandro-sir.webp",
    chan:"chan-doca-cards.webp",
    pokemago:"pokemago-stand.webp",
    devid:"devid-stand.webp",
    reiskanzler:"reiskanzler-stand.webp",
    schwaben:"schwaben-tcg-legetrick.webp",
    "emre-er":"emre-er-stand.webp",
    andy:"strongvision-andy.webp",
    barry:"barry-game-shop.webp",
    marco:"marco-game-shop.webp",
    mark:"mark-pokeprime.webp",
    theodor:"theo-ge-stand.webp",
    "atelier-a":"atelier-love-links.webp",
    "atelier-b":"atelier-love-rechts.webp",
  };
  // Interne Nummer und bestätigte Ausstellerbezeichnung gemeinsam prüfen.
  const dealerGroups=[
    {stand:33,match:/^Game[\s-]*Shop$/i,figures:[
      {actor:"barry",name:"Barry · Game-Shop",offset:-.58},{actor:"marco",name:"Marco · Game-Shop",offset:.58},
    ]},
    {stand:9,match:/^Schwaben\s+TCG$/i,figures:[{actor:"schwaben",name:"Schwaben TCG",offset:.33}]},
    {stand:18,match:/^Reiskanzler$/i,figures:[{actor:"reiskanzler",name:"Reiskanzler",offset:.33}]},
    {stand:13,match:/^Emre\s+Er\.?$/i,figures:[{actor:"emre-er",name:"Emre Er.",offset:.33}]},
    {stand:30,match:/^Pok[ée]mago\s*&\s*Do[ck]a\s+Cards$/i,figures:[
      {actor:"pokemago",name:"Pokémago",offset:0},{actor:"chan",name:"Chan · Doka Cards",offset:.52},
    ]},
    {stand:23,match:/^Devi[dt](?:\s|$)/i,figures:[{actor:"devid",name:"Devid",offset:0}]},
    {stand:11,match:/^Theo(?:dor[ou]s)?\s+Ge\.?$/i,figures:[{actor:"theodor",name:"Theo Ge.",offset:0}]},
    {stand:35,match:/^Strong[\s-]*Vision$/i,figures:[{actor:"andy",name:"Andy · Strong Vision",offset:.33}]},
    {stand:40,match:/^Atelier\s+Love(?:\s|$)/i,figures:[
      {actor:"atelier-a",name:"Atelier Love",offset:-.52},{actor:"atelier-b",name:"Atelier Love",offset:0},
    ]},
  ];
  // Rundweg über alle Stände: immer zum nächsten noch nicht besuchten Stand (Luftlinie), die Wege selbst legt DasK.route durch die Gänge.
  function standTour(startId){
    const todo=(DasK.stations??[]).filter(s=>s.stand&&s.id);
    let at=(DasK.stations??[]).find(s=>s.id===startId)??todo[0];
    const order=[];
    while(todo.length&&at){
      let best=0;
      for(let i=1;i<todo.length;i++)if(DasK.distance(at,todo[i])<DasK.distance(at,todo[best]))best=i;
      at=todo.splice(best,1)[0];
      order.push(at.id);
    }
    return order;
  }
  const patrols={
    cat:{ids:["stand-33","stand-18","stand-19","stand-11","stand-34","stand-9","stand-40","stand-15","stand-28","stand-6","stand-30","stand-33"],speed:.00265,pause:420,phase:5800},
    danny:{ids:["entrance",...standTour("entrance"),"trade","food","entrance"],speed:.0016,pause:2600,phase:1900},
  };
  // Gemeinsamer Rundweg; Rot folgt Blau auf demselben Pfad durch die Türen.
  // Konstantes Tempo ohne Pausen, damit der Abstand beim Überqueren eng bleibt.
  const cartelKey="cartel-blue",cartelGapMs=670;
  patrols[cartelKey]={
    ids:["stand-4","trade","food","chill","stand-28","stand-4"],
    speed:.00135,pause:0,phase:8800,
  };
  // Eigener durchgehender Creator-Rundweg; keine Händler- oder Challenge-Zuordnung.
  patrols.sandro={
    ids:["entrance","stand-28","chill","stand-4","food","trade","entrance"],
    speed:.0015,pause:0,phase:13700,
  };
  const whiteSourceArt=new Set(["patrick","cat","danny","chan","pokemago","devid","theodor","atelier-a","atelier-b"]);
  const illustrationSrc=actor=>dasKShow&&Object.hasOwn(teamIllustrations,actor)?"/rundgang-das-k/assets/"+teamIllustrations[actor]:null;
  function illustration(actor){
    const src=illustrationSrc(actor.actor),cutout=src&&image(src);
    if(cutout&&whiteSourceArt.has(actor.actor))cutout.dataset.paperWhite="1";
    return cutout||null;
  }
  const paths=new Map();
  function patrolActor(actor,clock,pathKey=actor,lag=0){
    if(!paths.has(pathKey)){
      const {ids,speed,pause}=patrols[pathKey];
      const stops=ids.map(id=>DasK.stations.find(s=>s.id===id)).filter(Boolean);
      let finish=0;
      const legs=[];
      const leg=(start,end,duration,moving,heading)=>{
        finish+=duration;
        legs.push({start,end,duration,finish,moving,heading});
      };
      for(let i=1;i<stops.length;i++){
        let at=stops[i-1],heading=0;
        const route=DasK.route(at,stops[i]);
        if(!route.length){legs.length=0;break;}
        for(const next of route){
          const duration=DasK.distance(at,next)*DasK.metresPerUnit/speed;
          if(duration>1){
            heading=Math.atan2(at.x-next.x,next.z-at.z);
            leg(at,next,duration,true,heading);
          }
          at=next;
        }
        if(pause>0)leg(at,at,pause,false,heading);
      }
      paths.set(pathKey,{legs,finish});
    }
    const {legs,finish}=paths.get(pathKey);
    if(!legs.length)return null;
    const time=((Math.max(0,Number(clock)||0)+patrols[pathKey].phase-lag)%finish+finish)%finish;
    const {start,end,duration,finish:edge,moving,heading}=legs.find(l=>time<l.finish)??legs[0];
    const t=(time-edge+duration)/duration;
    const role=pathKey===cartelKey?"Cartel de Cards":actor==="sandro"?"Sandro S.I.R.":actor==="cat"?"Cat · Catering":(sprache==="en"?(moving?"Denny · Photographer":"Denny · Taking a photo"):(moving?"Denny · Fotograf":"Denny · Fotografiert"));
    // Denny drückt bei jedem Halt kurz nach dem Anhalten ab: Blitz mit Abklingen.
    const waited=moving?0:time-(edge-duration);
    const flash=actor==="danny"&&!moving?Math.max(0,1-Math.abs(waited-750)/260):0;
    return {actor,name:role,x:start.x+(end.x-start.x)*t,z:start.z+(end.z-start.z)*t,heading,moving,flash};
  }
  function groupedDealerActors(group){
    const {stand,figures}=group,spot=DasK.dealerSpots[stand];
    if(!spot||ZusammenProbe.standOnline(stand))return [];
    return figures.flatMap(({actor,name,offset})=>{
      const x=spot.x+Math.cos(spot.heading)*offset,z=spot.z+Math.sin(spot.heading)*offset;
      if(!DasK.dealerNavigation.canStand(x,z))return [];
      return [{actor,name,x,z,heading:spot.heading,stand,offline:true,legetrick:true}];
    });
  }
  function confirmedGroups(){
    if(!dasKShow)return [];
    const groups=dealerGroups.filter(g=>g.match.test(stations.find(s=>s.stand.number===g.stand)?.stand.name??""));
    // PokéPrime nur bei eindeutig bestätigter Plan- oder Shopbezeichnung hinzufügen.
    const prime=/^Pok[eé]r?[\s-]*Prime(?:[\s-]*TCG)?$/i;
    const matches=stations.filter(({stand})=>[stand.name,stand.shop?.name].some(name=>prime.test(name??"")));
    if(matches.length===1&&!groups.some(g=>g.stand===matches[0].stand.number))groups.push({
      stand:matches[0].stand.number,figures:[{actor:"mark",name:"Mark · PokéPrime",offset:.33}],
    });
    return groups;
  }
  let challenge=[]; const challengeByStand=new Map();
  function buildChallenge(){
    challenge=confirmedGroups().map(group=>({
      ...group,
      station:stations.find(s=>s.stand.number===group.stand),
      portraits:group.figures.map(f=>({name:f.name,src:illustrationSrc(f.actor)})),
    })).sort((a,b)=>label(a.stand)-label(b.stand));
    for(const entry of challenge)challengeByStand.set(entry.stand,entry);
  }
  function actors(clock=0){
    // Nur eigens eingepflegte Legetrick-Figuren als Standfiguren. Echte Online-Spieler bleiben separat.
    const dealers=[];
    // Links neben dem Laufweg, beim Wegpunkt „Eingang & Ticket-Scan“. Kein echter Ticket-Scan.
    if(dasKShow)dealers.push(
      {actor:"micha",x:.53,z:16.55,heading:Math.PI,name:sprache==="en"?"Micha · Ticket check":"Micha · Ticketkontrolle"},
      {actor:"patrick",x:1.97,z:16.55,heading:Math.PI,name:sprache==="en"?"Patrick · Ticket check":"Patrick · Ticketkontrolle"},
      {actor:"julian",x:2.10,z:15.2,heading:Math.PI,name:sprache==="en"?"Julian · Box office":"Julian · Tageskasse"},
    );
    if(dasKShow){
      for(const actor of ["cat","danny","sandro"]){
        const person=patrolActor(actor,clock);
        if(person)dealers.push(person);
      }
      const blue=patrolActor(cartelKey,clock),red=patrolActor("cartel-red",clock,cartelKey,cartelGapMs);
      if(blue&&red)dealers.push(blue,red);
      for(const group of challenge)dealers.push(...groupedDealerActors(group));
    }
    return dealers;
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

        const shop = entry.shop;
        stand.shop = shop && typeof shop.nickname === "string" && shop.nickname
          ? { nickname: shop.nickname, name: typeof shop.name === "string" ? shop.name : null, angebote: Number.isInteger(shop.angebote) && shop.angebote > 0 ? shop.angebote : 0 } : null;
        station.name = "Stand " + label(stand.number) + " · " + stand.name;
        station.mapLabel = station.name;
      }
      buildChallenge();
      version++;
    } catch { /* Ohne Verbindung zur App bleiben die Stände neutral. */ }
  }
  const ready=load();
  return { stations, label, marker, tables, text, shopLink, pictures, actors, illustration, ready,
    challenge:()=>challenge, challengeStand:nr=>challengeByStand.get(nr), version:()=>version };
})();
