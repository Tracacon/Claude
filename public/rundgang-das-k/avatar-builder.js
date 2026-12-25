/* Local-only character builder. Its output is normalized by TourAvatar on the
 * client and room server; it neither reads photos nor makes network requests. */
globalThis.TourBuilder=(()=>{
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
  const groups=[
    {label:"Kopf",icon:"★",fields:[["style","Frisur"],["hair","Haarfarbe",true],["hat","Kopfbedeckung"],["hatColor","Hutfarbe",true]]},
    {label:"Körper",icon:"↕",fields:[["skin","Hautfarbe",true],["height","Körpergröße"]]},
    {label:"Outfit",icon:"◆",fields:[["top","Kleidungsstück"],["shirt","Oberteil",true],["pattern","Muster"],["pants","Hose"],["pantsColor","Hosenfarbe",true],["shoes","Schuhe"],["shoesColor","Schuhfarbe",true]]},
    {label:"Extras",icon:"✦",fields:[["accessory","Accessoire"],["glasses","Brille"]]},
  ];
  const looks=[
    {label:"Kartenheld",icon:"⚡",value:{shirt:"blau",top:"umhang",pattern:"blitz",pants:"shorts",pantsColor:"nacht",shoes:"stiefel",shoesColor:"rot",hat:"cap",hatColor:"rot",accessory:"schal"}},
    {label:"Hasi",icon:"🐰",value:{hat:"hasenohren",hatColor:"rosa",hair:"blond",style:"lang",shirt:"violett",top:"hoodie",pattern:"herz",pants:"latzhose",pantsColor:"rosa",shoes:"hausschuhe",shoesColor:"rosa",height:"klein"}},
    {label:"Party",icon:"🎉",value:{hat:"zylinder",hatColor:"gruen",hair:"rosa",style:"iro",shirt:"orange",pattern:"punkte",pants:"shorts",pantsColor:"blau",shoes:"clown",shoesColor:"rot",accessory:"clownsnase"}},
  ];
  const label=v=>names[v]??v;
  const make=(tag,cls)=>{const el=document.createElement(tag);if(cls)el.className=cls;return el;};
  function button(text,icon,action,cls){
    const el=make("button",cls);el.type="button";
    if(icon){const span=make("span","builder-icon");span.textContent=icon;span.setAttribute("aria-hidden","true");el.append(span);}
    el.append(document.createTextNode(text));el.onclick=action;return el;
  }
  function mount(root,{getDraft,onChange}){
    const nav=make("div","builder-tabs"),panels=make("div","builder-panels");
    nav.setAttribute("aria-label","Figuren-Bausteine");
    const fields={},tabButtons=[],sections=[];
    const pick=(field,value)=>onChange({...getDraft(),[field]:value,...(field==="style"&&value==="kappe"?{hat:"cap"}:{})});
    const sync=()=>{
      const a=TourAvatar.normalize(getDraft());
      for(const [field,control] of Object.entries(fields)){
        if(field==="glasses")control.input.checked=a.glasses;
        else{
          control.input.value=a[field];
          if(control.swatch)control.swatch.style.setProperty("--swatch",swatches[a[field]]??swatches[a.shirt]??"#333");
        }
      }
    };
    function choose(group){
      sections.forEach((section,i)=>section.hidden=i!==group);
      tabButtons.forEach((tab,i)=>tab.setAttribute("aria-pressed",String(i===group)));
    }
    groups.forEach(({label:group,icon,fields:list},index)=>{
      const section=make("section","builder-group");
      section.setAttribute("aria-label",group);
      const tab=button(group,icon,()=>choose(index),"builder-tab");
      tabButtons.push(tab);sections.push(section);nav.append(tab);panels.append(section);
      for(const [field,title,isColor] of list){
        const row=make(field==="glasses"?"label":"div","builder-field");
        if(field==="glasses"){
          const input=make("input");input.type="checkbox";input.onchange=()=>pick(field,input.checked);
          row.append(document.createTextNode(title),input);fields[field]={input};section.append(row);continue;
        }
        const titleLabel=make("label");titleLabel.htmlFor="builder-"+field;titleLabel.textContent=title;row.append(titleLabel);
        const controls=make("div","builder-stepper");
        const input=make("select");input.id="builder-"+field;
        const values=TourAvatar.options[field];
        for(const value of values){const option=make("option");option.value=value;option.textContent=label(value);input.append(option);}
        const turn=dir=>{
          const current=TourAvatar.normalize(getDraft())[field];
          pick(field,values[(values.indexOf(current)+dir+values.length)%values.length]);
        };
        const before=button("‹",null,()=>turn(-1),"builder-prev");
        before.setAttribute("aria-label",title+" zurück");
        const after=button("›",null,()=>turn(1),"builder-next");
        after.setAttribute("aria-label",title+" weiter");
        input.onchange=()=>pick(field,input.value);
        let swatch;
        if(isColor){swatch=make("span","builder-swatch");swatch.setAttribute("aria-hidden","true");controls.append(swatch);}
        controls.append(before,input,after);row.append(controls);section.append(row);
        fields[field]={input,swatch};
      }
    });
    const quick=make("div","builder-quick");
    const quickTitle=make("p");quickTitle.textContent="Lust auf etwas Verrücktes?";
    const presets=make("div","builder-looks");
    for(const look of looks)presets.append(button(look.label,look.icon,()=>onChange({...TourAvatar.fallback,...look.value}),"builder-look"));
    const actions=make("div","builder-actions");
    const random=button("Überrasch mich","🎲",()=>{
      const next={};
      for(const [key,values] of Object.entries(TourAvatar.options))next[key]=values[Math.floor(Math.random()*values.length)];
      next.glasses=Math.random()<.45;onChange(next);
    },"builder-random");
    const reset=button("Zurücksetzen","↺",()=>onChange(TourAvatar.fallback),"builder-reset");
    actions.append(random,reset);quick.append(quickTitle,presets,actions);
    root.replaceChildren(quick,nav,panels);
    choose(0);sync();
    return {sync,open:()=>choose(0)};
  }
  return {mount};
})();
