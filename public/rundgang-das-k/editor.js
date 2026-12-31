/* Browser-local layout drafts for the DAS K floor plan. */
window.DasKEditor=(()=>{
  const {
    makeLayout, objectPoint, objectOutline, partitionPoint, surfaces, spawn, bounds,
    distance, tones, metresPerUnit:scale,
  }=DasK;
  const byId=id=>document.getElementById("editor-"+id);
  const screen=byId("screen"),plan=byId("plan"),look=byId("look");
  const ctx=plan.getContext("2d"), form=byId("properties"), choices=byId("selection");
  const storageKey="tracacon-das-k-entwurf-v1";
  const format="tracacon-das-k-grundriss";
  const minArea=.16;
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  const angle=value=>((value%360)+360)%360;
  const numeric=(element)=>Number(element.value);
  const metresLabel=new Intl.NumberFormat("de-DE",{maximumFractionDigits:1});
  const objectNames={
    booth:"Händlertisch", ticket:"Tageskasse", stairs:"Wendeltreppe", glass:"Glaswand",
    column:"Säule", sculpture:"K-Skulptur", plant:"Pflanze", trade:"Tauschtisch",
    counter:"Gastrotheke", seat:"Sitzbank", beanbag:"Sitzsack", stage:"Bühne",
    "trade-chair":"Tauschstuhl", "cafe-chair":"Restaurantstuhl", "cafe-table":"Restauranttisch", "cafe-bench":"Restaurantbank", "cafe-counter-return":"Thekenseite",
    "coat-counter":"Garderobentresen",
  };
  const fills={rose:"#bc817e",violet:"#9788ab",mint:"#90bfb1",glass:"#92bec8",stage:"#cfad79"};
  const highlight="#9af4df";
  const pieces=space=>[...space.props,space.stage,space.cloakroom.counter];
  const baseObjects=new Map(pieces(DasK).map(item=>[item.id,item]));
  const baseAreas=new Map(DasK.regions.map(item=>[item.id,item]));
  const baseDoors=new Map(DasK.partitions.map(item=>[item.id,item]));
  const validWalls=new Set([
    "entry-curve",...baseDoors.keys(),
    ...DasK.regions.flatMap(room=>["left","right","top","bottom"].map(side=>room.id+":"+side)),
  ]);
  const blank=()=>({format,version:1,objects:{},walls:{},doors:{},areas:{}});
  let draft=blank(), space=DasK, undo=[], redo=[];
  let category="objects", selection="", panning=false, drag=null, closeEditor=null, importRequest=0;
  let viewport={zoom:1,x:DasK.extent.x/2,z:DasK.extent.z/2}, mapTransform;
  let preview=null, previewSpace=null, camera=null, view3D=false, frameId=0, lastFrame=0;
  let lookDrag=null, course=[];
  const held=new Set(), touchKeys=new Map();

  function element(tag,text,style){
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    if(style)node.className=style;
    return node;
  }
  function button(text,action,style="tool-button"){
    const node=element("button",text,style);
    node.type="button";
    node.addEventListener("click",action);
    return node;
  }
  function message(text,warning=false){
    const status=byId("status");
    status.textContent=text;
    status.toggleAttribute("data-warning",warning);
  }
  function objectLabel(item){
    const room=space.regionAt(item.x,item.z)?.name;
    const label=objectNames[item.kind];
    return (item.number?label+" "+item.number:label)+(room?" · "+room:"");
  }
  function choicesFor(type){
    if(type==="objects"){
      const objects=pieces(space).map(item=>({...item,label:objectLabel(item)}));
      const totals=new Map();
      for(const item of objects)totals.set(item.label,(totals.get(item.label)??0)+1);
      for(const item of objects){
        if(totals.get(item.label)>1)item.label+=" · "+metresLabel.format(item.x*scale)+" / "+metresLabel.format(item.z*scale)+" m";
      }
      return objects.sort((a,b)=>a.label.localeCompare(b.label,"de",{numeric:true}));
    }
    if(type==="areas")return space.regions.map(item=>({...item,label:item.label??item.name}));
    const curve={...space.entryCurve,id:"entry-curve",label:"Betonrundung am Eingang"};
    const items=new Map();
    for(const wall of [...space.partitions,curve,...space.walls]){
      if(!items.has(wall.id))items.set(wall.id,wall);
    }
    return [...items.values()];
  }
  const current=()=>choicesFor(category).find(item=>item.id===selection);
  const door=(id)=>space.partitions.find(item=>item.id===id);
  const count=()=>Object.keys(draft.objects).length+Object.keys(draft.areas).length
    +new Set([...Object.keys(draft.walls),...Object.keys(draft.doors)]).size;
  const savedLabel=total=>total===1?"1 bearbeitetes Element · Im Browser gespeichert":
    total+" bearbeitete Elemente · Im Browser gespeichert";

  function parseDraft(raw){
    const source=JSON.parse(raw);
    if(source?.format!==format||source.version!==1)throw new Error("Die Datei gehört nicht zu diesem Grundriss-Editor.");
    const normalized=blank();
    const rules={
      objects:[baseObjects,{x:[0,bounds.x],z:[0,bounds.z],angle:[0,360]}],
      areas:[baseAreas,{x:[0,bounds.x-minArea],z:[0,bounds.z-minArea],w:[minArea,bounds.x],d:[minArea,bounds.z]}],
      doors:[baseDoors,{offset:[0,Math.max(bounds.x,bounds.z)*scale],width:[.70,Math.max(bounds.x,bounds.z)*scale]}],
    };
    for(const [section,[known,fields]] of Object.entries(rules)){
      if(!source[section]||typeof source[section]!=="object"||Array.isArray(source[section]))throw new Error("Die Datei ist unvollständig.");
      for(const [id,item] of Object.entries(source[section])){
        if(!known.has(id)||!item||typeof item!=="object"||Array.isArray(item))throw new Error("Unbekanntes Element im Grundriss.");
        const output={};
        for(const [field,value] of Object.entries(item)){
          if(!Object.hasOwn(fields,field))throw new Error("Unbekannte Eigenschaft im Grundriss.");
          const [min,max]=fields[field];
          if(!Number.isFinite(value)||value<min||value>max)throw new Error("Eine Position oder ein Maß liegt außerhalb des Plans.");
          output[field]=field==="angle"?angle(value):value;
        }
        if(section==="areas"){
          const {x,z,w,d}={...known.get(id),...output};
          if(x+w>bounds.x+.00001||z+d>bounds.z+.00001)throw new Error("Eine Fläche ragt über die bearbeitbare Karte hinaus.");
        }
        if(Object.keys(output).length)normalized[section][id]=output;
      }
    }
    if(!source.walls||typeof source.walls!=="object"||Array.isArray(source.walls))throw new Error("Die Wandoberflächen fehlen.");
    for(const [id,wall] of Object.entries(source.walls)){
      if(!validWalls.has(id)||!wall||typeof wall!=="object"||Array.isArray(wall))throw new Error("Unbekannte Wand im Grundriss.");
      const {material,color}=wall;
      if(material!==undefined&&!Object.hasOwn(surfaces,material))throw new Error("Unbekanntes Wandmaterial.");
      if(color!==undefined&&(typeof color!=="string"||!/^#[0-9a-f]{6}$/i.test(color)))throw new Error("Ungültige Wandfarbe.");
      if(material||color)normalized.walls[id]={...(material&&{material}),...(color&&{color})};
    }
    return normalized;
  }

  function storeDraft(note){
    const changed=count();
    try{
      localStorage.setItem(storageKey,JSON.stringify(draft));
      message(note??(changed?savedLabel(changed):"Standardgrundriss · Lokaler Entwurf"));
    }catch{
      message("Der Browser konnte den Entwurf nicht speichern. Sichere ihn über „Exportieren“.",true);
    }
  }
  function patch(data,part,id,values){
    const edits={...data[part]};
    if(values===null)delete edits[id];
    else{
      const baseline=part==="objects"?baseObjects.get(id):part==="areas"?baseAreas.get(id):
        part==="doors"?{width:baseDoors.get(id).width,offset:(baseDoors.get(id).center-baseDoors.get(id).from)*scale}:{};
      const next={...edits[id],...values};
      for(const key of Object.keys(next)){
        const original=baseline[key]??(key==="angle"?0:undefined);
        if(next[key]===undefined||next[key]===original||typeof original==="number"&&Math.abs(next[key]-original)<.00001)delete next[key];
      }
      if(Object.keys(next).length)edits[id]=next;
      else delete edits[id];
    }
    return {...data,[part]:edits};
  }
  function refreshLayout(){
    space=makeLayout(draft);
    course=[];
    if(view3D)updatePreview();
    byId("check-result").hidden=true;
    refreshInspector();
    drawPlan();
  }
  function commit(next,note){
    if(JSON.stringify(next)===JSON.stringify(draft)){refreshLayout();return;}
    undo.push(draft);
    if(undo.length>48)undo.shift();
    redo=[];
    draft=next;
    refreshLayout();
    storeDraft(note);
  }
  function stepHistory(back){
    const from=back?undo:redo,to=back?redo:undo;
    if(!from.length)return;
    to.push(draft);
    draft=from.pop();
    refreshLayout();
    storeDraft();
  }

  function field(text,name,value,{type="number",min,max,step=.01}={}){
    const label=element("label",text,"editor-field");
    const input=element("input");
    input.type=type;
    input.name=name;
    input.value=type==="number"?Number(value.toFixed(3)):value;
    if(type==="number"){
      input.min=min??0;
      if(max!==undefined)input.max=max;
      input.step="any";
      input.inputMode=step===1?"numeric":"decimal";
      input.required=true;
    }
    input.dataset.initial=input.value;
    label.append(input);
    return label;
  }
  function changedValues(){
    const updated={};
    for(const input of form.elements){
      if(input.name&&input.value!==input.dataset.initial){
        updated[input.name]=input.type==="number"?numeric(input):input.value;
      }
    }
    return updated;
  }
  function resetSelected(item){
    let next=patch(draft,category,item.id,null);
    if(category==="walls"&&door(item.id))next=patch(next,"doors",item.id,null);
    commit(next);
  }
  function refreshInspector(){
    byId("undo").disabled=!undo.length;
    byId("redo").disabled=!redo.length;
    const options=choicesFor(category);
    if(!options.some(item=>item.id===selection))selection="";
    choices.replaceChildren(new Option("Im Plan auswählen …",""),...options.map(item=>new Option(item.label,item.id)));
    choices.value=selection;
    form.replaceChildren();
    const item=current();
    if(!item)return;
    const heading=element("div",null,"editor-properties-head");
    const sectionTitle=category==="objects"?"Position und Ausrichtung":category==="areas"?"Position und Maße":
      door(item.id)?"Oberfläche und Durchgang":"Oberfläche";
    heading.append(element("h2",sectionTitle));
    const grid=element("div",null,"editor-field-grid");
    const actions=element("div",null,"editor-form-actions");
    form.append(heading,grid);
    if(category==="objects"||category==="areas"){
      grid.append(field("X ab linkem Rand (m)","x",item.x*scale,{max:bounds.x*scale}),
        field("Y ab oberem Rand (m)","z",item.z*scale,{max:bounds.z*scale}));
      if(category==="objects"){
        grid.append(field("Drehung (°)","angle",item.angle??0,{max:360,step:1}));
        const rotateActions=element("div",null,"editor-form-actions");
        for(const amount of [-90,90,180]){
          rotateActions.append(button((amount<0?"−90":amount===90?"+90":"180")+"°",()=>rotateSelected(amount)));
        }
        form.append(rotateActions);
      }else{
        grid.append(field("Breite (m)","w",item.w*scale,{min:minArea*scale,max:bounds.x*scale}),
          field("Tiefe (m)","d",item.d*scale,{min:minArea*scale,max:bounds.z*scale}));
      }
    }else{
      const label=element("label","Oberfläche","editor-field");
      const select=element("select");
      select.name="material";
      for(const [id,surface] of Object.entries(surfaces))select.add(new Option(surface.label,id));
      select.value=item.material;
      select.dataset.initial=select.value;
      label.append(select);
      const color=field("Farbe","color",item.color??surfaces[item.material].color,{type:"color"});
      select.addEventListener("change",()=>color.querySelector("input").value=surfaces[select.value].color);
      grid.append(label,color);
      const divider=door(item.id);
      if(divider){
        const span=(divider.to-divider.from)*scale;
        grid.append(field("Türmitte ab Wandanfang (m)","offset",(divider.center-divider.from)*scale,{max:span}),
          field("Lichte Breite (m)","width",divider.width,{min:.7,max:Math.max(.7,span)}));
      }
    }
    const apply=element("button","Übernehmen","button primary");
    apply.type="submit";
    actions.append(apply,button("In 3D ansehen",()=>{
      if(!form.reportValidity())return;
      applyProperties();
      showPreview(current());
    }),button("Zurücksetzen",()=>resetSelected(item)));
    actions.lastChild.disabled=!draft[category][item.id]&&!draft.doors[item.id];
    form.append(actions);
  }

  function objectEdit(item,values){
    const updates={};
    for(const axis of ["x","z"]){
      if(axis in values)updates[axis]=clamp(values[axis],0,bounds[axis]);
    }
    if("angle" in values)updates.angle=angle(values.angle);
    return patch(draft,"objects",item.id,updates);
  }
  function areaEdit(item,values){
    const updates={};
    for(const [axis,size] of [["x","w"],["z","d"]]){
      const dimension=clamp(values[size]??item[size],minArea,bounds[axis]);
      const origin=clamp(values[axis]??item[axis],0,bounds[axis]-dimension);
      if(axis in values||origin!==item[axis])updates[axis]=origin;
      if(size in values)updates[size]=dimension;
    }
    return patch(draft,"areas",item.id,updates);
  }
  function applyProperties(){
    const item=current();
    if(!item)return;
    const values=changedValues();
    if(!Object.keys(values).length)return;
    if(category==="objects"||category==="areas"){
      for(const key of ["x","z","w","d"])if(key in values)values[key]=values[key]/scale;
      commit(category==="objects"?objectEdit(item,values):areaEdit(item,values));
    }else{
      const {material,color,offset,width}=values;
      const wall={};
      if(material!==undefined)wall.material=material;
      if(color!==undefined)wall.color=color===surfaces[material??item.material].color?undefined:color;
      const opening={};
      if(offset!==undefined)opening.offset=offset;
      if(width!==undefined)opening.width=width;
      let next=patch(draft,"walls",item.id,wall);
      if(door(item.id))next=patch(next,"doors",item.id,opening);
      commit(next);
    }
  }
  form.addEventListener("submit",event=>{
    event.preventDefault();
    applyProperties();
  });

  function select(id){
    selection=id;
    refreshInspector();
    drawPlan();
  }
  function rotateSelected(amount){
    const item=current();
    if(item&&category==="objects")commit(objectEdit(item,{angle:(item.angle??0)+amount}));
  }


  function drawPlan(layout=space){
    if(screen.hidden||view3D||!plan.clientWidth)return;
    const w=plan.clientWidth,h=plan.clientHeight,pixel=Math.min(devicePixelRatio||1,2);
    const canvasWidth=Math.round(w*pixel),canvasHeight=Math.round(h*pixel);
    if(plan.width!==canvasWidth||plan.height!==canvasHeight){plan.width=canvasWidth;plan.height=canvasHeight;}
    const size=viewport.zoom*Math.min((w-32)/layout.extent.x,(h-40)/layout.extent.z);
    const ox=w/2-viewport.x*size,oy=h/2-viewport.z*size;
    const point=(x,z)=>[x*size+ox,z*size+oy];
    mapTransform={size,ox,oy};
    ctx.setTransform(pixel,0,0,pixel,0,0);
    ctx.fillStyle="#13282e";
    ctx.fillRect(0,0,w,h);
    function line(points,color,thickness=1,dash=[]){
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for(const p of points.slice(1))ctx.lineTo(...p);
      ctx.strokeStyle=color;
      ctx.lineWidth=thickness;
      ctx.setLineDash(dash);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    function polygon(points,color,edge){
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for(const p of points.slice(1))ctx.lineTo(...p);
      ctx.closePath();
      ctx.fillStyle=color;
      ctx.fill();
      if(edge){ctx.strokeStyle=edge;ctx.lineWidth=1.5;ctx.stroke();}
    }
    for(const room of layout.regions){
      const [x,y]=point(room.x,room.z);
      ctx.fillStyle=tones[room.tone];
      ctx.globalAlpha=category==="areas"&&room.id===selection?1:.56;
      ctx.fillRect(x,y,room.w*size,room.d*size);
      ctx.globalAlpha=1;
      ctx.strokeStyle="#dae9e92b";
      ctx.lineWidth=1;
      ctx.strokeRect(x,y,room.w*size,room.d*size);
    }
    const arc=layout.entryCurve.arc.map(p=>point(...p));
    polygon([point(layout.entryCurve.x,layout.entryCurve.z),...arc],"#3a4b50");
    const metre=size/scale;
    const step=metre<9?metre*2:metre;
    for(let x=ox%step;x<w;x+=step)line([[x,0],[x,h]],"#d8f6f010");
    for(let y=oy%step;y<h;y+=step)line([[0,y],[w,y]],"#d8f6f010");

    const names=[
      ["entrance","Eingang"],["foyer","Foyer"],["hall","Festsaal"],["trade","Trade Area"],
      ["chill","Chill Area"],["food","Drinks & Food"],["exit","Ausgang"],["plaza","Vorplatz"],
    ];
    function roomLabels(){
      for(const [id,name] of names){
        const room=layout.regions.find(r=>r.id===id);
        if(!room)continue;
        ctx.font="750 12px system-ui";
        ctx.textAlign="center";
        ctx.textBaseline="middle";
        const available=room.w*size, width=ctx.measureText(name).width+14;
        if(available<width-12)continue;
        const [x,y]=point(room.x+room.w/2,room.z+Math.min(room.d/2,17/size));
        ctx.fillStyle="#102027d9";
        ctx.beginPath();
        ctx.roundRect(x-width/2,y-9,width,18,4);
        ctx.fill();
        ctx.fillStyle="#e1eeea";
        ctx.fillText(name,x,y);
      }
    }

    for(const wall of layout.walls){
      if(wall.floor&&!isWallSelection(wall.id))continue;
      const color=wall.color??surfaces[wall.material].color;
      const selected=isWallSelection(wall.id);
      line([point(...partitionPoint(wall,wall.from)),point(...partitionPoint(wall,wall.to))],
        selected?highlight:color,selected?3:1.55,wall.floor?[3,3]:[]);
    }
    line(arc,isWallSelection("entry-curve")?highlight:layout.entryCurve.color??surfaces[layout.entryCurve.material].color,
      isWallSelection("entry-curve")?3:2);
    for(const divider of layout.partitions){
      const {id,from,to,left,right,axis,at,closed,material,color}=divider;
      const selected=isWallSelection(id);
      const outline=selected?highlight:color??surfaces[material].color;
      const locate=value=>point(...partitionPoint(divider,value));
      for(const [start,end] of divider.sides)line([locate(start),locate(end)],outline,selected?4:2.5);
      if(closed)line([locate(left),locate(right)],outline,2,[3,2]);
      else{
        const open=axis==="x"?point(at+right-left,left):point(left,at+right-left);
        line([locate(left),open],selected?highlight:"#eacc93",1.3);
      }
      if(selected){
        line([locate(from),locate(to)],highlight,1,[3,5]);
        const [x,y]=locate(divider.center);
        ctx.fillStyle=highlight;
        ctx.fillRect(x-4,y-4,8,8);
      }
    }

    const coat=layout.cloakroom;
    ctx.fillStyle="#89644dba";
    ctx.fillRect(...point(coat.x,coat.z),coat.w*size,coat.d*size);
    for(const item of pieces(layout)){
      const selected=category==="objects"&&selection===item.id;
      const poly=objectOutline(item).map(p=>point(...p));
      const fill=selected?"#3b776d":fills[item.tint]??fills[item.kind]??"#b9b1a1";
      ctx.globalAlpha=category==="objects"?1:.31;
      polygon(poly,fill,selected?highlight:null);
      ctx.globalAlpha=1;
      if(category==="objects"&&item.number&&Math.max(item.w,item.d)*size>=21){
        ctx.font="760 10px system-ui";
        ctx.textAlign="center";
        ctx.fillStyle=selected?"#eafff8":"#152a2c";
        ctx.fillText(String(item.number),...point(item.x,item.z));
      }
      if(selected){
        const center=point(item.x,item.z),tip=point(...objectPoint(item,0,-item.d/2-12/size));
        const left=point(...objectPoint(item,-4/size,-item.d/2-7/size));
        const right=point(...objectPoint(item,4/size,-item.d/2-7/size));
        line([center,tip],highlight,2);
        polygon([tip,left,right],highlight);
      }
    }
    if(category==="areas"){
      const room=layout.regions.find(area=>area.id===selection);
      if(room){
        const [x,y]=point(room.x,room.z),[right,bottom]=point(room.x+room.w,room.z+room.d);
        line([[x,y],[right,y],[right,bottom],[x,bottom],[x,y]],highlight,2,[6,3]);
        ctx.fillStyle=highlight;
        ctx.fillRect(right-5,bottom-5,10,10);
      }
    }
    for(const station of layout.stations.filter(item=>item.map!==false)){
      const [x,y]=point(station.x,station.z);
      ctx.beginPath();ctx.arc(x,y,2.4,0,2*Math.PI);
      ctx.fillStyle="#223638";ctx.fill();
      ctx.strokeStyle="#d0dfd39c";ctx.stroke();
    }
    if(category!=="objects"||viewport.zoom===1)roomLabels();
    const bar=Math.min(w-32,metre*5);
    const span=bar/metre;
    ctx.fillStyle="#102027ed";
    ctx.fillRect(10,h-33,bar+18,26);
    line([[19,h-13],[19+bar,h-13]],"#dfebdf",1.4);
    ctx.font="690 11px system-ui";
    ctx.fillStyle="#dfebdf";
    ctx.textAlign="left";
    ctx.fillText(metresLabel.format(span)+" m",19,h-24);
  }
  const isWallSelection=id=>category==="walls"&&id===selection;
  function fit(){
    viewport={zoom:1,x:space.extent.x/2,z:space.extent.z/2};
    drawPlan();
  }
  function pointer(event){
    const rect=plan.getBoundingClientRect();
    const {size,ox,oy}=mapTransform;
    return {x:(event.clientX-rect.left-ox)/size,z:(event.clientY-rect.top-oy)/size};
  }
  function zoom(factor,anchor){
    if(view3D||!mapTransform)return;
    const before=viewport.zoom;
    viewport.zoom=clamp(before*factor,1,7);
    if(anchor){
      const ratio=before/viewport.zoom;
      viewport.x=clamp(anchor.x+(viewport.x-anchor.x)*ratio,0,bounds.x);
      viewport.z=clamp(anchor.z+(viewport.z-anchor.z)*ratio,0,bounds.z);
    }
    drawPlan();
  }
  function segmentDistance(point,[ax,az],[bx,bz]){
    const dx=bx-ax,dz=bz-az;
    const progress=clamp(((point.x-ax)*dx+(point.z-az)*dz)/(dx*dx+dz*dz||1),0,1);
    return Math.hypot(point.x-ax-dx*progress,point.z-az-dz*progress);
  }
  function hit(point){
    const tolerance=9/mapTransform.size;
    if(category==="areas"){
      return space.regions.filter(r=>point.x>=r.x&&point.x<=r.x+r.w&&point.z>=r.z&&point.z<=r.z+r.d)
        .sort((a,b)=>a.w*a.d-b.w*b.d)[0];
    }
    if(category==="objects"){
      let best,nearest=tolerance;
      for(const item of pieces(space)){
        const rad=-(item.angle??0)*Math.PI/180;
        const dx=point.x-item.x,dz=point.z-item.z;
        const x=dx*Math.cos(rad)-dz*Math.sin(rad),z=dx*Math.sin(rad)+dz*Math.cos(rad);
        const edge=Math.hypot(Math.max(0,Math.abs(x)-item.w/2),Math.max(0,Math.abs(z)-item.d/2));
        if(edge<nearest||edge===nearest&&best&&distance(point,item)<distance(point,best)){
          best=item;nearest=edge;
        }
      }
      return best;
    }
    const all=[...space.partitions,...space.walls.filter(wall=>!wall.floor)];
    let best,nearest=tolerance;
    for(const wall of all){
      const span=segmentDistance(point,partitionPoint(wall,wall.from),partitionPoint(wall,wall.to));
      if(span<nearest){best=wall;nearest=span;}
    }
    const arc=space.entryCurve.arc;
    if(arc.slice(1).some((end,i)=>segmentDistance(point,arc[i],end)<nearest))return {id:"entry-curve"};
    return best;
  }
  function snap(value,axis,except,span=0){
    const target=space.regions.filter(room=>room.id!==except)
      .flatMap(room=>[room[axis],room[axis]+room[axis==="x"?"w":"d"]]);
    let limit=.11/scale,result;
    for(const edge of target){
      for(const n of span?[edge,edge-span]:[edge]){
        const gap=Math.abs(value-n);
        if(gap<limit){result=n;limit=gap;}
      }
    }
    return result??Math.round(value*scale*20)/(scale*20);
  }
  plan.addEventListener("pointerdown",event=>{
    if(event.button!==0||drag||!mapTransform)return;
    plan.focus({preventScroll:true});
    const point=pointer(event);
    const chosen=current();
    const handle=category==="areas"&&chosen&&distance(point,{x:chosen.x+chosen.w,z:chosen.z+chosen.d})<11/mapTransform.size;
    const item=panning||event.shiftKey?null:handle?chosen:hit(point);
    if(!panning&&!event.shiftKey)select(item?.id??"");
    const kind=panning||event.shiftKey||!item?"pan":handle?"resize":category;
    drag={id:event.pointerId,kind,item,size:mapTransform.size,x:event.clientX,y:event.clientY,view:{...viewport}};
    plan.setPointerCapture(event.pointerId);
  });
  plan.addEventListener("pointermove",event=>{
    if(drag?.id!==event.pointerId)return;
    const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
    if(!drag.active&&Math.hypot(dx,dy)<4)return;
    drag.active=true;
    plan.dataset.drag="active";
    const {item,size}=drag;
    const x=dx/size,z=dy/size;
    if(drag.kind==="pan"){
      viewport.x=clamp(drag.view.x-x,0,bounds.x);
      viewport.z=clamp(drag.view.z-z,0,bounds.z);
      drawPlan();
      return;
    }
    if(drag.kind==="objects"){
      const snapObject=value=>Math.round(value*scale*20)/(scale*20);
      drag.next=objectEdit(item,{x:snapObject(item.x+x),z:snapObject(item.z+z)});
    }else if(drag.kind==="areas"){
      drag.next=areaEdit(item,{x:snap(item.x+x,"x",item.id,item.w),z:snap(item.z+z,"z",item.id,item.d)});
    }else if(drag.kind==="resize"){
      drag.next=areaEdit(item,{w:snap(item.x+item.w+x,"x",item.id)-item.x,d:snap(item.z+item.d+z,"z",item.id)-item.z});
    }else if(door(item?.id)){
      const shift=item.axis==="x"?z:x;
      const offset=clamp((item.center+shift-item.from)*scale,item.width/2,(item.to-item.from)*scale-item.width/2);
      drag.next=patch(draft,"doors",item.id,{offset});
    }
    if(drag.next)drawPlan(makeLayout(drag.next));
  });
  function endDrag(event,keep){
    if(drag?.id!==event.pointerId)return;
    const next=drag.next;
    drag=null;
    plan.dataset.drag=panning?"pan":"";
    if(keep&&next)commit(next);
    else drawPlan();
  }
  plan.addEventListener("pointerup",event=>endDrag(event,true));
  for(const name of ["pointercancel","lostpointercapture"])plan.addEventListener(name,event=>endDrag(event,false));
  plan.addEventListener("wheel",event=>{event.preventDefault();zoom(event.deltaY<0?1.18:1/1.18,pointer(event));},{passive:false});
  new ResizeObserver(()=>drawPlan()).observe(plan);


  function updateHint(){
    const hints={
      objects:"Objekt auswählen und ziehen. Pfeiltasten verschieben die Auswahl, R dreht sie.",
      walls:"Wand für Farbe und Material auswählen. Türmitte im Plan entlang der Wand ziehen.",
      areas:"Fläche ziehen oder an der markierten Ecke vergrößern. Maße stehen rechts.",
    };
    byId("hint").textContent=view3D?
      "Mit WASD oder dem Steuerkreuz laufen. Ziehen zum Umsehen.":hints[category];
  }
  function footAt(point){
    if(space.canStand(point.x,point.z))return point;
    return space.closestFooting(point);
  }
  function updatePreview(){
    if(!preview?.isAvailable())return;
    if(previewSpace!==space){
      preview.setLayout(space);
      previewSpace=space;
    }
    const foot=footAt(camera.position)??footAt(spawn)??space.regions.map(room=>
      footAt({x:room.x+room.w/2,z:room.z+room.d/2})).find(Boolean);
    camera.valid=!!foot;
    if(foot)camera.position=foot;
  }
  function focusInPreview(item){
    let target=item;
    if(category==="areas")target={x:item.x+item.w/2,z:item.z+item.d/2};
    else if(category==="walls"){
      const divider=door(item.id);
      const wall=space.walls.filter(part=>part.id===item.id)
        .sort((a,b)=>(b.to-b.from)-(a.to-a.from))[0];
      const point=divider?partitionPoint(divider,divider.center):
        item.id==="entry-curve"?space.entryCurve.arc[12]:partitionPoint(wall,(wall.from+wall.to)/2);
      target={x:point[0],z:point[1]};
    }
    const candidates=[];
    for(const metres of [3.4,5.1,2.1,6.6]){
      for(let i=0;i<16;i++){
        const heading=i*Math.PI/8;
        const x=target.x+Math.cos(heading)*metres/scale,z=target.z+Math.sin(heading)*metres/scale;
        if(!space.canStand(x,z))continue;
        const point={x,z};
        const blocked=space.crossesWall(point,target);
        const sightline=Array.from({length:7},(_,step)=>
          space.regionAt(x+(target.x-x)*step/8,z+(target.z-z)*step/8));
        const score=sightline.filter(Boolean).length-(blocked?8:0);
        candidates.push({point,score});
      }
    }
    candidates.sort((a,b)=>b.score-a.score);
    if(candidates.length)camera.position=candidates[0].point;
    const {position:p}=camera;
    camera.look={yaw:Math.atan2(target.x-p.x,p.z-target.z),pitch:category==="objects"?-.12:.03};
    course=[];
  }
  function setView(active){
    view3D=active;
    byId("plan-view").setAttribute("aria-pressed",String(!active));
    byId("3d-view").setAttribute("aria-pressed",String(active));
    byId("map-tools").hidden=active;
    byId("preview").hidden=!active;
    plan.hidden=active;
    held.clear();
    touchKeys.clear();
    lookDrag=null;
    course=[];
    updateHint();
    if(active)look.focus({preventScroll:true});
    else{
      if(frameId)cancelAnimationFrame(frameId);
      frameId=0;
      drawPlan();
    }
  }
  function showPreview(item){
    preview??=DasKRundgang.make(byId("gl"),look,{space,editor:true});
    if(!preview?.isAvailable()){
      message("3D ist in diesem Browser nicht verfügbar. Der Grundriss-Editor bleibt nutzbar.",true);
      return;
    }
    setView(true);
    updatePreview();
    if(!camera.valid){
      setView(false);
      message("Im Entwurf wurde keine begehbare Startposition gefunden.",true);
      return;
    }
    if(item)focusInPreview(item);
    lastFrame=0;
    if(!frameId)frameId=requestAnimationFrame(previewFrame);
  }
  function previewFrame(time){
    if(!view3D||screen.hidden){frameId=0;return;}
    if(!preview.isAvailable()||!camera.valid){
      setView(false);
      message("Der 3D-Rundgang ist momentan nicht verfügbar.",true);
      return;
    }
    const dt=lastFrame?Math.min(.052,(time-lastFrame)/1000):.017;
    lastFrame=time;
    const keys=new Set([...held,...touchKeys.values()]);
    const turning=Number(keys.has("arrowright"))-Number(keys.has("arrowleft"));
    const horizontal=Number(keys.has("d"))-Number(keys.has("a"));
    const forward=Number(keys.has("w")||keys.has("arrowup"))-Number(keys.has("s")||keys.has("arrowdown"));
    camera.look.yaw+=turning*dt*1.95;
    const previous=camera.position;
    if(horizontal||forward){
      course=[];
      const stride=dt*1.95/(scale*Math.hypot(horizontal,forward));
      const {yaw}=camera.look,c=Math.cos(yaw),s=Math.sin(yaw);
      camera.position=space.movePoint(previous,(horizontal*c+forward*s)*stride,(horizontal*s-forward*c)*stride);
    }else if(course.length){
      const target=course[0],span=distance(previous,target),speed=dt*3.35/scale;
      const weight=Math.min(1,speed/(span||1));
      camera.position=space.movePoint(previous,(target.x-previous.x)*weight,(target.z-previous.z)*weight);
      if(distance(camera.position,target)<.001)course.shift();
      else if(distance(camera.position,previous)<.0001)course=[];
      if(!lookDrag){
        const aim=Math.atan2(target.x-previous.x,previous.z-target.z)-camera.look.yaw;
        camera.look.yaw+=Math.atan2(Math.sin(aim),Math.cos(aim))*Math.min(1,dt*9);
      }
    }
    preview.render({...camera,path:course,moving:distance(previous,camera.position)>.0005},time);
    frameId=requestAnimationFrame(previewFrame);
  }
  look.addEventListener("pointerdown",event=>{
    if(event.button!==0||lookDrag)return;
    lookDrag={id:event.pointerId,x:event.clientX,y:event.clientY,moved:false};
    look.focus({preventScroll:true});
    look.setPointerCapture(event.pointerId);
  });
  look.addEventListener("pointermove",event=>{
    if(lookDrag?.id!==event.pointerId)return;
    const dx=event.clientX-lookDrag.x,dy=event.clientY-lookDrag.y;
    if(!lookDrag.moved&&Math.hypot(dx,dy)<4)return;
    camera.look.yaw-=dx*.0054;
    camera.look.pitch=clamp(camera.look.pitch+dy*.0048,-.73,.98);
    lookDrag={id:event.pointerId,x:event.clientX,y:event.clientY,moved:true};
  });
  look.addEventListener("pointerup",event=>{
    if(lookDrag?.id!==event.pointerId)return;
    const {moved}=lookDrag;
    lookDrag=null;
    if(moved)return;
    const rect=look.getBoundingClientRect();
    const {point}=preview.pick(event.clientX-rect.left,event.clientY-rect.top);
    if(point)course=space.route(camera.position,point,.44);
  });
  for(const name of ["pointercancel","lostpointercapture"]){
    look.addEventListener(name,event=>{if(lookDrag?.id===event.pointerId)lookDrag=null;});
  }
  for(const control of byId("movement").querySelectorAll("button")){
    control.addEventListener("pointerdown",event=>{
      event.preventDefault();
      touchKeys.set(event.pointerId,control.dataset.move);
      control.setPointerCapture(event.pointerId);
    });
    for(const name of ["pointerup","pointercancel","lostpointercapture"]){
      control.addEventListener(name,event=>touchKeys.delete(event.pointerId));
    }
  }

  window.addEventListener("keydown",event=>{
    if(screen.hidden)return;
    const key=event.key.toLowerCase();
    const textInput=event.target.matches?.("input, select, textarea");
    if((event.metaKey||event.ctrlKey)&&key==="z"&&!textInput){
      event.preventDefault();
      stepHistory(!event.shiftKey);
      return;
    }
    if(textInput)return;
    if(view3D&&document.activeElement===look&&
       ["w","a","s","d","arrowup","arrowdown","arrowleft","arrowright"].includes(key)){
      event.preventDefault();
      held.add(key);
      return;
    }
    if(document.activeElement!==plan)return;
    if(key==="r"){rotateSelected(90);return;}
    const direction={arrowup:[0,-1],arrowdown:[0,1],arrowleft:[-1,0],arrowright:[1,0]}[key];
    const item=current();
    if(!direction||!item)return;
    event.preventDefault();
    const step=(event.shiftKey?.5:.1)/scale;
    const [dx,dz]=direction.map(d=>d*step);
    if(category==="objects")commit(objectEdit(item,{x:item.x+dx,z:item.z+dz}));
    else if(category==="areas")commit(areaEdit(item,{x:item.x+dx,z:item.z+dz}));
    else if(door(item.id)){
      const delta=item.axis==="x"?dz:dx;
      const offset=clamp((item.center-item.from+delta)*scale,item.width/2,(item.to-item.from)*scale-item.width/2);
      commit(patch(draft,"doors",item.id,{offset}));
    }
  });
  window.addEventListener("keyup",event=>held.delete(event.key.toLowerCase()));
  window.addEventListener("blur",()=>{held.clear();touchKeys.clear();});
  look.addEventListener("blur",()=>held.clear());

  function checkRoutes(){
    const results=[];
    if(!space.canStand(spawn.x,spawn.z)){
      results.push("Der Startpunkt am Vorplatz ist blockiert.");
    }else{
      const unreachable=space.stations.filter(station=>{
        const path=space.route(spawn,station);
        return !path.length||distance(path.at(-1),station)>=.97;
      });
      if(unreachable.length)results.push("Nicht erreichbar: "+unreachable.map(s=>s.name).join(", ")+".");
    }
    if(objectOutline(space.stage).some(([x,z])=>space.regionAt(x,z)?.name!=="Festsaal")){
      results.push("Die Bühne ragt aus dem Festsaal heraus.");
    }
    const narrow=space.partitions.filter(divider=>!divider.closed&&divider.width<.72);
    if(narrow.length)results.push("Sehr schmale Türen: "+narrow.map(divider=>divider.label).join(", ")+".");
    const result=byId("check-result");
    result.textContent=results.length?results.join(" "):"Alle "+space.stations.length+" Spielstationen sind erreichbar.";
    result.toggleAttribute("data-warning",!!results.length);
    result.hidden=false;
  }
  function exportDraft(){
    const file=new Blob([JSON.stringify(draft,null,2)+"\n"],{type:"application/json"});
    const url=URL.createObjectURL(file);
    const link=element("a");
    link.href=url;
    link.download="Tracacon – DAS K – Grundriss.json";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1200);
    message("Entwurf exportiert. Diese Datei kannst du zur Übernahme weitergeben.");
  }
  byId("export").addEventListener("click",exportDraft);
  byId("import").addEventListener("click",()=>byId("file").click());
  byId("file").addEventListener("change",async event=>{
    const file=event.target.files?.[0];
    event.target.value="";
    if(!file)return;
    const request=++importRequest;
    try{
      if(file.size>524288)throw new Error("Die Datei ist größer als ein Grundriss-Entwurf.");
      const next=parseDraft(await file.text());
      if(screen.hidden||request!==importRequest)return;
      commit(next,"Entwurf importiert · Im Browser gespeichert");
    }catch(error){
      if(request===importRequest)message(error.message||"Die Datei konnte nicht gelesen werden.",true);
    }
  });
  for(const tab of screen.querySelectorAll("[data-edit]")){
    tab.addEventListener("click",()=>{
      category=tab.dataset.edit;
      for(const other of screen.querySelectorAll("[data-edit]"))other.setAttribute("aria-pressed",String(other===tab));
      select("");
      updateHint();
    });
  }
  choices.addEventListener("change",()=>select(choices.value));
  byId("plan-view").addEventListener("click",()=>setView(false));
  byId("3d-view").addEventListener("click",()=>showPreview());
  byId("pan").addEventListener("click",()=>{
    panning=!panning;
    byId("pan").setAttribute("aria-pressed",String(panning));
    plan.dataset.drag=panning?"pan":"";
  });
  byId("fit").addEventListener("click",fit);
  byId("zoom-in").addEventListener("click",()=>zoom(1.38));
  byId("zoom-out").addEventListener("click",()=>zoom(1/1.38));
  byId("check").addEventListener("click",checkRoutes);
  byId("undo").addEventListener("click",()=>stepHistory(true));
  byId("redo").addEventListener("click",()=>stepHistory(false));
  byId("close").addEventListener("click",()=>{
    if(!closeEditor)return;
    importRequest++;
    setView(false);
    screen.hidden=true;
    const resume=closeEditor;
    closeEditor=null;
    resume();
  });
  function open(origin,resume){
    closeEditor=resume;
    camera={position:{...origin},look:{yaw:0,pitch:-.07},valid:true};
    screen.hidden=false;
    try{
      const stored=localStorage.getItem(storageKey);
      if(stored){
        const incoming=parseDraft(stored);
        if(JSON.stringify(incoming)!==JSON.stringify(draft)){
          draft=incoming;
          undo=[];redo=[];
        }
      }
      const changed=count();
      message(changed?savedLabel(changed):"Standardgrundriss · Änderungen werden lokal gespeichert");
    }catch{message("Der gespeicherte Entwurf konnte nicht gelesen werden. Die Importfunktion bleibt verfügbar.",true);}
    setView(false);
    refreshLayout();
    fit();
    byId("title").focus({preventScroll:true});
  }
  return {open};
})();

