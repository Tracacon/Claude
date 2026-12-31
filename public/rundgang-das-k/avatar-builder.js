/* Figurenstudio: Reiter mit Bildkacheln und Farbpunkten. Die Auswahl wird von TourAvatar
 * auf Gerät und Raumserver geprüft; hier werden keine Fotos gelesen und keine Anfragen gestellt. */
globalThis.TourBuilder=(()=>{
  const en=new URLSearchParams(globalThis.location?.search??"").get("sprache")==="en";
  const say=(de,english)=>en?english:de;
  const names={
    violett:"Lila",tuerkis:"Türkis",koralle:"Koralle",gelb:"Gelb",nacht:"Nachtblau",weiss:"Weiß",rosa:"Pink",gruen:"Grün",blau:"Blau",rot:"Rot",orange:"Orange",
    braun:"Braun",schwarz:"Schwarz",blond:"Blond",grau:"Grau",sand:"Sand",hell:"Hell",warm:"Warm",tief:"Dunkel",
    kurz:"Kurz",lang:"Lang",lockig:"Locken",kahl:"Glatze",iro:"Irokese",kappe:"Kurz mit Cap",ohne:"Ohne",cap:"Cap",beanie:"Beanie",zylinder:"Zylinder",
    krone:"Krone",hasenohren:"Hasenohren",zauberhut:"Zauberhut",horn:"Einhorn",klein:"Klein",normal:"Mittel",gross:"Groß",
    jacke:"Jacke",shirt:"T-Shirt",hoodie:"Hoodie",umhang:"Superheld",uni:"Einfarbig",streifen:"Streifen",punkte:"Punkte",stern:"Stern",herz:"Herz",blitz:"Blitz",
    hose:"Lange Hose",shorts:"Shorts",latzhose:"Latzhose",cargo:"Cargohose",sneaker:"Sneaker",stiefel:"Stiefel",clown:"Clownschuhe",hausschuhe:"Hasenpantoffeln",
    fliege:"Fliege",schal:"Schal",schnurrbart:"Schnurrbart",clownsnase:"Clownsnase",fluegel:"Flügel",rucksack:"Rucksack",
    passend:"Wie Oberteil",aubergine:"Aubergine",dunkel:"Dunkel",
  };
  const swatches={
    violett:"#8a58d0",tuerkis:"#369b94",koralle:"#e27665",gelb:"#d9a83b",nacht:"#343848",weiss:"#ede8dd",rosa:"#ef86ba",gruen:"#6fa449",blau:"#5c96d9",rot:"#d64c53",orange:"#e78c42",
    braun:"#43302e",schwarz:"#25222d",blond:"#bf8e46",grau:"#8b8796",sand:"#e3a978",hell:"#f2c5a6",warm:"#b87555",tief:"#774936",
    aubergine:"#51405f",dunkel:"#322638",
  };
  // Haarfarben heißen teils wie Kleiderfarben, sind aber eigene Töne.
  const hairSwatches={rot:"#a24238",rosa:"#e97cad",blau:"#527ec4",gruen:"#639947"};
  // tile: Bildkacheln [Feld, Name, Ausschnitt, Drehung, Überschreibung]; dots: Farbpunkte [Feld, Name, sichtbar?]
  const groups=[
    {id:"look",label:say("Look","Look"),icon:"M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2zM19 16v4M17 18h4"},
    {id:"koerper",label:say("Körper","Body"),icon:"M12 8a2.7 2.7 0 1 0 0-5.4A2.7 2.7 0 0 0 12 8zM7 11h10M12 9v6M12 15l-3 6M12 15l3 6",rows:[
      {dots:["skin","Hautfarbe"]},{tile:["height","Körpergröße","ganz",0]}]},
    {id:"haare",label:say("Haare","Hair"),icon:"M6 21v-9a6 6 0 0 1 12 0v9M6 12c4 0 7-1.5 8-4 1 2.4 2.2 3.6 4 4M9.5 15.5v.01M14.5 15.5v.01",rows:[
      {tile:["style","Frisur","kopf",0,{hat:"ohne"}]},{dots:["hair","Haarfarbe",a=>a.style!=="kahl"]}]},
    {id:"hut",label:say("Hut","Hat"),icon:"M4 16a8 8 0 0 1 14-5.3V16M4 16h17M4 16v2h9M11 8V6.5",rows:[
      {tile:["hat","Kopfbedeckung","kopf",0]},{dots:["hatColor","Hutfarbe",a=>a.hat!=="ohne"]}]},
    {id:"oberteil",label:say("Oberteil","Top"),icon:"M8.5 4L3 7.5 5 12l2.5-1V20h9v-9l2.5 1 2-4.5L15.5 4a3.5 3.5 0 0 1-7 0z",rows:[
      {tile:["top","Kleidungsstück","rumpf",0]},{dots:["shirt","Oberteil"]},{tile:["pattern","Muster","rumpf",0]}]},
    {id:"hose",label:say("Hose","Trousers"),icon:"M7 3h10l1.5 18h-5L12 10l-1.5 11h-5zM7 6.5h10",rows:[
      {tile:["pants","Hose","beine",0]},{dots:["pantsColor","Hosenfarbe"]}]},
    {id:"schuhe",label:say("Schuhe","Shoes"),icon:"M3 8v9h18v-2c0-2-2-3-5-3.5L11 7 9 9c-2 1-4 .6-6-1zM3 14h18",rows:[
      {tile:["shoes","Schuhe","fuss",.35]},{dots:["shoesColor","Schuhfarbe"]}]},
    {id:"extras",label:say("Extras","Extras"),icon:"M7 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM17 16a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM10.5 12a1.7 1.7 0 0 1 3 0",rows:[
      {tile:["accessory","Accessoire","oben",0]},{toggle:["glasses","Brille","oben",0]}]},
  ];
  const looks=[
    {label:"Standard",value:{}},
    {label:"Kartenheld",value:{shirt:"blau",top:"umhang",pattern:"blitz",pants:"shorts",pantsColor:"nacht",shoes:"stiefel",shoesColor:"rot",hat:"cap",hatColor:"rot",accessory:"schal"}},
    {label:"Hasi",value:{hat:"hasenohren",hatColor:"rosa",hair:"blond",style:"lang",shirt:"violett",top:"hoodie",pattern:"herz",pants:"latzhose",pantsColor:"rosa",shoes:"hausschuhe",shoesColor:"rosa",height:"klein"}},
    {label:"Party",value:{hat:"zylinder",hatColor:"gruen",hair:"rosa",style:"iro",shirt:"orange",pattern:"punkte",pants:"shorts",pantsColor:"blau",shoes:"clown",shoesColor:"rot",accessory:"clownsnase"}},
    {label:"Magier",value:{hat:"zauberhut",hatColor:"nacht",hair:"grau",style:"lang",shirt:"nacht",top:"umhang",pattern:"stern",pants:"hose",pantsColor:"violett",shoes:"stiefel",accessory:"schnurrbart"}},
    {label:"Royal",value:{hat:"krone",hatColor:"gelb",hair:"braun",style:"lockig",shirt:"rot",top:"jacke",pattern:"uni",pants:"hose",pantsColor:"weiss",shoes:"stiefel",accessory:"fliege"}},
    {label:"Einhorn",value:{hat:"horn",hatColor:"weiss",hair:"rosa",style:"lang",shirt:"tuerkis",top:"hoodie",pattern:"stern",pants:"cargo",pantsColor:"weiss",shoes:"sneaker",shoesColor:"rosa",accessory:"fluegel"}},
    {label:"Sammler",value:{hat:"beanie",hatColor:"gelb",hair:"schwarz",style:"kurz",shirt:"tuerkis",top:"hoodie",pattern:"streifen",pants:"cargo",pantsColor:"nacht",shoes:"sneaker",shoesColor:"weiss",accessory:"rucksack"}},
  ];
  const label=v=>names[v]??v;
  const make=(tag,cls)=>{const el=document.createElement(tag);if(cls)el.className=cls;return el;};
  function icon(path){
    const ns="http://www.w3.org/2000/svg", svg=document.createElementNS(ns,"svg"), line=document.createElementNS(ns,"path");
    svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");line.setAttribute("d",path);svg.append(line);return svg;
  }
  function choice(cls,text,action){
    const el=make("button",cls);el.type="button";el.setAttribute("aria-label",text);el.title=text;el.onclick=action;return el;
  }
  function picture(tile){
    const canvas=make("canvas");canvas.width=canvas.height=144;canvas.setAttribute("aria-hidden","true");tile.append(canvas);return canvas;
  }
  /** photo: fertiges Element für den Foto-Bereich, das der Aufrufer selbst füllt. */
  function mount(root,{getDraft,onChange,photo}){
    const nav=make("div","builder-tabs"),panels=make("div","builder-panels"),pill=make("span","builder-pill");
    nav.setAttribute("aria-label",say("Figur gestalten","Design your figure"));pill.setAttribute("aria-hidden","true");nav.append(pill);
    const sections=new Map(),tabs=new Map(),painters=new Map();
    let open="look";
    const draft=()=>TourAvatar.normalize(getDraft());
    const pick=(field,value)=>onChange({...getDraft(),[field]:value,...(field==="style"&&value==="kappe"?{hat:"cap"}:{})});
    // Nur der offene Bereich wird gezeichnet, damit auch schwächere Handys flüssig bleiben.
    const sync=()=>{const a=draft();for(const paint of painters.get(open)??[])paint(a);};
    function movePill(){
      const tab=tabs.get(open);
      pill.hidden=!tab;
      if(!tab||!nav.clientWidth)return;
      const left=tab.offsetLeft, right=nav.clientWidth-left-tab.offsetWidth;
      pill.dataset.dir=left>=parseFloat(pill.style.left||0)?"right":"left";
      pill.style.left=left+"px";pill.style.right=right+"px";
      tab.scrollIntoView?.({block:"nearest",inline:"nearest"});
    }
    function show(id){
      open=id;
      for(const [key,section] of sections)section.hidden=key!==id;
      for(const [key,tab] of tabs)tab.setAttribute("aria-pressed",String(key===id));
      panels.scrollTop=0;movePill();sync();
    }
    function tiles(field,name,part,angle,extra={}){
      const row=make("div","builder-tiles"),paints=[];row.setAttribute("role","group");row.setAttribute("aria-label",name);
      for(const value of TourAvatar.options[field]){
        const tile=choice("builder-tile",name+": "+label(value),()=>pick(field,value)), canvas=picture(tile);
        row.append(tile);
        paints.push(a=>{
          tile.setAttribute("aria-pressed",String(a[field]===value));
          TourAvatar.thumb(canvas,{...a,...extra,...(field==="style"&&value==="kappe"?{hat:"cap"}:{}),[field]:value},part,value==="rucksack"||value==="fluegel"?2.6:angle);
        });
      }
      return {row,paint:a=>paints.forEach(paint=>paint(a))};
    }
    function dots(field,name,visible){
      const row=make("div","builder-dots"),paints=[];row.setAttribute("role","group");row.setAttribute("aria-label",name);
      for(const value of TourAvatar.options[field]){
        const dot=choice("builder-dot",name+": "+label(value),()=>pick(field,value));
        row.append(dot);
        paints.push(a=>{
          dot.setAttribute("aria-pressed",String(a[field]===value));
          dot.style.setProperty("--swatch",value==="passend"?swatches[a.shirt]:(field==="hair"?hairSwatches[value]:null)??swatches[value]);
          if(value==="passend")dot.dataset.same="";
        });
      }
      return {row,paint:a=>{row.hidden=visible?!visible(a):false;paints.forEach(paint=>paint(a));}};
    }
    for(const group of groups){
      const section=make("section","builder-group"),paints=[];
      section.setAttribute("aria-label",group.label);section.hidden=true;section.dataset.reihen=group.rows?.length??1;
      const tab=choice("builder-tab",group.label,()=>show(group.id)),text=make("span");
      text.textContent=group.label;tab.append(icon(group.icon),text);
      nav.append(tab);tabs.set(group.id,tab);sections.set(group.id,section);painters.set(group.id,paints);panels.append(section);
      if(group.id==="look"){
        const row=make("div","builder-tiles builder-looks");
        for(const look of looks){
          const value=a=>({...TourAvatar.fallback,...look.value,...(look.label==="Standard"?{}:{skin:a.skin,glasses:a.glasses})});
          const tile=choice("builder-tile","Look: "+look.label,()=>onChange(value(draft()))),canvas=picture(tile);
          row.append(tile);
          paints.push(a=>{
            const wanted=TourAvatar.normalize(value(a));
            tile.setAttribute("aria-pressed",String(Object.keys(wanted).every(key=>wanted[key]===a[key])));
            TourAvatar.thumb(canvas,wanted,"ganz",0);
          });
        }
        section.append(row);
        continue;
      }
      for(const part of group.rows){
        if(part.toggle){
          const [field,name,cut,angle]=part.toggle,row=section.lastElementChild;
          const tile=choice("builder-tile",name,()=>pick(field,!draft()[field])),canvas=picture(tile);
          row.prepend(tile);
          paints.push(a=>{tile.setAttribute("aria-pressed",String(a[field]));TourAvatar.thumb(canvas,{...a,[field]:true},cut,angle);});
          continue;
        }
        const {row,paint}=part.tile?tiles(...part.tile):dots(...part.dots);
        section.append(row);paints.push(paint);
      }
    }
    if(photo){const section=make("section","builder-group");section.setAttribute("aria-label","Foto");section.hidden=true;section.append(photo);sections.set("foto",section);panels.append(section);}
    root.replaceChildren(nav,panels);
    globalThis.addEventListener?.("resize",movePill);
    show("look");
    return {sync,show,current:()=>open,random(){
      const next={};
      for(const [key,values] of Object.entries(TourAvatar.options))next[key]=values[Math.floor(Math.random()*values.length)];
      next.glasses=Math.random()<.45;onChange(next);
    }};
  }
  return {mount,icon};
})();
