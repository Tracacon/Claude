/* Perspective view of the same walkable DAS K floor plan. */
window.DasKRundgang = (() => {
  const { distance, metresPerUnit: scale, ceiling, objectPoint, wallHeight:heightFor } = DasK;
  const unit = metres => metres/scale;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const paint = {
    tile: ["#737e84",1], parquet: ["#c49d72",2], plaza: ["#bdb9ac",1],
    timber: ["#b68a65",3], darkWood: ["#a47c59",3],
    plaster: ["#ddd8ce",0], glass: ["#dcebf5",5], frame: ["#556064",0],
    darkFrame: ["#2d3435",0], ceiling: ["#dadbd6",0],
    panels: ["#c7cdcc",0], hallCeiling: ["#e2e4df",0], concrete: ["#b7b7b1",0],
    light:["#fff7dd",6], stage: ["#bc946f",2],
  };
  const boothColours = {
    rose:["#b06361","#e0a399"], violet:["#867695","#bbadd0"],
    cyan:["#267e87","#52cbd4"], mint:["#638e81","#a8c9af"], gold:["#a28555","#d9ba84"],
  };
  const tint = (hex, light=1) => {
    const n = parseInt(hex.slice(1),16);
    return [((n>>16)&255)*light/255,((n>>8)&255)*light/255,(n&255)*light/255];
  };

  function quad(mesh, corners, material, width=1, height=1, light=1, uv=[[0,0],[width,0],[width,height],[0,height]]) {
    const [colour, surface] = material;
    const rgb = Array.isArray(light)?light.map(value=>tint(colour,value)):tint(colour,light);
    for (const index of [0,1,2,0,2,3]) {
      const [x,y,z]=corners[index];
      mesh.push(x*scale,y,z*scale,...(Array.isArray(light)?rgb[index]:rgb),...uv[index],surface);
    }
  }

  function flat(mesh, x, z, w, d, y, material, light=1) {
    quad(mesh,[[x,y,z],[x+w,y,z],[x+w,y,z+d],[x,y,z+d]],material,w*scale,d*scale,light);
  }

  function box(mesh, x, z, w, d, y, h, material, topMaterial=material) {
    const a=[x,y,z], b=[x+w,y,z], c=[x+w,y,z+d], e=[x,y,z+d];
    const top = ([px,py,pz]) => [px,py+h,pz];
    quad(mesh,[a,e,top(e),top(a)],material,d*scale,h,.78);
    quad(mesh,[b,c,top(c),top(b)],material,d*scale,h,.84);
    quad(mesh,[a,b,top(b),top(a)],material,w*scale,h,.9);
    quad(mesh,[e,c,top(c),top(e)],material,w*scale,h,.96);
    flat(mesh,x,z,w,d,y,material,.69);
    if(topMaterial[1]===-7)quad(mesh,[[x,y+h,z],[x+w,y+h,z],[x+w,y+h,z+d],[x,y+h,z+d]],topMaterial,1,1,1.08);
    else flat(mesh,x,z,w,d,y+h,topMaterial,1.08);
  }

  function column(mesh,x,z,radius,height,material) {
    for(let i=0;i<24;i++){
      const a=i/24*Math.PI*2;
      const b=(i+1)/24*Math.PI*2;
      const point=(angle,y)=>[x+Math.cos(angle)*radius,y,z+Math.sin(angle)*radius];
      quad(mesh,[point(a,0),point(b,0),point(b,height),point(a,height)],material,1,height,.8+Math.cos(a+.6)*.14);
    }
  }

  function frame(mesh,x,z,width,alongX,colour) {
    const jamb=unit(.10),thickness=unit(.17);
    const post = (along, y, span, h) => {
      if(alongX)box(mesh,x+along,z-thickness/2,span,thickness,y,h,colour);
      else box(mesh,x-thickness/2,z+along,thickness,span,y,h,colour);
    };
    post(-width/2,0,jamb,2.35);
    post(width/2-jamb,0,jamb,2.35);
    post(-width/2,2.35,width,.17);
  }

  // The frame is a single, non-overlapping grid: rails stop at the edge
  // of the bay and mullions fill only the gaps between rails. Glass occupies
  // the actual openings, rather than a second plane underneath the frame.
  function glassFront(mesh,panes,axis,coord,begin,end,height,tall=false,frosted=false,material=paint.glass,bistro=false,profile=.105) {
    if(end-begin<.001||height<.07)return;
    const colour=bistro?["#293138",-2]:tall?["#31393f",-2]:["#53616a",-2];
    const face=(along,y)=>axis==="x"?[coord,y,along]:[along,y,coord];
    const band=(start,len,y,h,thickness=profile)=>{
      if(len<=.00001||h<=.00001)return;
      const depth=unit(thickness);
      if(axis==="x")box(mesh,coord-depth/2,start,depth,len,y,h,colour);
      else box(mesh,start,coord-depth/2,len,depth,y,h,colour);
    };
    const railHeight=Math.min(.09,height*.12);
    const rails=[[0,railHeight],[height-railHeight,height]];
    for(const y of tall?[.52,1.64,2.88,4.14]:bistro?[1.02,2.21]:[1.08,2.19]){
      const h=tall?.075:.048;
      if(y>railHeight+.02&&y+h<height-railHeight-.02)rails.push([y,y+h]);
    }
    rails.sort((a,b)=>a[0]-b[0]);
    rails.forEach(([low,high])=>band(begin,end-begin,low,high-low));
    const count=Math.max(1,Math.ceil((end-begin)*scale/(tall?2.45:1.75)));
    const span=(end-begin)/count;
    const mw=Math.min(unit(tall?.105:.084),span*.24);
    const posts=Array.from({length:count+1},(_,i)=>[
      Math.max(begin,begin+i*span-mw/2),Math.min(end,begin+i*span+mw/2)]);
    for(let i=1;i<rails.length;i++){
      const low=rails[i-1][1],high=rails[i][0];
      if(high<=low)continue;
      for(const [a,b] of posts)band(a,b-a,low,high-low);
      for(let j=1;j<posts.length;j++){
        const a=posts[j-1][1],b=posts[j][0];if(b<=a)continue;
        // World-space UVs remain continuous across each pane; stable at oblique angles.
        const uv=[[a*scale,low],[b*scale,low],[b*scale,high],[a*scale,high]];
        quad(panes,[face(a,low),face(b,low),face(b,high),face(a,high)],material,1,1,1,uv);
        if(bistro&&high>height-.25){
          const blindLow=Math.max(low,height-.34);
          if(high>blindLow)alongWall(mesh,{axis,at:coord+unit(.016)},a,b,blindLow,high-blindLow,unit(.016),["#e1e3df",-4]);
        }
        if(frosted&&low<1.17&&high>1.22)band(a,b-a,1.17,.045,.02);
      }
    }
  }

  function entranceFacade(mesh,panes) {
    const stone=["#d9cdb9",0];
    const z=17.76;
    for(const [from,to] of [[-2.9,-.04],[2.5,11.05]]){
      box(mesh,from,z-.18,to-from,.06,0,.10,["#717f7e",0]);
      glassFront(mesh,panes,"z",z,from,to,2.86);
      for(let x=from;x<to;x+=1.46){
        box(mesh,x,z-.14,.13,.28,0,2.87,stone);
      }
    }
    box(mesh,-2.9,z-.15,13.95,.31,2.78,.65,stone);
    box(mesh,-2.9,z-.14,13.95,.28,4.5,.32,stone);
    for(let x=-2.9;x<11.05;x+=1.46){
      box(mesh,x,z-.135,.18,.27,3.43,1.08,stone);
      if(x+1.46<=11.05)box(mesh,x+.18,z-.05,1.27,.14,3.44,1.04,["#94adb1",0]);
    }
  }

  function alongWall(mesh,{axis,at},begin,end,y,height,depth,material){
    if(axis==="x")box(mesh,at-depth/2,begin,depth,end-begin,y,height,material);
    else box(mesh,begin,at-depth/2,end-begin,depth,y,height,material);
  }

  function wallPaint({material,color,id}){
    const surface=material==="wood"?paint.timber:paint[material];
    const hospitality=material==="plaster" && /^(food|trade):/.test(id??"");
    return [color??surface[0],hospitality?-4:surface[1]];
  }

  // Split plan edges are navigation metadata, not visible building seams.
  // Join adjoining equal finishes into long continuous walls/glazing runs.
  function joinedWalls(segments){
    const key=w=>[w.axis,w.at,w.floor,w.height,w.material,w.color??"",w.tall??false,w.bistroGlazing??false].join("|");
    const joined=[];
    for(const w of [...segments].sort((a,b)=>key(a).localeCompare(key(b))||a.from-b.from)){
      const previous=joined.at(-1);
      if(previous&&key(previous)===key(w)&&w.from<=previous.to+1e-6)previous.to=Math.max(previous.to,w.to);
      else joined.push({...w});
    }
    return joined;
  }
  function walls(mesh,panes,segments) {
    for(const wall of joinedWalls(segments)){
      const {axis,at,from,to,floor,height,tall,material}=wall;
      const surface=wallPaint(wall);
      if(material==="glass"&&!floor)glassFront(mesh,panes,axis,at,from,to,height,tall,false,surface,wall.bistroGlazing);
      else {
        alongWall(material==="glass"?panes:mesh,wall,from,to,floor,height-floor,unit(.14),surface);
        if(!floor&&material!=="glass"&&to-from>.11)
          alongWall(mesh,wall,from+.012,to-.012,.009,.085,unit(.18),["#655f57",-4]);
      }
    }
  }

  // Architecturally fitted portals: handles, recesses, wall panels and the
  // separate trim never occupy the same plane. The walkable opening remains
  // exactly the one in DasK.partitions, including the original open leaves.
  function interiorDoors(mesh,panes,partitions) {
    for(const door of partitions){
      const {axis,at,left,right,height,depth,finish,closed}=door;
      const glass=finish==="glass",head=door.head??(glass?2.36:2.12);
      const jamb=Math.min(unit(.060),(left-door.from)*.65,(door.to-right)*.65);
      const trim=glass?["#444f58",-2]:door.flush?["#735744",-1]:["#3d4143",-2];
      const surface=wallPaint(door);
      const wall=door.wallColor?[door.wallColor,-4]:door.material==="glass"?["#c6c6bd",-4]:surface;
      const solid=(from,to,y,h,thick,mat)=>{if(to>from+.00001&&h>.00001)alongWall(mesh,door,from,to,y,h,thick,mat);};
      const jh=jamb*scale;
      for(const [from,to] of [[door.from,left-jamb],[right+jamb,door.to]]){
        if(door.material==="glass")glassFront(mesh,panes,axis,at,from,to,head,false,true,surface);
        else solid(from,to,0,head,depth,wall);
        solid(from,to,head,height-head,depth,wall);
      }
      solid(left-jamb,left,0,head,depth+unit(.024),trim);
      solid(right,right+jamb,0,head,depth+unit(.024),trim);
      solid(left-jamb,right+jamb,head,jh,depth+unit(.024),trim);
      solid(left-jamb,right+jamb,head+jh,height-head-jh,depth,wall);
      // A clearly readable threshold, distinctly below the open door leaves.
      solid(left,right,.008,.015,depth+unit(.035),["#83898a",-2]);
      const middle=(left+right)/2;
      if(door.sign||(glass&&!door.id.startsWith("entrance-foyer"))){
        const sign=unit(.17);
        solid(middle-sign,middle+sign,head+.13,.133,depth+unit(.065),["#257f56",0]);
        solid(middle-unit(.078),middle+unit(.078),head+.19,.020,depth+unit(.078),paint.light);
      }
      for(const leaf of door.leaves){
        const horizontal=leaf.w>leaf.d;
        // Air gap between the leaf and its building wall. The offset is
        // visual only (8 mm), rather than touching coincident wall faces.
        const sep=unit(.008),x=leaf.x+(horizontal?0:door.opens*sep),z=leaf.z+(horizontal?door.opens*sep:0),{w,d}=leaf;
        if(glass){
          glassFront(mesh,panes,horizontal?"z":"x",horizontal?z:x,
            horizontal?x-w/2:z-d/2,horizontal?x+w/2:z+d/2,head-.035,false,true,paint.glass,false,.042);
        }else{
          const material=door.leafColor?[door.leafColor,-4]:["#9e795c",-1];
          box(mesh,x-w/2,z-d/2,w,d,.027,head-.07,material);
          if(door.leafColor){
            // Raised inset face on the outward side, with a real separation.
            for(const [dy,h] of [[.23,.64],[1.08,.82]]){
              if(horizontal)box(mesh,x-w*.37,z+door.opens*(d/2+unit(.003))-(door.opens<0?unit(.012):0),w*.74,unit(.012),dy,h,["#d6d2cb",-4]);
              else box(mesh,x+door.opens*(w/2+unit(.003))-(door.opens<0?unit(.012):0),z-d*.37,unit(.012),d*.74,dy,h,["#d6d2cb",-4]);
            }
          }
        }
        const hx=horizontal?x+door.opens*w*.28:x,hz=horizontal?z:z+door.opens*d*.28;
        box(mesh,hx-(horizontal?unit(.10):w*.8),hz-(horizontal?d*.8:unit(.10)),
          horizontal?unit(.20):w*1.6,horizontal?d*1.6:unit(.20),.97,.047,["#b0b8b8",-2]);
      }
      if(closed){
        if(glass)glassFront(mesh,panes,axis,at,left,right,head,false,true);
        else solid(left,right,.023,head-.055,unit(.045),door.leafColor?[door.leafColor,-4]:["#9e795c",-1]);
      }
    }
  }

  function roundedEntrance(mesh,panes,entryCurve) {
    const {x,z,arc}=entryCurve;
    const surface=wallPaint(entryCurve);
    for(let i=1;i<arc.length;i++){
      const a=arc[i-1],b=arc[i];
      const fan=[[x,z],a,b,b];
      const uv=fan.map(([px,pz])=>[px*scale,pz*scale]);
      for(const [level,material] of [[0,paint.tile],[ceiling.foyer,paint.ceiling]]){
        quad(mesh,fan.map(([px,pz])=>[px,level,pz]),material,1,1,1,uv);
      }
      quad(entryCurve.material==="glass"?panes:mesh,[[a[0],0,a[1]],[b[0],0,b[1]],
        [b[0],ceiling.foyer,b[1]],[a[0],ceiling.foyer,a[1]]],
        surface,Math.hypot(a[0]-b[0],a[1]-b[1])*scale,ceiling.foyer,.85+i*.005);
    }
  }

  function cloakroomRecess(mesh,cloakroom) {
    const {x,z,w,d,height,counter}=cloakroom;
    const front=z+d;
    const panel=unit(.095);
    const oak=["#975d3c",3], walnut=["#684533",3], metal=["#8a8c88",0];
    flat(mesh,x,z,w,d,0,paint.tile);
    box(mesh,x,z,w,panel,0,height,oak);
    for(const eachX of [x,x+w-panel])box(mesh,eachX,z,panel,d,0,height,oak);
    box(mesh,x,z,w,d,height,unit(.15),oak);
    box(mesh,x,front-panel/2,w,panel,height,ceiling.foyer-height,paint.timber);
    const counterX=counter.x-counter.w/2,counterZ=counter.z-counter.d/2;
    const counterStart=mesh.length;
    box(mesh,counterX,counterZ,counter.w,counter.d,0,.98,oak);
    const lip=unit(.025);
    box(mesh,counterX-lip,counterZ-lip,counter.w+lip*2,counter.d+lip*2,.98,.062,walnut);
    rotateMesh(mesh,counterStart,counter);
    const count=Math.max(4,Math.floor(w*scale/1.26));
    for(let i=0;i<count;i++){
      const rackX=x+(i+.5)*w/count;
      const inset=unit(.19);
      box(mesh,rackX-inset/2,z+panel,inset,unit(.027),.12,1.64,["#312724",0]);
      if(i%2===0){
        const rackW=unit(.25), rackD=unit(.62);
        box(mesh,rackX-rackW/2,z+panel,rackW,rackD,1.69,.035,["#b6754d",3]);
        for(let hook=0;hook<9;hook++){
          box(mesh,rackX-rackW/2,z+panel+rackD*(hook+1)/10,rackW,unit(.016),1.638,.028,metal);
        }
        box(mesh,rackX-rackW/2,z+panel+rackD,rackW,unit(.021),1.665,.046,metal);
      }else{
        box(mesh,rackX-unit(.083),z+panel+unit(.019),unit(.16),unit(.025),.20,1.44,oak);
      }
      if(i%2===0)box(mesh,rackX-unit(.043),z+d*.44,unit(.086),unit(.075),height-.013,.016,paint.light);
    }
  }

  function ticketDesk(mesh,signs,p){
    const x=p.x-p.w/2,z=p.z-p.d/2,w=p.w,d=p.d;
    const shell=["#283d44",-4],accent=["#237e86",-4],edge=["#5ce5e9",-4];
    roundedBox(mesh,x+unit(.015),z+unit(.018),w-unit(.030),d-unit(.036),.035,.85,unit(.045),shell);
    roundedBox(mesh,x,z,w,d,.885,.061,unit(.045),["#e3dfd5",-4]);
    roundedBox(mesh,x+unit(.006),z+unit(.035),unit(.024),d-unit(.07),.13,.69,unit(.006),accent,.003);
    box(mesh,x-unit(.012),z+unit(.045),unit(.017),d-unit(.09),.785,.028,edge);
    mountSign(mesh,signs,{axis:"x",at:x},p.z,Math.min(d-unit(.12),unit(1.70)),.27,.45,4,-1,unit(.040));
    // Generic tablet and document tray; no payment/scan interaction or fake QR.
    const tx=p.x+unit(.035),tz=p.z-unit(.28);
    roundedBox(mesh,tx-unit(.095),tz-unit(.12),unit(.19),unit(.24),.946,.042,unit(.012),bistro.dark);
    roundedBox(mesh,tx-unit(.035),tz-unit(.10),unit(.07),unit(.2),.988,.23,unit(.008),bistro.dark);
    roundedBox(mesh,tx-unit(.067),tz-unit(.092),unit(.027),unit(.184),1.035,.155,unit(.006),["#344e5a",-2]);
    roundedBox(mesh,p.x-unit(.12),p.z+unit(.08),unit(.23),unit(.30),.946,.021,unit(.014),["#38474c",-4]);
    box(mesh,p.x-unit(.095),p.z+unit(.12),unit(.18),unit(.20),.97,.012,["#eee9d9",-4]);
  }

  function cardTable(mesh,p,hall) {
    const t=boothColours[p.tint??(p.kind==="counter"?"gold":"mint")];
    const packs=["#e9c381","#b3d2c3","#d98b89","#b9a8d7"];
    const wide=p.w>=p.d, length=wide?p.w:p.d;
    const table=p.kind==="booth"||p.kind==="trade";
    const segments=p.tables??Math.max(1,Math.round(length/.96));
    for(let i=0;i<segments;i++){
      const slotW=wide?p.w/segments:p.w,slotD=wide?p.d:p.d/segments;
      const w=p.kind==="trade"?slotW-unit(.025):wide?Math.min(slotW-unit(.045),unit(1.95)):Math.min(slotW,unit(.76));
      const d=p.kind==="trade"?slotD-unit(.025):wide?Math.min(slotD,unit(.76)):Math.min(slotD-unit(.045),unit(1.95));
      const x=p.x-p.w/2+(wide?i*slotW:0)+(slotW-w)/2;
      const z=p.z-p.d/2+(wide?0:i*slotD)+(slotD-d)/2;
      const y=p.kind==="counter"?.91:.73;
      if(!table){
        box(mesh,x+.035,z+.035,w-.07,d-.07,0,y,[t[0],4]);
      }else{
        const post=unit(.052),foot=unit(.58);
        for(const offset of [.20,.80]){
          const px=wide?x+w*offset:x+w/2,pz=wide?z+d/2:z+d*offset;
          box(mesh,px-post/2,pz-post/2,post,post,0,y,paint.darkFrame);
          box(mesh,px-(wide?post:foot)/2,pz-(wide?foot:post)/2,wide?post:foot,wide?foot:post,0,.052,paint.darkFrame);
        }
      }
      box(mesh,x,z,w,d,y,.035,table&&p.tint!=="cyan"?[hall?"#d9d4c7":"#d6d4cb",12]:[t[1],4]);
      if(p.kind==="trade"){
        // Thin laminate edge and a few generic trading accessories, never dealer stock.
        box(mesh,x+unit(.006),z+unit(.006),w-unit(.012),d-unit(.012),y+.035,.012,["#ece9e2",-4]);
        tradeTableDetail(mesh,x,z,w,d,y+.048,wide,i);
        continue;
      }
      if(p.kind!=="booth"||p.number==null)continue;
      // Each dealer has a matching, restrained display strip across all of their tables.
      // Furniture remains inside the signed-off footprint; these are illustrative accents.
      const accent=[Staende.accent(p.number),0];
      if(wide){
        box(mesh,x,z,w,unit(.016),.51,.22,accent);
        box(mesh,x,z+d-unit(.016),w,unit(.016),.51,.22,accent);
      }else{
        box(mesh,x,z,unit(.016),d,.51,.22,accent);
        box(mesh,x+w-unit(.016),z,unit(.016),d,.51,.22,accent);
      }
      // Plausible TCG displays, not a claim about what an individual vendor will sell.
      const display=(p.number*3+(Math.round(p.x*11+p.z*7)%5===0?1:0)+i)%4;
      const top=y+.036,panel=["#333b41",0],paper=["#dbdfdb",0];
      const surface=(along,cross,alongSize,crossSize,height,lift,material)=>{
        const fx=wide?w:d, fz=wide?d:w;
        const u=(along-alongSize/2)*fx,v=(cross-crossSize/2)*fz;
        box(mesh,x+(wide?u:v),z+(wide?v:u),wide?alongSize*fx:crossSize*fz,wide?crossSize*fz:alongSize*fx,top+lift,height,material,lift>.01&&height<.022? [material[0],-7]:material);
      };
      if(display===0){
        for(const u of [.31,.68]){
          surface(u,.48,.30,.68,.032,0,panel);
          for(const v of [.34,.59])surface(u,v,.24,.21,.006,.033,paper);
        }
      } else if(display===1){
        surface(.5,.46,.81,.72,.012,0,[t[0],0]);
        for(let j=0;j<5;j++)for(const v of [.35,.59])
          surface(.2+j*.15,v,.105,.17,.009,.013,[packs[(j+i)%4],0]);
      } else if(display===2){
        for(let j=0;j<3;j++){
          surface(.23+j*.27,.47,.21,.53,.085+(j%2)*.045,0,[packs[(j+i)%4],0]);
          surface(.23+j*.27,.47,.14,.33,.007,.086+(j%2)*.045,[t[0],0]);
        }
      } else {
        for(let j=0;j<4;j++){
          const u=.21+j*.19;
          surface(u,.56,.14,.25,.033,0,panel);
          surface(u,.54,.11,.08,.14,.034,paper);
          surface(u,.585,.075,.016,.083,.051,[packs[j],0]);
        }
      }
    }
  }

  function sculpture(mesh,p) {
    const size=p.outdoor?1.54:.62;
    const base=p.outdoor?.13:.08;
    box(mesh,p.x-p.w/2,p.z-p.d/2,p.w,p.d,0,base,["#ddc7a6",0]);
    const point=(x,y,z=0)=>[p.x+x*size,base+y*size,p.z+z*size];
    const joint=point(-.04,.5,-.05);
    for(const [part,colour] of [
      [[point(-.5,1.07),joint,point(-.53,.1)],"#bf5557"],
      [[point(-.5,1.07),point(.58,.93),joint],"#d9776a"],
      [[joint,point(.58,.93),point(.19,.62,.18)],"#ac414d"],
      [[joint,point(.43,.11),point(-.03,.22,.21)],"#943e4e"],
    ]){
      quad(mesh,[...part,part[2]],[colour,0]);
    }
  }

  function foyerCanopies(mesh,room) {
    const {x,z,w,d}=room;
    const longX=w>=d, long=(longX?w:d)*scale, wide=(longX?d:w)*scale;
    const span=unit(Math.min(4.5,wide*.72)), length=unit(Math.min(3.35,long*.70));
    const bottom=ceiling.canopy;
    for(let along=unit(1.0);along+length<(longX?w:d)-unit(.33);along+=length+unit(.62)){
      const X=longX?x+along:x+(w-span)/2;
      const Z=longX?z+(d-span)/2:z+along;
      const W=longX?length:span,D=longX?span:length;
      box(mesh,X,Z,W,D,bottom,.10,paint.panels);
      // Diffused edge trim below the floating panels (two long sides).
      for(const side of [.025,.975]){
        if(longX)box(mesh,X+W*.025,Z+D*side-unit(.014),W*.95,unit(.028),bottom-.012,.016,["#d9deda",-4]);
        else box(mesh,X+W*side-unit(.014),Z+D*.025,unit(.028),D*.95,bottom-.012,.016,["#d9deda",-4]);
      }
      if(heightFor(room)>3.6){
        const rod=unit(.028);
        for(const [u,v] of [[.16,.19],[.82,.19],[.16,.76],[.82,.76]]){
          box(mesh,X+W*u,Z+D*v,rod,rod,bottom+.10,heightFor(room)-bottom-.10,paint.frame);
        }
      }
      for (const side of [.19,.76]){
        if(longX)box(mesh,X+W*.085,Z+D*side,W*.83,unit(.053),bottom-.014,.019,paint.light);
        else box(mesh,X+W*side,Z+D*.085,unit(.053),D*.83,bottom-.014,.019,paint.light);
      }
    }
  }

  function hallLights(mesh,room){
    const {x,z,w,d}=room;
    const grid=unit(1.5), frame=unit(.108);
    for(let rail=Math.ceil(x/grid)*grid;rail<x+w-frame;rail+=grid){
      box(mesh,rail,z,frame,d,ceiling.festsaal-.105,.105,paint.darkFrame);
    }
    for(let rail=Math.ceil(z/grid)*grid;rail<z+d-frame;rail+=grid){
      box(mesh,x,rail,w,frame,ceiling.festsaal-.205,.094,paint.darkFrame);
    }
    const rows=d*scale>5?2:1;
    for(let row=1;row<=rows;row++){
      const line=z+d*row/(rows+1);
      for(let offset=unit(1.45);offset<w-unit(.9);offset+=unit(3.25)){
        const length=Math.min(w-offset-unit(.35),unit(1.85));
        box(mesh,x+offset,line,length,unit(.16),ceiling.festsaal-.13,.08,paint.frame);
        box(mesh,x+offset+unit(.04),line+unit(.032),length-unit(.08),unit(.096),
          ceiling.festsaal-.145,.034,paint.light);
      }
    }
  }

  function treeCrown(mesh,x,z,horizontal,y,rise,material) {
    const ring=(angle,size,level)=>[
      x+Math.cos(angle)*horizontal*size, y+rise*level,z+Math.sin(angle)*horizontal*size,
    ];
    for(let i=0;i<8;i++){
      const a=i/8*2*Math.PI,b=(i+1)/8*2*Math.PI;
      const colour=.91+Math.cos(a+.5)*.11;
      const lowerA=ring(a,.78,-.51),lowerB=ring(b,.78,-.51);
      const upperA=ring(a,1,.29),upperB=ring(b,1,.29);
      quad(mesh,[lowerA,lowerB,upperB,upperA],material,1.9,1.1,colour);
      quad(mesh,[upperA,upperB,ring(b,.47,.69),ring(a,.47,.69)],material,1.4,1.1,colour*1.07);
      quad(mesh,[lowerA,lowerB,[x,y-rise*.71,z],[x,y-rise*.71,z]],material,1.1,.7,colour*.82);
    }
  }

  function outdoorView(mesh) {
    // Background plane, outside the collision system and below all mapped
    // floors. The horizon is continuous through the restaurant/chill glazing.
    flat(mesh,-80,-80,160,160,-.18,["#b6c4a4",-4]);
    flat(mesh,35.04,-3,14,24,-.05,["#a0ae75",0]);
    flat(mesh,35.04,-3,1.55,24,-.035,["#cac6b6",1]);
    flat(mesh,32.51,8.52,3.0,12.9,-.05,["#aeb686",0]);
    flat(mesh,-7,-3,7,23,-.048,["#bfb7a5",1]);
    // Layered landscape silhouettes beyond the glazing, not walkable geometry.
    for(const [xx,zz,hh,col] of [[37,21,5.4,"#839969"],[33.3,25.9,4.5,"#94a878"],[30.9,23.1,4.8,"#779362"],[30.8,28.2,6.1,"#8fa778"],[43.0,14.4,8.0,"#79905f"],[40.8,22.0,7.2,"#8fa36f"]]){
      column(mesh,xx,zz,unit(.10),hh*.81,["#7c7564",-4]);
      for(const [dx,dz,size] of [[-.27,.02,.57],[.28,.19,.53],[0,-.18,.66]])treeCrown(mesh,xx+dx,zz+dz,size,hh*.68,1.45,[col,4]);
    }
    for(const [x,z,height,green] of [
      [37.4,.95,6.6,"#85a46b"],[37.0,3.65,7.05,"#779c67"],[38.5,6.08,7.3,"#a4b77b"],
      [35.8,9.42,6.5,"#82945d"],[36.5,12.55,7.5,"#87a26a"],[37.6,15.2,6.2,"#a3af74"],
      [40.7,-1.7,8.8,"#a5b784"],[40.4,8.4,7.6,"#79925e"],[39.5,17.1,7.8,"#93a373"],
    ]){
      column(mesh,x,z,unit(.17),height*.82,["#7b6950",0]);
      for(const [dx,dz,dy,size] of [[-.40,.00,-.46,.60],[.37,.17,-.69,.55],[.04,-.26,.34,.71],[.18,.34,-1.15,.49]]){
        treeCrown(mesh,x+dx,z+dz,size,height*.69+dy,1.95,[green,4]);
      }
    }
  }

  function rotateMesh(mesh,start,object){
    if(!object.angle)return;
    for(let i=start;i<mesh.length;i+=9){
      const [x,z]=objectPoint(object,mesh[i]/scale-object.x,mesh[i+2]/scale-object.z);
      mesh[i]=x*scale;
      mesh[i+2]=z*scale;
    }
  }

  // Bistro furniture from the 17 December restaurant reference footage.
  // Keep the walkable footprint local to the same plan units as collisions.
  // Bistro-specific surfaces use negative IDs; the existing hall, artwork,
  // glass and avatar shaders keep their original material IDs.
  const bistro={
    oak:["#b68b65",-1], oakEdge:["#98714f",-1], case:["#303536",-4],
    trim:["#495050",-4], glass:["#dce8e7",5], metal:["#bec4c5",-2],
    red:["#9c3d4d",-3], gray:["#8b8580",-3], booth:["#473b3c",-3],
    cream:["#efebe4",-4], green:["#536c3e",-4], dark:["#1a2023",-4],
    turquoise:["#5ce5e9",-4], paper:["#eae7df",-4],
  };
  function disc(mesh,x,z,r,y,mat,segments=16){
    for(let i=0;i<segments;i++){
      const a=i/segments*2*Math.PI,b=(i+1)/segments*2*Math.PI;
      quad(mesh,[[x,y,z],[x+Math.cos(a)*r,y,z+Math.sin(a)*r],[x+Math.cos(b)*r,y,z+Math.sin(b)*r],[x,y,z]],mat,1,1);
    }
  }
  // Ring lofts create rounded profiles rather than stair-stepped block props.
  function loft(mesh,x,z,rings,mat,segments=20,cap=true){
    const point=(ring,i)=>[x+Math.cos(i/segments*2*Math.PI)*ring[0],ring[2],z+Math.sin(i/segments*2*Math.PI)*ring[1]];
    for(let k=1;k<rings.length;k++)for(let i=0;i<segments;i++){
      const a=point(rings[k-1],i),b=point(rings[k-1],i+1),c=point(rings[k],i+1),d=point(rings[k],i);
      const light=.84+.15*Math.cos((i+.5)/segments*2*Math.PI-.55)+.05*k/rings.length;
      quad(mesh,[a,b,c,d],mat,.12,Math.max(.03,rings[k][2]-rings[k-1][2]),light);
    }
    if(cap){const ring=rings.at(-1);for(let i=0;i<segments;i++)quad(mesh,
      [[x,ring[2],z],point(ring,i),point(ring,i+1),[x,ring[2],z]],mat,.1,.1,1.05);}
  }
  function roundShape(mesh,x,z,rx,rz,y,h,mat,segments=20){
    loft(mesh,x,z,[[rx,rz,y],[rx,rz,y+h]],mat,segments);
  }
  function roundedBox(mesh,x,z,w,d,y,h,r,mat,bevel=.012){
    const radius=Math.min(r,w/3,d/3), edge=Math.min(unit(bevel),w/5,d/5), lift=Math.min(bevel,h*.24);
    const corners=(inset,level)=>{
      const ax=x+inset,az=z+inset,bx=x+w-inset,bz=z+d-inset,rr=Math.max(radius-inset,.002);
      const points=[];
      for(const [cx,cz,a] of [[ax+rr,az+rr,Math.PI],[bx-rr,az+rr,1.5*Math.PI],[bx-rr,bz-rr,0],[ax+rr,bz-rr,.5*Math.PI]])
        for(let i=0;i<=2;i++){const t=a+i*Math.PI/4;points.push([cx+Math.cos(t)*rr,level,cz+Math.sin(t)*rr]);}
      return points;
    };
    const rings=[corners(0,y),corners(0,y+h-lift),corners(edge,y+h)];
    for(let k=1;k<rings.length;k++)for(let i=0;i<rings[k].length;i++){
      const j=(i+1)%rings[k].length;
      quad(mesh,[rings[k-1][i],rings[k-1][j],rings[k][j],rings[k][i]],mat,
        Math.hypot(rings[k][i][0]-rings[k][j][0],rings[k][i][2]-rings[k][j][2])*scale,
        Math.max(.002,rings[k][i][1]-rings[k-1][i][1]),.79+.16*Math.cos(i/rings[k].length*Math.PI*2)+k*.063);
    }
    const top=rings.at(-1),center=[x+w/2,y+h,z+d/2];
    for(let i=0;i<top.length;i++){const a=top[i],b=top[(i+1)%top.length];
      const uv=[center,a,b,center].map(q=>[(q[0]-x)*scale,(q[2]-z)*scale]);
      quad(mesh,[center,a,b,center],mat,1,1,1.07,uv);
    }
  }
  function cafeCup(mesh,x,z,y,w=.055,h=.086,mat=bistro.cream){
    const r=unit(w);
    loft(mesh,x,z,[[r*.69,r*.69,y],[r*.92,r*.92,y+h-.008],[r,r,y+h]],mat,10);
    disc(mesh,x,z,r*.80,y+h+.001,["#49403b",-4],10);
    // Compact loop handle and saucer; geometry stays inside its tabletop.
    const handleX=x+r*.93;
    for(let i=0;i<6;i++){
      const a=i/6*2*Math.PI,b=(i+1)/6*2*Math.PI;
      const pt=(t,off)=>[handleX+Math.cos(t)*unit(.026+off),y+h*.53+Math.sin(t)*.036,z];
      quad(mesh,[pt(a,0),pt(b,0),pt(b,.009),pt(a,.009)],mat,.03,.03,.92);
    }
  }
  function chairLeg(mesh,x,z,dx,dz,mat){
    const a=unit(.016),b=unit(.011),cx=x+unit(dx),cz=z+unit(dz);
    const footX=cx+unit(dx*.15),footZ=cz+unit(dz*.18);
    for(let i=0;i<5;i++){
      const t=i/5*2*Math.PI,u=(i+1)/5*2*Math.PI;
      const pt=(angle,r,y,xx,zz)=>[xx+Math.cos(angle)*r,y,zz+Math.sin(angle)*r];
      quad(mesh,[pt(t,b,.018,footX,footZ),pt(u,b,.018,footX,footZ),pt(u,a,.445,cx,cz),pt(t,a,.445,cx,cz)],mat,.02,.43,.77+.20*Math.cos(t));
    }
  }
  function cafeChair(mesh,x,z,angle,mat,trade=false,compact=false){
    const start=mesh.length,rx=unit(trade?.195:.215),rz=unit(trade?.192:.215);
    for(const dx of [-.155,.155])for(const dz of [-.15,.15])chairLeg(mesh,x,z,dx,dz,trade?bistro.metal:bistro.dark);
    loft(mesh,x,z,[[rx*.91,rz*.9,.415],[rx,rz,.456],[rx*.91,rz*.90,.508]],mat,compact?10:14);
    const r=rx*1.03,rb=rx*.85;
    const panels=compact?8:12;
    for(let k=0;k<panels;k++){
      const a=Math.PI*.10+k*Math.PI*.80/panels,b=Math.PI*.10+(k+1)*Math.PI*.80/panels;
      const height=t=>.78+.12*Math.sin(t);
      const pt=(t,radius,y)=>[x+Math.cos(t)*radius,y,z-Math.sin(t)*radius];
      quad(mesh,[pt(a,r,.49),pt(b,r,.49),pt(b,r,height(b)),pt(a,r,height(a))],mat,.04,.45,.83+.14*Math.sin((a+b)/2));
      quad(mesh,[pt(a,rb,.49),pt(b,rb,.49),pt(b,rb,height(b)-.014),pt(a,rb,height(a)-.014)],mat,.04,.45,1.01);
      quad(mesh,[pt(a,r,height(a)),pt(b,r,height(b)),pt(b,rb,height(b)-.014),pt(a,rb,height(a)-.014)],mat,.04,.04,1.09);
    }
    rotateMesh(mesh,start,{x,z,angle});
  }
  function tableSetting(mesh,x,z,y,seed){
    const plate=unit(.079);
    roundShape(mesh,x,z,plate,plate,y,.012,bistro.cream,12);
    disc(mesh,x,z,plate*.74,y+.013,["#d7d0c4",-4],12);
    if(seed%2===0)cafeCup(mesh,x+unit(.14),z-unit(.055),y,.038,.071);
    // Folded neutral napkin and slender cutlery, no claims about real menu.
    box(mesh,x-unit(.135),z-unit(.04),unit(.048),unit(.087),y+.003,.007,["#ded6ca",-4]);
    box(mesh,x-unit(.149),z-unit(.04),unit(.006),unit(.09),y+.009,.006,bistro.metal);
  }
  function diningTable(mesh,p){
    const {x,z,w,d}=p,top=.74,leg=unit(.043);
    if(p.round){
      const rx=w/2,rz=d/2;
      loft(mesh,x,z,[[rx*.46,rz*.46,.015],[rx*.48,rz*.48,.045],[rx*.42,rz*.42,.065]],bistro.dark,16);
      loft(mesh,x,z,[[unit(.055),unit(.055),.065],[unit(.048),unit(.048),top]],bistro.dark,12);
      loft(mesh,x,z,[[rx*.98,rz*.98,top],[rx,rz,top+.035],[rx*.98,rz*.98,top+.064]],bistro.oak,24);
    }else{
      for(const dx of [-.36,.36])for(const dz of [-.36,.36])
        box(mesh,x+dx*w-leg/2,z+dz*d-leg/2,leg,leg,.016,top-.026,bistro.dark);
      roundedBox(mesh,x-w/2,z-d/2,w,d,top-.025,.025,unit(.025),bistro.oakEdge);
      roundedBox(mesh,x-w/2,z-d/2,w,d,top,.038,unit(.027),bistro.oak);
    }
    // A compact, neutral table setting; no menu/stock claims.
    const y=top+(p.round?.065:.04);
    cafeCup(mesh,x,z,y,.038,.075);
    box(mesh,x+unit(.075),z-unit(.059),unit(.077),unit(.087),y+.008,.005,bistro.cream);
  }
  function diningBench(mesh,p){
    const {x,z,w,d}=p,left=x-w/2,north=z-d/2;
    roundedBox(mesh,left,north,w,d,.06,.36,unit(.035),bistro.booth);
    roundedBox(mesh,left,north,w,d,.39,.09,unit(.035),bistro.red);
    const back=unit(.11),backZ=p.double?z-back/2:north;
    roundedBox(mesh,left,backZ,w,back,.45,.51,unit(.035),bistro.red);
    for(let i=1;i<Math.round(w*scale/.54);i++){
      const n=Math.max(2,Math.round(w*scale/.54));
      box(mesh,left+w*i/n-unit(.003),backZ+back-unit(.004),unit(.006),unit(.008),.49,.42,["#76323d",-5]);
    }
  }
  function barReturn(mesh,p){
    const {x,z,w,d}=p,left=x-w/2,north=z-d/2;
    roundedBox(mesh,left,north,w,d,.035,.86,unit(.018),bistro.case);
    roundedBox(mesh,left-unit(.014),north-unit(.014),w+unit(.028),d+unit(.028),.895,.075,unit(.024),bistro.oak);
    // Cabinet seams follow the long return of the actual footprint.
    for(let z0=north+unit(.14);z0<north+d-unit(.12);z0+=unit(.43))
      box(mesh,left+w-unit(.009),z0,unit(.010),unit(.014),.11,.65,bistro.trim);
  }
  function diningGroup(mesh,p){
    const {x,z,w}=p;
    const tableW=Math.min(w-unit(.16),unit(1.95)),tableD=unit(.78),top=.74,leg=unit(.047);
    for(const dx of [-.35,.35])for(const dz of [-.33,.33]){
      const lx=x+dx*tableW-leg/2,lz=z+dz*tableD-leg/2;
      roundedBox(mesh,lx,lz,leg,leg,.016,top-.036,unit(.01),bistro.dark,.005);
    }
    roundedBox(mesh,x-tableW/2,z-tableD/2,tableW,tableD,top-.034,.034,unit(.045),bistro.oakEdge);
    roundedBox(mesh,x-tableW/2,z-tableD/2,tableW,tableD,top,.038,unit(.047),bistro.oak);
    const count=tableW*scale>1.5?3:2;
    for(let i=0;i<count;i++){
      const cx=x+(i-(count-1)/2)*tableW/count;
      cafeChair(mesh,cx,z-tableD/2-unit(.22),0,i%3===2?bistro.gray:bistro.red);
      cafeChair(mesh,cx,z+tableD/2+unit(.22),180,i%3===0?bistro.gray:bistro.red);
      for(const side of [-1,1])if(i!==1||side===1)tableSetting(mesh,cx,z+side*tableD*.25,top+.039,i+(side===1?1:0));
    }
    roundShape(mesh,x,z,unit(.045),unit(.045),.779,.095,["#a7a096",-4],12);
    for(let j=0;j<3;j++)roundShape(mesh,x+unit((j-1)*.025),z,unit(.012),unit(.012),.87,.056,["#6d8760",-4],8);
  }
  function boothGroup(mesh,p){
    const {x,z,w,d}=p;
    const cx=x-unit(.16),rx=Math.min(w*.42,unit(.95)),rz=Math.min(d*.45,unit(1.05));
    const point=(t,off,y)=>[cx+Math.cos(t)*(rx-off),y,z+Math.sin(t)*(rz-off)];
    const arcStart=Math.PI*.47,arcLen=Math.PI*1.06,segments=20;
    const seatDepth=unit(.42),backDepth=unit(.11);
    for(let i=0;i<segments;i++){
      const a=arcStart+i/segments*arcLen,b=arcStart+(i+1)/segments*arcLen;
      const shell=bistro.booth,seat=bistro.red;
      quad(mesh,[point(a,0,.055),point(b,0,.055),point(b,0,.48),point(a,0,.48)],shell,.1,.4,.82);
      quad(mesh,[point(a,seatDepth,.055),point(b,seatDepth,.055),point(b,seatDepth,.43),point(a,seatDepth,.43)],shell,.1,.4,.90);
      quad(mesh,[point(a,0,.49),point(b,0,.49),point(b,seatDepth,.49),point(a,seatDepth,.49)],seat,.14,.4,1.01);
      quad(mesh,[point(a,seatDepth,.43),point(b,seatDepth,.43),point(b,seatDepth,.49),point(a,seatDepth,.49)],seat,.1,.06,.92);
      quad(mesh,[point(a,0,.49),point(b,0,.49),point(b,0,.97),point(a,0,.97)],shell,.1,.48,.75);
      quad(mesh,[point(a,backDepth,.49),point(b,backDepth,.49),point(b,backDepth,.97),point(a,backDepth,.97)],seat,.1,.48,.99);
      quad(mesh,[point(a,0,.97),point(b,0,.97),point(b,backDepth,.97),point(a,backDepth,.97)],seat,.1,.08,1.10);
      if(i%4===0){
        const c=a+.012;
        quad(mesh,[point(a,backDepth+.008,.54),point(c,backDepth+.008,.54),point(c,backDepth+.008,.93),point(a,backDepth+.008,.93)],["#79333e",-3],.02,.37,.85);
      }
    }
    for(const t of [arcStart,arcStart+arcLen]){
      quad(mesh,[point(t,0,.055),point(t,seatDepth,.055),point(t,seatDepth,.49),point(t,0,.49)],bistro.booth,.4,.43,.91);
      quad(mesh,[point(t,0,.49),point(t,backDepth,.49),point(t,backDepth,.97),point(t,0,.97)],bistro.red,.1,.48,.95);
    }
    const tx=x+unit(.16);
    loft(mesh,tx,z,[[unit(.25),unit(.25),.008],[unit(.25),unit(.25),.04],[unit(.20),unit(.20),.055]],bistro.dark,24);
    loft(mesh,tx,z,[[unit(.065),unit(.065),.055],[unit(.05),unit(.05),.72]],bistro.dark,16);
    loft(mesh,tx,z,[[unit(.39),unit(.39),.72],[unit(.42),unit(.42),.74],[unit(.414),unit(.414),.78]],bistro.oak,28);
    tableSetting(mesh,tx-unit(.12),z,.781,0);
    tableSetting(mesh,tx+unit(.12),z,.781,1);
  }
  function tradeTableDetail(mesh,x,z,w,d,y,wide,index){
    const along=wide?w:d,cross=wide?d:w;
    const item=(u,v,a,b,h,lift,mat,r=.016)=>{
      const px=x+(wide?(u-a/2)*along:(v-b/2)*cross);
      const pz=z+(wide?(v-b/2)*cross:(u-a/2)*along);
      // Tiny cards and thin mats need crisp edges, not hundreds of bevel triangles.
      const mw=wide?a*along:b*cross,md=wide?b*cross:a*along;
      if(h>.024&&Math.min(mw,md)*scale>.14)roundedBox(mesh,px,pz,mw,md,y+lift,h,unit(r),mat,.003);
      else box(mesh,px,pz,mw,md,y+lift,h,mat,h<.010&&lift>=.019?[mat[0],-7]:mat);
    };
    for(const u of [.25,.75]){
      // Empty dark mats with subtle turquoise border and open sample binder.
      item(u,.49,.40,.73,.007,0,["#26323a",-5]);
      item(u,.49,.377,.68,.007,.002,["#324750",-5]);
      item(u,.81,.35,.026,.008,.003,bistro.turquoise,.003);
      if((index+Math.round(u*4))%2===0){
        item(u,.49,.27,.54,.026,.010,["#20292e",-4]);
        for(const v of [.365,.615]){
          item(u,v,.23,.22,.006,.035,bistro.paper);
          for(const pos of [-.065,.065]){
            item(u+pos,v,.082,.14,.004,.042,["#aab9ae",-4]);
            item(u+pos,v,.056,.104,.003,.047,["#678f96",-4]);
          }
        }
        item(u,.49,.24,.018,.006,.040,["#65686b",-4]);
      }else{
        for(let j=0;j<3;j++){
          item(u+(j-1)*.085,.47,.063,.17,.008,.010,["#ded8c4",-4]);
          item(u+(j-1)*.085,.47,.047,.13,.004,.019,[[ "#a8a1c9",-4],["#a0c9bd",-4],["#c9a771",-4]][j]);
        }
        item(u,.68,.12,.19,.021,.010,["#31353c",-4]);
      }
    }
  }
  function counter(mesh,panes,p){
    const {x,z,w,d}=p,left=x-w/2,front=z+d/2;
    roundedBox(mesh,left,z-d/2,w,d,.035,.86,unit(.018),bistro.case);
    roundedBox(mesh,left-unit(.036),z-d/2-unit(.040),w+unit(.072),d+unit(.080),.895,.075,unit(.035),bistro.oak);
    for(let at=left+unit(.08);at<left+w-unit(.20);at+=unit(.48)){
      const span=Math.min(unit(.41),left+w-at-unit(.07));
      roundedBox(mesh,at,front-unit(.011),span,unit(.025),.15,.676,unit(.014),["#373d3e",-4],.005);
    }
    box(mesh,left+unit(.03),front-unit(.041),w-unit(.06),unit(.042),.047,.082,bistro.dark);
    box(mesh,left+unit(.04),front+unit(.016),w-unit(.08),unit(.012),.865,.012,["#c7af86",6]);
    for(const cx of [x+unit(.80),x+unit(1.15)]){
      roundShape(mesh,cx,z-unit(.045),unit(.055),unit(.055),.970,.025,bistro.dark,16);
      loft(mesh,cx,z-unit(.045),[[unit(.034),unit(.034),.995],[unit(.032),unit(.032),1.25]],bistro.metal,12);
      roundedBox(mesh,cx-unit(.04),z-unit(.14),unit(.08),unit(.14),1.221,.067,unit(.014),bistro.metal);
      roundShape(mesh,cx,z-unit(.12),unit(.015),unit(.015),1.285,.085,bistro.dark,10);
    }
    for(let j=0;j<4;j++)cafeCup(mesh,x-unit(.67)+unit(j*.145),z-unit(.08),.971,.042,.085);
    // Payment terminal is a generic piece of equipment, not a payment interaction.
    const px=x+unit(1.62),pz=z-unit(.09);
    roundedBox(mesh,px,pz,unit(.18),unit(.23),.97,.085,unit(.018),bistro.dark);
    box(mesh,px+unit(.022),pz+unit(.025),unit(.136),unit(.084),1.057,.008,["#7b9693",-4]);
    for(let i=0;i<3;i++)for(let j=0;j<3;j++)box(mesh,px+unit(.034+j*.04),pz+unit(.13+i*.027),unit(.025),unit(.015),1.058,.006,bistro.trim);
  }
  function glassCase(mesh,panes,p){
    const {x,z,w,d}=p,left=x-w/2,back=z-d/2;
    roundedBox(mesh,left,back,w,d,0,.91,unit(.018),bistro.case);
    roundedBox(mesh,left-unit(.014),back-unit(.014),w+unit(.028),d+unit(.028),.91,.067,unit(.019),bistro.oak);
    const y=.978,h=.42,metal=unit(.024),glass=bistro.glass;
    for(const dx of [0,w-metal])for(const dz of [0,d-metal])box(mesh,left+dx,back+dz,metal,metal,y,h,bistro.dark);
    for(const zEdge of [back,back+d])quad(panes,[[left,y,zEdge],[left+w,y,zEdge],[left+w,y+h,zEdge],[left,y+h,zEdge]],glass,w*scale,h);
    for(const xEdge of [left,left+w])quad(panes,[[xEdge,y,back],[xEdge,y,back+d],[xEdge,y+h,back+d],[xEdge,y+h,back]],glass,d*scale,h);
    flat(panes,left,back,w,d,y+h,glass);
    for(const shelf of [0,.205]){
      box(mesh,left+metal,back+metal,w-metal*2,d-metal*2,y+shelf+.009,.018,["#aebbbb",-2]);
      for(let j=0;j<4;j++){
        const xx=left+w*(.16+.22*j),zz=back+d*.45;
        // Generic porcelain displayware; decorative, no promised catering menu.
        roundShape(mesh,xx,zz,unit(.056),unit(.056),y+shelf+.028,.012,bistro.cream,12);
        loft(mesh,xx,zz,[[unit(.034),unit(.03),y+shelf+.041],[unit(.046),unit(.041),y+shelf+.064],[unit(.03),unit(.032),y+shelf+.085]],["#d0aa72",-4],12);
      }
    }
    for(const dz of [0,d-metal])box(mesh,left,back+dz,w,metal,y+h-.018,.023,bistro.trim);
  }
  function backbar(mesh,panes,p){
    const {x,z,w,d}=p,left=x-w/2,back=z-d/2;
    roundedBox(mesh,left,back,w,d,0,.91,unit(.018),bistro.case);
    roundedBox(mesh,left,back,w,d,.91,.05,unit(.015),bistro.trim);
    const rear=back+unit(.04),face=back+d-unit(.05);
    box(mesh,left,rear,w,unit(.024),.96,1.40,["#787f7e",-4]);
    const sections=Math.max(2,Math.round(w*scale/.92));
    for(let n=0;n<=sections;n++){
      const xx=left+n*w/sections-unit(.016);
      box(mesh,xx,back,unit(.034),d,.96,1.4,bistro.case);
    }
    for(const y of [1.32,1.76,2.13]){
      box(mesh,left,face-unit(.13),w,unit(.16),y,.038,bistro.trim);
      box(mesh,left+unit(.015),face-unit(.013),w-unit(.03),unit(.012),y-.015,.012,["#e6d9bb",6]);
      for(let n=0;n<sections;n++){
        const span=w/sections;
        for(let j=0;j<2;j++){
          const xx=left+(n+.30+.32*j)*span,zz=face-unit(.068);
          if(y<1.6){
            cafeCup(mesh,xx,zz,y+.04,.034,.055+(j%2)*.012);
            if((n+j)%3===0)cafeCup(mesh,xx,zz,y+.103,.032,.049);
          }else if((n+j)%3!==0){
            const r=unit(.035),bottom=y+.043;
            if(y>2){
              roundShape(mesh,xx,zz,r*.84,r*.84,bottom,.008,bistro.metal,10);
              roundShape(mesh,xx,zz,unit(.006),unit(.006),bottom+.008,.075,bistro.metal,8);
              loft(panes,xx,zz,[[r*.35,r*.35,bottom+.080],[r,r,bottom+.115],[r*.76,r*.76,bottom+.165]],bistro.glass,8,false);
            }else{
              loft(panes,xx,zz,[[r*.67,r*.67,bottom],[r*.96,r*.96,bottom+.012],[r*.90,r*.90,bottom+.10]],bistro.glass,8,false);
              disc(mesh,xx,zz,r*.69,bottom+.003,["#819092",-4],10);
            }
          }
        }
      }
    }
    box(mesh,left,back,w,d,2.36,.06,bistro.case);
    // Espresso machine, drip tray, group heads, knobs and cup rail.
    const mx=left+w-unit(.83),mz=face-unit(.17);
    roundedBox(mesh,mx,mz,unit(.58),unit(.29),.96,.43,unit(.025),bistro.case);
    roundedBox(mesh,mx+unit(.025),mz+unit(.265),unit(.53),unit(.029),1.23,.12,unit(.008),bistro.metal);
    box(mesh,mx+unit(.03),mz+unit(.225),unit(.51),unit(.13),.987,.028,bistro.metal);
    for(let i=0;i<2;i++){
      roundShape(mesh,mx+unit(.16+.25*i),mz+unit(.27),unit(.036),unit(.036),1.145,.065,bistro.metal,12);
      box(mesh,mx+unit(.16+.25*i),mz+unit(.27),unit(.03),unit(.10),1.165,.026,bistro.dark);
    }
    for(let i=0;i<3;i++)cafeCup(mesh,mx+unit(.09+.16*i),mz+unit(.10),1.39,.039,.065);
  }
  function bistroPlanter(mesh,p){
    const {x,z,w,d}=p,left=x-w/2,back=z-d/2;
    roundedBox(mesh,left,back,w,d,.015,.70,unit(.035),bistro.case);
    roundedBox(mesh,left-unit(.012),back-unit(.012),w+unit(.024),d+unit(.024),.715,.045,unit(.04),bistro.trim);
    box(mesh,left+unit(.035),back+unit(.035),w-unit(.07),d-unit(.07),.759,.008,["#4d3e32",-4]);
    for(let i=0;i<13;i++){
      const px=left+w*(.13+.74*((i*7)%13)/12),pz=back+d*(.18+.64*((i*5)%11)/10);
      const h=.29+.35*(i%5)/4,angle=i*2.399963,reach=unit(.12+.08*(i%3)),width=unit(.046+.032*(i%3));
      const dx=Math.cos(angle)*reach,dz=Math.sin(angle)*reach,sideX=-Math.sin(angle)*width,sideZ=Math.cos(angle)*width;
      const root=[px,.766,pz],middle=[px+dx*.44,.766+h*.60,pz+dz*.44],tip=[px+dx,.766+h,pz+dz];
      const a=[middle[0]+sideX,middle[1]-.035,middle[2]+sideZ],b=[middle[0]-sideX,middle[1]-.035,middle[2]-sideZ];
      const colours=[["#789356",-4],["#557746",-4],["#8ea66b",-4]];
      quad(mesh,[root,a,tip,middle],colours[i%3],.08,h,.95);
      quad(mesh,[root,middle,tip,b],colours[(i+1)%3],.08,h,1.04);
      // A secondary leaf at the stem gives the planter volume from either view.
      quad(mesh,[root,[px-dx*.4+sideX*.6,.86+h*.23,pz-dz*.4+sideZ*.6],[px-dx*.72,.80+h*.55,pz-dz*.72],[px-dx*.4-sideX*.6,.86+h*.23,pz-dz*.4-sideZ*.6]],colours[(i+2)%3],.08,h,.88);
    }
  }
  function bistroCeiling(mesh,room){
    const {x,z,w,d}=room,h=heightFor(room);
    // Visible trim and diffuser instead of floating dots on a white field.
    for(let px=x+unit(.72);px<x+w-unit(.40);px+=unit(2.1)){
      for(const row of [.24,.76]){
        const zz=z+d*row;
        disc(mesh,px,zz,unit(.085),h-.022,["#9b9b93",-4],16);
        disc(mesh,px,zz,unit(.061),h-.025,paint.light,16);
      }
    }
    if(room.id==="trade"||room.id==="food"){
      for(const side of [.10,.90]){
        box(mesh,x+unit(.09),z+d*side,w-unit(.18),unit(.049),h-.045,.034,["#9c9b92",-4]);
        box(mesh,x+unit(.13),z+d*side+unit(.010),w-unit(.26),unit(.029),h-.047,.009,paint.light);
      }
    }
    if(room.id==="food"){
      for(const prop of [{x:15.30,z:20.55},{x:17.25,z:21.55},{x:19.55,z:21.55},{x:21.85,z:21.55}]){
        const bottom=2.14;
        roundShape(mesh,prop.x,prop.z,unit(.065),unit(.065),h-.047,.045,bistro.dark,16);
        roundShape(mesh,prop.x,prop.z,unit(.009),unit(.009),bottom+.21,h-bottom-.21,bistro.case,8);
        loft(mesh,prop.x,prop.z,[[unit(.16),unit(.16),bottom],[unit(.15),unit(.15),bottom+.055],[unit(.10),unit(.10),bottom+.21]],bistro.dark,20);
        disc(mesh,prop.x,prop.z,unit(.145),bottom-.003,["#f2ce95",6],20);
      }
    }
  }
  // Event wayfinding mounted flush to already existing solid walls.
  // Never create additional obstacles, change doors, or place signs on glass.
  function zoneSigns(mesh,signs,space){
    const specs=[
      {id:"trade:right",pos:13.21,side:-1,title:0,width:2.55,height:1.03,y:1.51},
      {id:"trade:right",pos:15.22,side:-1,title:1,width:1.85,height:.73,y:1.63},
      {id:"food:left",pos:19.13,side:1,title:2,width:2.10,height:.82,y:1.60},
      {id:"food:right",pos:21.42,side:-1,title:3,width:1.35,height:.52,y:1.65},
      {id:"food:top",pos:19.5,side:1,title:2,width:1.70,height:.38,y:2.55},
      {id:"entrance:right",pos:11.9,side:-1,title:4,width:1.9,height:.8,y:1.6},
      {id:"foyer:top",pos:16.5,side:1,title:5,width:2.7,height:.92,y:2.54},
      {id:"exit:right",pos:14.8,side:-1,title:8,width:1.75,height:.65,y:1.75},
      {id:"hall-rear:bottom",pos:30.9,side:-1,title:6,width:2.2,height:.78,y:2.65},
      {id:"chill:left",pos:16.55,side:1,title:6,width:1.4,height:.62,y:1.75},
    ];
    for(const spec of specs){
      const wall=space.walls.find(w=>w.id===spec.id&&w.material!=="glass"&&!w.floor&&w.from<=spec.pos&&w.to>=spec.pos);
      if(!wall||wall.height<spec.y+spec.height+.035)continue;
      const span=Math.min(unit(spec.width),wall.to-wall.from-unit(.14));
      if(span<unit(.48))continue;
      const center=Math.max(wall.from+span/2+unit(.04),Math.min(wall.to-span/2-unit(.04),spec.pos));
      mountSign(mesh,signs,wall,center,span,spec.y,spec.height,spec.title,spec.side,unit(.087));
    }
    for(const [id,title,side] of [["exit-outside",8,-1],["trade-foyer",0,-1],["trade-food",2,-1],["trade-food",0,1],["festsaal-foyer-2",5,-1],["festsaal-foyer-4",5,-1],["chill-festsaal",6,-1]]){
      const door=space.partitions.find(p=>p.id===id);
      if(!door)continue;
      const head=door.head??2.12,height=Math.min(.38,door.height-head-.12);
      if(height<.20)continue;
      const width=Math.min(door.right-door.left,unit(1.55));
      mountSign(mesh,signs,door,(door.left+door.right)/2,width,head+.075,height,title,side,door.depth/2+unit(.016));
    }
  }
  function mountSign(mesh,signs,wall,center,span,y,height,title,side,offset){
    const l=center-span/2,r=center+span/2,at=wall.at+side*offset,face=at+side*.012;
    alongWall(mesh,{axis:wall.axis,at},l,r,y,height,unit(.025),bistro.dark);
    const reverse=wall.axis==="x"?side>0:side<0;
    const point=(n,h)=>wall.axis==="x"?[face,h,n]:[n,h,face];
    const a=reverse?r:l,b=reverse?l:r;
    const u=(title%4)*.25,v=Math.floor(title/4)*.25,margin=.002;
    quad(signs,[point(a,y),point(b,y),point(b,y+height),point(a,y+height)],
      ["#ffffff",-10],1,1,1,[[u+margin,v+.25-margin],[u+.25-margin,v+.25-margin],[u+.25-margin,v+margin],[u+margin,v+margin]]);
  }
  function signAtlas(logo=null){
    const c=document.createElement("canvas");c.width=2048;c.height=1024;const ctx=c.getContext("2d");
    const labels=[["TRADE AREA","TAUSCHEN · SAMMELN"],["LET'S TRADE","TRADING · CONNECTING"],["DRINKS & FOOD","RESTAURANT"],["PAUSE MACHEN","DRINKS & FOOD"],
      ["TAGESKASSE","TICKETS · CHECK-IN"],["CARDSHOW","FESTSAAL · HÄNDLER"],["CHILL AREA","TAUSCHEN · CONNECTING"],["NEW YEAR","CARDSHOW · 03.01.2027"],["AUSGANG","BIS ZUM NÄCHSTEN MAL"],["GARDEROBE","TRACACON"]];
    for(const [i,[title,subtitle]] of labels.entries()){
      const x=(i%4)*512,y=Math.floor(i/4)*256;
      const bg=ctx.createLinearGradient(x,y,x+512,y+256);bg.addColorStop(0,"#111721");bg.addColorStop(1,"#231728");
      ctx.fillStyle=bg;ctx.fillRect(x,y,512,256);
      ctx.save();ctx.beginPath();ctx.rect(x+12,y+12,488,232);ctx.clip();
      ctx.strokeStyle="#5ce5e91c";ctx.lineWidth=2;
      for(let j=0;j<5;j++){ctx.save();ctx.translate(x+420+j*28,y+125);ctx.rotate(-.53);ctx.strokeRect(-42,-73,84,146);ctx.restore();}
      ctx.restore();
      ctx.strokeStyle="#5ce5e9";ctx.lineWidth=7;ctx.strokeRect(x+12,y+12,488,232);
      if(logo?.naturalWidth&&logo.naturalHeight){
        const h=35,w=Math.min(170,h*logo.naturalWidth/logo.naturalHeight);
        ctx.drawImage(logo,x+35,y+21,w,h);
      }else{ctx.fillStyle="#5ce5e9";ctx.font="900 22px system-ui, sans-serif";ctx.fillText("TRACACON",x+35,y+55);}
      ctx.fillStyle="#fbf8f3";let size=52;ctx.font=`900 ${size}px system-ui, sans-serif`;
      while(ctx.measureText(title).width>442&&size>24){size--;ctx.font=`900 ${size}px system-ui, sans-serif`;}
      ctx.fillText(title,x+35,y+135);
      ctx.fillStyle="#f6c430";ctx.fillRect(x+35,y+158,442,5);
      ctx.fillStyle="#5ce5e9";ctx.font="800 22px system-ui, sans-serif";ctx.fillText(subtitle,x+35,y+209);
    }
    return c;
  }

  // Rectangular sweep: floor, dealer strips and ceiling each occupy precisely
  // one surface per coordinate. Shared boundaries meet, never overlap. Merge
  // neighboring cells to avoid expanding the mesh. UVs are in world metres.
  function surfaceRectangles(regions,zones,ceilingOnly=false){
    const strips=ceilingOnly?[]:zones.flatMap(zone=>[
      {...zone,tone:"dealer"},{...zone,z:zone.z+zone.d-.028,d:.028,tone:"dealer-edge"}]);
    const all=[...regions,...strips];
    const xs=[...new Set(all.flatMap(r=>[r.x,r.x+r.w]))].sort((a,b)=>a-b);
    const zs=[...new Set(all.flatMap(r=>[r.z,r.z+r.d]))].sort((a,b)=>a-b);
    const contains=(r,x,z)=>x>r.x-1e-8&&x<r.x+r.w+1e-8&&z>r.z-1e-8&&z<r.z+r.d+1e-8;
    const result=[],previous=new Map();
    for(let iz=1;iz<zs.length;iz++){
      const z=zs[iz-1],d=zs[iz]-z;if(d<1e-6)continue;
      const row=[];
      for(let ix=1;ix<xs.length;ix++){
        const x=xs[ix-1],w=xs[ix]-x;if(w<1e-6)continue;
        const cx=x+w/2,cz=z+d/2;
        const room=regions.find(r=>r.tone!=="plaza"&&contains(r,cx,cz))??(!ceilingOnly&&regions.find(r=>r.tone==="plaza"&&contains(r,cx,cz)));
        if(!room)continue;
        const zone=strips.findLast(r=>contains(r,cx,cz));
        const tone=zone?.tone??room.tone,y=ceilingOnly?heightFor(room):0;
        const last=row.at(-1);
        if(last&&last.tone===tone&&last.y===y&&Math.abs(last.x+last.w-x)<1e-6)last.w+=w;
        else row.push({x,z,w,d,tone,y});
      }
      const next=new Map();
      for(const r of row){
        const key=[r.x.toFixed(7),r.w.toFixed(7),r.tone,r.y].join("/");
        const old=previous.get(key);
        if(old&&Math.abs(old.z+old.d-r.z)<1e-6){old.d+=r.d;next.set(key,old);}
        else {result.push(r);next.set(key,r);}
      }
      previous.clear();for(const [k,v] of next)previous.set(k,v);
    }
    return result;
  }
  function worldFloor(mesh,cell,mat){
    const {x,z,w,d,y}=cell;
    const corners=[[x,y,z],[x+w,y,z],[x+w,y,z+d],[x,y,z+d]];
    quad(mesh,corners,mat,1,1,1,corners.map(([a,,b])=>[a*scale,b*scale]));
  }
  function buildWorld(space) {
    const {regions,props,stage,stageDeck,entryCurve,cloakroom,partitions,regionAt}=space;
    const mesh=[],panes=[],shade=[],signs=[],hospitalityMesh=[],hospitalityPanes=[];
    const contact=(x,z,w,d,y=.022)=>quad(shade,[[x-w/2,y,z-d/2],[x+w/2,y,z-d/2],[x+w/2,y,z+d/2],[x-w/2,y,z+d/2]],["#211e25",7]);
    const rooms={plaza:paint.plaza,festsaal:paint.parquet,food:["#a78e73",-6],trade:["#a9917b",-6],chill:["#8e8d84",1],dealer:["#535b5c",4],"dealer-edge":["#bcab80",-4]};
    for(const cell of surfaceRectangles(regions,space.dealerZones))worldFloor(mesh,cell,rooms[cell.tone]??paint.tile);
    for(const cell of surfaceRectangles(regions,[],true)){
      const restaurant=cell.tone==="food"||cell.tone==="trade";
      worldFloor(mesh,cell,restaurant?["#dedbd1",-4]:cell.tone==="festsaal"?paint.hallCeiling:paint.ceiling);
    }
    // Lighting fittings keep their actual room locations.
    for(const room of regions){
      if(room.tone==="plaza")continue;
      if(room.tone==="festsaal")hallLights(mesh,room);
      else if(room.tone==="food"||room.tone==="trade")bistroCeiling(mesh,room);
      else foyerCanopies(mesh,room);
    }

    outdoorView(mesh);
    // The restaurant windows look out towards the paved plaza.
    // Decorative beyond the existing collision boundary, not a walkable extension.
    flat(mesh,13,22.69,12.6,6.1,-.04,["#c5c6bf",1]);
    flat(mesh,13,28.82,12.6,2.5,-.05,["#a0ae75",0]);
    // Stylised background greenery at the far non-walkable edge. Not a new
    // building footprint or public area, and does not change the actual view route.
    for(const [xx,zz,hh,col] of [[13.4,29.9,3.8,"#819a79"],[17.1,30.5,4.7,"#849d7c"],[21.2,29.9,4.2,"#718b6d"],[25.1,30.5,4.8,"#90a483"]]){
      column(mesh,xx,zz,unit(.09),hh*.82,["#827769",-4]);
      for(const [dx,dz,dy,size] of [[-.23,.02,-.24,.40],[.24,.05,-.38,.36],[.01,-.12,.34,.48]])
        treeCrown(mesh,xx+dx,zz+dz,size,hh*.68+dy,1.35,[col,4]);
    }
    walls(mesh,panes,space.walls);
    zoneSigns(mesh,signs,space);
    roundedEntrance(mesh,panes,entryCurve);
    cloakroomRecess(mesh,cloakroom);
    interiorDoors(mesh,panes,partitions);
    flat(mesh,10.94,18.25,3.8,3.5,-.035,paint.plaza);
    entranceFacade(mesh,panes);
    frame(mesh,1.245,17.74,2.43,true,paint.frame);
    const bank=partitions.filter(door=>door.id.startsWith("festsaal-foyer-"));
    const recess=bank.at(-1);
    if(recess){
      // Ribbed folded divider captured from the stage; set into the hall-side wall.
      const begin=recess.from+.14,end=Math.min(recess.left-.13,begin+.65);
      for(let z=begin;z<end;z+=.052){
        box(mesh,recess.at+.039,z,.022,.031,.035,3.15,["#988474",0]);
      }
    }
    const tradeDoor=partitions.find(d=>d.id==="trade-foyer");
    if(tradeDoor){
      // The service counter is folded away on show day. Only the closed timber face remains.
      const at=tradeDoor.at-.039;
      const from=tradeDoor.right+.12,to=21.92;
      for(let x=from;x<to-.02;x+=.72){
        const w=Math.min(.718,to-x);
        box(mesh,x,at-.015,w,.035,0,2.61,["#965e3b",3]);
        box(mesh,x+w,at-.016,.008,.036,.035,2.57,["#70432f",3]);
      }
    }
    for(const doorX of [9.44,11.02,13.43,17.05,19.65]){
      box(mesh,doorX-unit(.52),2.545,unit(1.04),unit(.053),.035,2.22,["#795442",3]);
      box(mesh,doorX+unit(.34),2.575,unit(.11),unit(.06),1.01,.041,paint.frame);
    }
    const {x,z,w,d,h}=stageDeck;
    const stageStart=mesh.length,stageSignStart=signs.length;
    box(mesh,x,z,w,d,0,h,paint.stage);
    box(mesh,x,z+d-.024,w,.026,.008,h-.013,["#37333a",9]);
    box(mesh,x+.15,z+.016,w-.30,.05,h,2.65,["#24252b",9]);
    // Branded stage backdrop as a printed set piece, not an interactive overlay.
    const bannerWidth=Math.min(w*.53,unit(4.4));
    mountSign(mesh,signs,{axis:"z",at:z+.066},x+w/2,bannerWidth,h+.85,1.60,7,1,unit(.035));
    // Low-profile turquoise accent strips on the stage edge, kept above its solid face.
    for(const side of [.12,.78])box(mesh,x+w*side,z+d+.006,w*.10,unit(.025),h-.18,.032,["#5ce5e9",6]);
    for(const step of DasK.stageSteps(stageDeck)){
      box(mesh,step.x,step.z,step.w,step.d,0,step.h,paint.darkWood);
      flat(mesh,step.x+.013,step.z+.022,step.w-.026,step.d-.044,step.h+.012,["#706866",0]);
    }
    const shadeEdge=shade.length;
    contact(x+w/2,z+d+.05,w+.8,.55,.027);
    rotateMesh(shade,shadeEdge,stage);
    box(mesh,x+w/2-.14,z+.12,.28,.25,h,.83,paint.darkWood);
    box(mesh,x+w/2-.025,z+.21,.05,.05,h+.82,.18,paint.frame);
    rotateMesh(mesh,stageStart,stage);
    rotateMesh(signs,stageSignStart,stage);

    const mainMesh=mesh,mainPanes=panes;
    for(const p of props){
      const hospitality=Boolean(p.restaurant)||["trade","trade-chair","cafe-return","cafe-backbar","cafe-booth"].includes(p.kind)||regionAt(p.x,p.z)?.tone==="chill";
      const mesh=hospitality?hospitalityMesh:mainMesh,panes=hospitality?hospitalityPanes:mainPanes;
      const x=p.x-p.w/2,z=p.z-p.d/2;
      const start=mesh.length,glassStart=panes.length,propSignStart=signs.length;
      switch(p.kind){
        case "ticket":
          ticketDesk(mesh,signs,p);contact(p.x,p.z,p.w+.13,p.d+.13);break;
        case "booth": case "trade": case "counter":
          if(p.kind==="counter"&&p.restaurant)counter(mesh,panes,p);
          else cardTable(mesh,p,regionAt(p.x,p.z)?.tone==="festsaal");
          {
            const startShade=shade.length;
            contact(p.x,p.z+.05,p.w+.44,p.d+.35);
            rotateMesh(shade,startShade,p);
          }
          break;
        case "trade-chair": {
          cafeChair(mesh,p.x,p.z,0,["#31393d",-3],true,true);
          contact(p.x,p.z,p.w+.13,p.d+.13);
          break;
        }
        case "cafe-chair":
          cafeChair(mesh,p.x,p.z,0,Math.round(p.x*19+p.z*11)%4===0?bistro.gray:bistro.red,false,true);
          contact(p.x,p.z,p.w+.08,p.d+.08);
          break;
        case "cafe-table":
          diningTable(mesh,p);contact(p.x,p.z,p.w+.08,p.d+.08);
          break;
        case "cafe-bench":
          diningBench(mesh,p);contact(p.x,p.z,p.w+.08,p.d+.08);
          break;
        case "cafe-counter-return":
          barReturn(mesh,p);contact(p.x,p.z,p.w+.08,p.d+.08);
          break;
        case "cafe-return":
          glassCase(mesh,panes,p);contact(p.x,p.z,p.w+.10,p.d+.10);
          break;
        case "cafe-backbar":
          backbar(mesh,panes,p);contact(p.x,p.z,p.w+.08,p.d+.08);
          break;
        case "cafe-booth":
          boothGroup(mesh,p);contact(p.x,p.z,p.w+.08,p.d+.08);
          break;
        case "regie":
          box(mesh,x,z,p.w,p.d,0,p.height,["#43464b",0]);
          contact(p.x,p.z,p.w+.55,p.d+.47);
          break;
        case "sculpture":
          sculpture(mesh,p);
          break;
        case "column":
          column(mesh,p.x,p.z,p.w*.5,heightFor(regionAt(p.x,p.z)??{tone:"entry"}),paint.plaster);
          break;
        case "glass": {
          const overlaps=space.walls.filter(w=>w.axis==="x"&&w.material==="glass"&&Math.abs(w.at-p.x)<.11&&!w.floor)
            .map(w=>[Math.max(z,w.from),Math.min(z+p.d,w.to)]).filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);
          let start=z;
          for(const [a,b] of overlaps){if(a>start+.001)glassFront(mesh,panes,"x",p.x,start,a,p.height??ceiling.canopy);start=Math.max(start,b);}
          if(start<z+p.d-.001)glassFront(mesh,panes,"x",p.x,start,z+p.d,p.height??ceiling.canopy,false,false,paint.glass,false,.065);
          break;
        }
        case "seat":
          if(p.restaurant){
            if(p.restaurant==="booth")boothGroup(mesh,p);else diningGroup(mesh,p);
            contact(p.x,p.z,p.w+.08,p.d+.08);
            break;
          }
          if(regionAt(p.x,p.z)?.tone==="chill"){
            const mat=["#ab776b",-3],backmat=["#bd8d7f",-3],foot=unit(.055);
            for(const xx of [x+unit(.08),x+p.w-unit(.135)])for(const zz of [z+unit(.08),z+p.d-unit(.135)])
              box(mesh,xx,zz,foot,foot,.02,.10,bistro.dark);
            roundedBox(mesh,x,z,p.w,p.d,.10,.26,unit(.065),mat,.02);
            roundedBox(mesh,x+unit(.012),z+unit(.012),p.w-unit(.024),p.d-unit(.024),.36,.10,unit(.068),backmat,.023);
            // The backs face their respective external glass wall; the seats
            // open into the existing lounge aisle.
            if(p.w>p.d){
              roundedBox(mesh,x,z+p.d-.135,p.w,.135,.38,.35,unit(.05),mat,.025);
              for(const i of [1,2,3])box(mesh,x+p.w*i/4,z+unit(.022),unit(.007),p.d-.16,.461,.003,["#99665b",-3]);
            }else{
              roundedBox(mesh,x+p.w-.135,z,.135,p.d,.38,.35,unit(.05),mat,.025);
              for(const i of [1,2])box(mesh,x+unit(.022),z+p.d*i/3,p.w-.16,unit(.007),.461,.003,["#99665b",-3]);
            }
            contact(p.x,p.z,p.w+.09,p.d+.09);
          }else{
            box(mesh,x,z,p.w,p.d,0,.35,["#aa7366",4]);
            if(p.w>p.d)box(mesh,x,z,p.w,.135,.32,.32,["#ba8775",4]);
            else box(mesh,x,z,.135,p.d,.32,.32,["#ba8775",4]);
          }
          break;
        case "beanbag": {
          const rx=p.w*.45,rz=p.d*.43;
          loft(mesh,p.x,p.z,[[rx*.68,rz*.72,.015],[rx,rz,.12],[rx*.95,rz*.92,.29],[rx*.72,rz*.71,.39],[rx*.30,rz*.35,.43]],["#a783a9",-3],24);
          contact(p.x,p.z,p.w+.09,p.d+.09);
          break;
        }
        case "plant":
          if(p.restaurant){bistroPlanter(mesh,p);break;}
          column(mesh,p.x,p.z,p.w*.43,.33,["#ad795c",0]);
          for(const [dx,dz] of [[-.1,.1],[.09,.12],[.08,-.13],[-.11,-.06]]){
            box(mesh,p.x+unit(dx-.08),p.z+unit(dz-.08),unit(.16),unit(.16),.31,.25,["#779467",0]);
          }
          break;
        case "stairs":
          column(mesh,p.x,p.z,.09,2.82,paint.frame);
          for(let i=0;i<14;i++){
            const angle=i*.43;
            const y=.07+i*.16;
            const radial=(r,a,up)=>[p.x+r*Math.cos(a),y+up,p.z+r*Math.sin(a)];
            quad(mesh,[radial(.13,angle,0),radial(.97,angle,0),radial(.97,angle+.45,0),radial(.13,angle+.45,0)],paint.plaster,1,.4);
            quad(mesh,[radial(.97,angle,0),radial(.97,angle+.45,0),radial(.97,angle+.45,-.08),radial(.97,angle,-.08)],paint.frame,.4,.08);
          }
          break;
      }
      rotateMesh(mesh,start,p);
      rotateMesh(panes,glassStart,p);
      rotateMesh(signs,propSignStart,p);
    }
    return {mesh,panes,shade,signs,hospitalityMesh,hospitalityPanes};
  }

  const vertex = `
    attribute vec3 aPosition;
    attribute vec3 aColor;
    attribute vec2 aUv;
    attribute float aSurface;
    uniform vec3 uEye;
    uniform vec2 uTurn;
    uniform vec2 uTilt;
    uniform vec2 uLens;
    uniform mediump float uScale;
    uniform mediump float uLite;
    varying mediump vec3 vColor;
    varying highp vec2 vUv;
    varying mediump float vSurface;
    varying highp float vDepth;
    varying highp vec2 vPlan;
    varying highp float vY;

    void main() {
      vec3 delta = aPosition - uEye;
      float along = delta.x * uTurn.x - delta.z * uTurn.y;
      float depth = along * uTilt.y + delta.y * uTilt.x;
      float up = delta.y * uTilt.y - along * uTilt.x;
      float side = delta.x * uTurn.y + delta.z * uTurn.x;
      gl_Position = vec4(side * uLens.x, up * uLens.y, depth * 1.00231 - .30035, depth);
      vColor = aColor;
      vUv = aUv;
      vSurface = aSurface;
      vDepth = depth;
      vPlan = aPosition.xz / uScale;
      vY = aPosition.y;
    }
  `;
  const stableSurfaces = `
    // Pixel footprint filters procedural grain and joints, unlike the former
    // sharp per-fragment noise. Fallback uses a conservative distance filter.
    float footprint(vec2 uv) {
      #ifdef TOUR_DERIVATIVES
      vec2 s=fwidth(uv);return max(s.x,s.y);
      #else
      return max(.001,vDepth*.002);
      #endif
    }
    float detailAt(vec2 uv,float frequency){
      return 1.0-smoothstep(.22,.85,footprint(uv*frequency));
    }
    float filteredJoint(vec2 coord,float width){
      vec2 d=min(fract(coord),1.0-fract(coord));
      float px=footprint(coord);
      return (1.0-smoothstep(width,width+max(.012,px*.65),min(d.x,d.y)))
        *(1.0-smoothstep(.16,.62,px));
    }
    float smoothGrain(vec2 p){
      vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
      return mix(mix(grain(i),grain(i+vec2(1.,0.)),f.x),
        mix(grain(i+vec2(0.,1.)),grain(i+vec2(1.,1.)),f.x),f.y);
    }
    float oakPattern(vec2 uv){
      // Broad irregular grain plus very subtle fine detail. No striped moire.
      float broad=smoothGrain(vec2(uv.x*2.7,uv.y*.52));
      float fine=uLite>.5?.5:smoothGrain(vec2(uv.x*36.0,uv.y*1.25));
      return .96+.085*broad+.035*(fine-.5)*detailAt(vec2(uv.x,uv.y*.035),36.0);
    }
    float plankPattern(vec2 uv){
      float row=floor(uv.y/.145);
      float stagger=grain(vec2(row,21.0))*1.65;
      vec2 cell=vec2((uv.x+stagger)/1.17,uv.y/.145);
      float f=1.0-smoothstep(.18,.82,footprint(cell));
      float tone=mix(.5,grain(floor(cell)),f);
      return (.93+tone*.12-.095*filteredJoint(cell,.012))*oakPattern(uv.yx);
    }
    vec3 venueLight(vec3 colour){
      // Coherent soft daylight and warm ceiling bounce across all rooms.
      // Position-based: stable across camera movements and both quality modes.
      float hall=step(22.,vPlan.x)*step(vPlan.x,35.05)*step(vPlan.y,15.77)*step(0.,vPlan.y);
      float restaurant=step(14.20,vPlan.x)*step(vPlan.x,23.55)*step(18.,vPlan.y)*step(vPlan.y,22.70);
      float trade=step(14.20,vPlan.x)*step(vPlan.x,17.55)*step(10.98,vPlan.y)*step(vPlan.y,18.0);
      float chill=step(26.29,vPlan.x)*step(vPlan.x,29.56)*step(15.75,vPlan.y)*step(vPlan.y,20.26);
      float glassX=mix(35.0,32.5,step(8.5,vPlan.y));
      float glassD=mix((glassX-vPlan.x)*uScale,(22.65-vPlan.y)*uScale,restaurant);
      glassD=mix(glassD,(vPlan.x-14.25)*uScale,trade);
      glassD=mix(glassD,min(29.55-vPlan.x,20.25-vPlan.y)*uScale,chill);
      float window=(1.0-smoothstep(.15,8.5,max(0.,glassD)))*max(max(hall,restaurant),max(trade,chill));
      float ceilingHeight=mix(4.0,5.4,hall);ceilingHeight=mix(ceilingHeight,3.1,max(max(restaurant,trade),chill));
      float bounce=.94+.10*smoothstep(.0,ceilingHeight,vY);
      float foyer=step(0.,vPlan.x)*step(vPlan.x,22.)*step(2.5,vPlan.y)*step(vPlan.y,10.05);
      float lamp=pow(max(0.,cos(vPlan.x*1.6)),4.0)*foyer+pow(max(0.,cos(vPlan.x*1.25)),3.0)*hall;
      bounce+=.065*lamp*(1.0-smoothstep(.0,3.8,vY));
      #ifdef TOUR_DERIVATIVES
      vec3 pos=vec3(vPlan.x*uScale,vY,vPlan.y*uScale);
      vec3 n=cross(dFdx(pos),dFdy(pos));
      float nlen=length(n);if(nlen>.0000001){n/=nlen;bounce*=.94+.10*abs(n.y)+.045*abs(n.x);}
      #endif
      float base=1.0-smoothstep(.0,.45,max(vY,0.));
      // Ambient contact with wall bases. Broad gradients retain the
      // light paper-diorama look, while corners and edges have depth.
      float foodEdge=min(min(vPlan.x-14.25,23.5-vPlan.x),min(vPlan.y-18.,22.65-vPlan.y));
      float tradeEdge=min(min(vPlan.x-14.25,17.5-vPlan.x),min(vPlan.y-11.,16.75-vPlan.y));
      float chillEdge=min(min(vPlan.x-26.3,29.55-vPlan.x),min(vPlan.y-15.75,20.25-vPlan.y));
      float ao=restaurant*(1.0-smoothstep(.01,.48,foodEdge*uScale));
      ao=max(ao,trade*(1.0-smoothstep(.01,.33,tradeEdge*uScale)));
      ao=max(ao,chill*(1.0-smoothstep(.01,.36,chillEdge*uScale)));
      colour*=vec3(1.035,1.015,.985)*(bounce-.035*base-.14*ao*base);
      colour=mix(colour,colour*vec3(1.10,1.13,1.16)+vec3(.035,.045,.055),window*.68);
      // Broad soft shadows from the glazed frame; filtered before they become sub-pixel.
      float axis=mix(vPlan.y,vPlan.x,restaurant)*uScale;
      float bay=fract((axis+glassD*.44)/2.45);
      float sun=smoothstep(.04,.18,bay)*(1.0-smoothstep(.84,.97,bay));
      float floorLight=window*(1.0-smoothstep(.0,.13,abs(vY)))*sun;
      colour=mix(colour,colour*vec3(1.13,1.14,1.16)+vec3(.038,.044,.052),floorLight*.75);
      // Soft filmic shoulder without darkening UI sprites or illuminated signs.
      return clamp(colour/(1.0+max(colour-vec3(.80),vec3(0.0))*.42),0.0,1.0);
    }
  `;

  const fragment = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D uImage;
    uniform mediump float uScale;
    uniform mediump float uLite;
    varying mediump vec3 vColor;
    varying highp vec2 vUv;
    varying mediump float vSurface;
    varying highp float vDepth;
    varying highp vec2 vPlan;
    varying highp float vY;

    float grain(vec2 seed) {
      return fract(sin(dot(mod(seed, 260.0), vec2(12.9898, 41.233))) * 3137.51);
    }
    ${stableSurfaces}
    void main() {
      // Confirmed illustrations are the artwork, not a lit wall texture.
      if(vSurface > 13.5) {
        vec4 sprite=texture2D(uImage,vUv);
        // The opaque centre writes depth, so glass behind a person cannot
        // overlay their face or clothes. The final pass keeps soft alpha edges.
        if(sprite.a < (vSurface > 14.5 ? .80 : .025)) discard;
        gl_FragColor=sprite;
        return;
      }
      vec3 colour = vColor;
      float alpha = 1.0;
      float noise = uLite>.5?.5:smoothGrain(vUv*6.0);
      if(vSurface > 12.5) {
        vec4 sprite = texture2D(uImage, vUv);
        if(sprite.a < .105) discard;
        alpha = sprite.a;
      } else if(vSurface > 11.5) {
        float grainFade = detailAt(vUv,30.0);
        colour *= .98 + grainFade * (.025*noise);
      } else if(vSurface > 10.5) {
        colour = min(colour * vec3(1.035,1.015,1.025), vec3(.99));
      } else if(vSurface > 9.5) {
        vec4 mask = texture2D(uImage, vUv);
        if(mask.a < .14) discard;
        alpha = mask.a;
      } else if(vSurface > 8.5) {
        float folds = .88 + .13 * cos(vUv.x * 23.0)*detailAt(vUv,4.0);
        colour *= folds;
      } else if(vSurface > 7.5) {
        vec4 sprite = texture2D(uImage, vUv);
        if(sprite.a < .105) discard;
        colour = sprite.rgb * vec3(1.02, .99, .955) * (.93 + .07 * (1.0-vUv.y));
        alpha = sprite.a;
      } else if(vSurface > 6.5) {
        vec2 rim = abs(fract(vUv) * 2.0 - 1.0);
        alpha = (1.0 - smoothstep(.20, .98, rim.x)) * (1.0 - smoothstep(.12, .98, rim.y)) * .34;
      } else if(vSurface > 5.5) {
        colour = mix(colour, vec3(1.0, .98, .91), .70);
      } else if(vSurface > 4.5) {
        float shine = .5+.5*cos(vUv.x*.64+vUv.y*.54);
        colour *= .95 + shine*.05;
        alpha = .12 + .085*shine;
      } else if(vSurface > 3.5) {
        colour *= .97 + noise*.055;
      } else if(vSurface > 2.5) {
        vec2 board=vec2(vUv.x/.20,vUv.y/3.5);
        colour*=oakPattern(vUv)*(.94+.095*smoothGrain(vec2(floor(board.x),.25))-.065*filteredJoint(board,.012));
      } else if(vSurface > 1.5) {
        colour *= plankPattern(vUv);
      } else if(vSurface > .5) {
        vec2 tile=vUv/vec2(.72,.72);
        float tone=mix(.5,grain(floor(tile)),detailAt(tile,1.0));
        colour *= .95+.065*tone-.11*filteredJoint(tile,.013);
      } else {
        colour *= .99 + noise*.018;
      }
      float hall = step(22.0,vPlan.x)*step(vPlan.x,35.04)*step(vPlan.y,15.77)*step(0.0,vPlan.y);
      if(vSurface<4.5||(vSurface>8.5&&vSurface<9.5)||(vSurface>11.5&&vSurface<12.5))colour=venueLight(colour);
      float distanceFade = smoothstep(18.0, 98.0, vDepth) * mix(.27,.18,hall);
      gl_FragColor = vec4(mix(colour,mix(vec3(.52,.56,.58),vec3(.68,.70,.70),hall),distanceFade),alpha);
    }
  `;

  const materialFragment = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform sampler2D uImage;
    uniform mediump float uScale;
    uniform mediump float uLite;
    varying mediump vec3 vColor;
    varying highp vec2 vUv;
    varying mediump float vSurface;
    varying highp float vDepth;
    varying highp vec2 vPlan;
    varying highp float vY;

    float grain(vec2 seed) {
      return fract(sin(dot(mod(seed, 260.0), vec2(12.9898, 41.233))) * 3137.51);
    }
    ${stableSurfaces}
    void main() {
      // Dedicated hospitality path: existing hall, glass, sprites and shadows
      // retain their old shader. The sign atlas is an unlit printed graphic.
      if(vSurface < -.5){
        if(vSurface < -9.5){gl_FragColor=texture2D(uImage,vUv);return;}
        vec3 colour=vColor;
        float detail=detailAt(vUv,16.0)*(1.0-uLite*.65);
        if(vSurface < -6.5){
          // Original, abstract card illustration; no real product artwork or inventory promise.
          vec2 uv=clamp(vUv,0.,1.);
          vec2 e=min(uv,1.0-uv);
          float border=smoothstep(.055,.105,min(e.x,e.y));
          float art=step(.16,uv.x)*step(uv.x,.84)*step(.27,uv.y)*step(uv.y,.73);
          vec2 q=(uv-vec2(.5,.50))*vec2(1.0,1.5);
          float shape=1.0-smoothstep(.17,.24,length(q));
          float stripe=step(.17,uv.x)*step(uv.x,.77)*step(.13,uv.y)*step(uv.y,.17);
          float text=step(.17,uv.x)*step(uv.x,.66)*step(.82,uv.y)*step(uv.y,.85);
          colour=mix(vec3(.91,.88,.79),colour*.90+vec3(.09,.11,.14),border);
          colour=mix(colour,colour*.48+vec3(.03,.055,.075),art*.75);
          colour=mix(colour,vec3(.94,.88,.64),shape*art*.75);
          colour=mix(colour,colour*.48,stripe+text);
        }else if(vSurface < -5.5){
          colour*=plankPattern(vUv);
        }else if(vSurface < -4.5){
          colour*=.99+.025*smoothGrain(vUv*8.0)*detail;
        }else if(vSurface < -3.5){
          colour*=.995;
        }else if(vSurface < -2.5){
          colour*=.97+.026*smoothGrain(vUv*6.0)*detail;
        }else if(vSurface < -1.5){
          colour*=.92+.10*smoothstep(.18,.82,sin(vUv.x*5.7+vUv.y*4.0));
        }else{
          colour*=oakPattern(vUv);
        }
        colour=venueLight(colour);
        gl_FragColor=vec4(mix(colour,vec3(.52,.56,.58),smoothstep(18.0,98.0,vDepth)*.22),1.0);
        return;
      }
      gl_FragColor=vec4(vColor,1.0);
    }
  `;

  function program(gl,fragmentSource=fragment) {
    const shader=(type,source)=>{
      const result=gl.createShader(type);
      gl.shaderSource(result,source);
      gl.compileShader(result);
      if(!gl.getShaderParameter(result,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(result));
      return result;
    };
    const result=gl.createProgram();
    const derivatives=!!gl.getExtension("OES_standard_derivatives");
    const high=gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision>0;
    const precision=source=>high?source:source.replace(/varying highp/g,"varying mediump");
    const prefix=derivatives?"#extension GL_OES_standard_derivatives : enable\n#define TOUR_DERIVATIVES\n":"";
    const vert=shader(gl.VERTEX_SHADER,precision(vertex)), frag=shader(gl.FRAGMENT_SHADER,prefix+precision(fragmentSource));
    gl.attachShader(result,vert);
    gl.attachShader(result,frag);
    gl.linkProgram(result);
    gl.deleteShader(vert);
    gl.deleteShader(frag);
    if(!gl.getProgramParameter(result,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(result));
    return result;
  }

  function buildTrail(position,path,viewHeight) {
    const mesh=[];
    let from=position;
    for(const point of path){
      const length=distance(from,point);
      const dx=(point.x-from.x)/length,dz=(point.z-from.z)/length;
      for(let i=unit(.62);i<length;i+=unit(1.16)){
        const x=from.x+dx*i,z=from.z+dz*i,y=.035+viewHeight(x,z);
        const corners=[
          [x-dz*unit(.16),y,z+dx*unit(.16)],[x+dx*unit(.31),y,z+dz*unit(.31)],
          [x+dz*unit(.16),y,z-dx*unit(.16)],[x-dx*unit(.09),y,z-dz*unit(.09)],
        ];
        quad(mesh,corners,["#ffdb83",0]);
      }
      from=point;
    }
    return mesh;
  }

  function make(canvas,overlay,{space=DasK,editor=false}={}) {
    let gl,p,materialProgram;
    try {
      gl=canvas.getContext("webgl",{alpha:false,antialias:true});
      if(!gl)return null;
      p=program(gl);
      materialProgram=program(gl,materialFragment);
    } catch { return null; }
    const ink=overlay.getContext("2d");
    let available=true;
    canvas.addEventListener("webglcontextlost",event=>{event.preventDefault();available=false;});
    const pipeline=shader=>({
      shader,
      layout:[["aPosition",3,0],["aColor",3,3],["aUv",2,6],["aSurface",1,8]]
        .map(([name,size,offset])=>({location:gl.getAttribLocation(shader,name),size,offset:offset*4})).filter(a=>a.location>=0),
      uniforms:Object.fromEntries(["uEye","uTurn","uTilt","uLens","uImage","uScale","uLite"]
        .map(name=>[name,gl.getUniformLocation(shader,name)])),
    });
    const mainPipeline=pipeline(p),detailPipeline=pipeline(materialProgram);
    let activePipeline=mainPipeline;
    const world=gl.createBuffer(), windows=gl.createBuffer(), shadows=gl.createBuffer(),
      signBuffer=gl.createBuffer(), hospitalityBuffer=gl.createBuffer(), hospitalityWindows=gl.createBuffer(),
      materialBuffer=gl.createBuffer(), hospitalityMaterial=gl.createBuffer(),
      trail=gl.createBuffer(), spriteBuffer=gl.createBuffer();
    let trailKey, trailCount=0, camera=null, picks=[];
    const verticesPerFace=9;
    const upload=(buffer,mesh,usage)=>{
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,mesh instanceof Float32Array?mesh:new Float32Array(mesh),usage);
      return mesh.length/verticesPerFace;
    };
    let worldCount,windowsCount,shadowCount,signCount,hospitalityCount,hospitalityWindowCount,materialCount,hospitalityMaterialCount,eyeLift=null,camDist=null,lastRender=0;
    // Every triangle has a single material id. Separating the new opaque
    // hospitality surfaces avoids adding expensive branching to the old hall
    // and sprite shader. Total geometry remains the same, uploaded just once.
    function splitMaterials(mesh){
      const stride=verticesPerFace*3;
      let detailLength=0;
      for(let i=0;i<mesh.length;i+=stride)if(mesh[i+8]<-.5)detailLength+=stride;
      const normal=new Float32Array(mesh.length-detailLength),detail=new Float32Array(detailLength);
      let ni=0,di=0;
      for(let i=0;i<mesh.length;i+=stride){
        if(mesh[i+8]<-.5){for(let j=0;j<stride;j++)detail[di++]=mesh[i+j];}
        else {for(let j=0;j<stride;j++)normal[ni++]=mesh[i+j];}
      }
      return {normal,detail};
    }
    function setLayout(next){
      space=next;
      const {mesh,panes,shade,signs,hospitalityMesh,hospitalityPanes}=buildWorld(space);
      eyeLift=null;
      camDist=null;
      const whole=splitMaterials(mesh),local=splitMaterials(hospitalityMesh);
      worldCount=upload(world,whole.normal,gl.STATIC_DRAW);
      materialCount=upload(materialBuffer,whole.detail,gl.STATIC_DRAW);
      windowsCount=upload(windows,panes,gl.STATIC_DRAW);
      shadowCount=upload(shadows,shade,gl.STATIC_DRAW);
      signCount=upload(signBuffer,signs,gl.STATIC_DRAW);
      hospitalityCount=upload(hospitalityBuffer,local.normal,gl.STATIC_DRAW);
      hospitalityMaterialCount=upload(hospitalityMaterial,local.detail,gl.STATIC_DRAW);
      hospitalityWindowCount=upload(hospitalityWindows,hospitalityPanes,gl.STATIC_DRAW);
    }
    setLayout(space);
    const blank=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,blank);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    const signTexture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,signTexture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,signAtlas());
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    // Use the existing official wordmark; plain printed text is a safe
    // immediate fallback and requires no network dependency to play.
    const brandLogo=new Image();
    brandLogo.onload=()=>{
      if(!available)return;
      try{gl.bindTexture(gl.TEXTURE_2D,signTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,signAtlas(brandLogo));gl.generateMipmap(gl.TEXTURE_2D);}
      catch{/* The original text atlas remains available on older devices. */}
    };
    brandLogo.src="/tracacon-wortmarke.webp";
    function draw(buffer,count) {
      if(!count)return;
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      for(const {location,size,offset} of activePipeline.layout){
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location,size,gl.FLOAT,false,verticesPerFace*4,offset);
      }
      gl.drawArrays(gl.TRIANGLES,0,count);
    }
    function project(x,y,z) {
      const dx=(x-camera.x)*scale,dy=y-camera.y,dz=(z-camera.z)*scale;
      const along=dx*camera.sin-dz*camera.cos;
      const depth=along*camera.level+dy*camera.tilt;
      if(depth<.15)return null;
      const pX=(dx*camera.cos+dz*camera.sin)*camera.lensX/depth;
      const pY=(dy*camera.level-along*camera.tilt)*camera.lensY/depth;
      return {x:(1+pX)*camera.w/2,y:(1-pY)*camera.h/2,depth};
    }

    function externalWhiteMask(img){
      const canvas=document.createElement("canvas");
      canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
      const ctx=canvas.getContext("2d",{willReadFrequently:true});
      if(!ctx)return img;
      ctx.drawImage(img,0,0);
      const {width:w,height:h}=canvas, raw=ctx.getImageData(0,0,w,h), bytes=raw.data;
      const queued=new Uint8Array(w*h), todo=new Int32Array(w*h);
      let end=0;
      const visit=index=>{
        if(queued[index])return;
        queued[index]=1;
        const i=index*4,r=bytes[i],g=bytes[i+1],b=bytes[i+2];
        if(Math.min(r,g,b)<247||Math.max(r,g,b)-Math.min(r,g,b)>7)return;
        bytes[i+3]=0;todo[end++]=index;
      };
      for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x);}
      for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1);}
      for(let i=0;i<end;i++){
        const at=todo[i],x=at%w,y=Math.floor(at/w);
        if(x)visit(at-1);if(x+1<w)visit(at+1);if(y)visit(at-w);if(y+1<h)visit(at+w);
      }
      ctx.putImageData(raw,0,0);
      return canvas;
    }
    const illustrations=new WeakMap();
    // Rückseite der eigenen Figur: Gesicht und Details weichgezeichnet, Umriss und Farben bleiben, etwas dunkler.
    const rueckseiten=new WeakMap();
    function rueckSprite(img){
      if(rueckseiten.has(img))return rueckseiten.get(img);
      let out=null;
      try{
        const w=img.naturalWidth,h=img.naturalHeight,c=document.createElement("canvas");
        c.width=w;c.height=h;
        const g=c.getContext("2d"),small=document.createElement("canvas");
        small.width=5;small.height=Math.max(5,Math.round(5*h/w));
        const sg=small.getContext("2d");sg.imageSmoothingQuality="high";sg.drawImage(img,0,0,small.width,small.height);
        g.imageSmoothingEnabled=true;g.imageSmoothingQuality="high";
        g.drawImage(small,0,0,w,h);
        g.globalCompositeOperation="destination-in";g.drawImage(img,0,0,w,h);
        g.globalCompositeOperation="source-atop";g.fillStyle="rgba(10,6,20,.32)";g.fillRect(0,0,w,h);
        out=c;Object.defineProperties(c,{naturalWidth:{value:w},naturalHeight:{value:h}});
      }catch{out=null;}
      rueckseiten.set(img,out);
      return out;
    }
    function illustrationTexture(img){
      if(illustrations.has(img))return illustrations.get(img);
      const tex=gl.createTexture();
      try{
        gl.bindTexture(gl.TEXTURE_2D,tex);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img.dataset?.paperWhite==="1"?externalWhiteMask(img):img);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        illustrations.set(img,tex);
        return tex;
      }catch{
        gl.deleteTexture(tex);
        illustrations.set(img,null);
        return null;
      }
    }

    function safeBillboardBasis(a,halfSpan){
      let rx=camera.cos,rz=camera.sin,cx=a.x,cz=a.z;
      const edgeClear=(px,pz,bx,bz)=>{
        const lx=px-bx*halfSpan,lz=pz-bz*halfSpan;
        const rx2=px+bx*halfSpan,rz2=pz+bz*halfSpan;
        const origin={x:px,z:pz};
        return Boolean(
          space.regionAt(lx,lz)&&space.regionAt(rx2,rz2)&&
          !space.crossesWall(origin,{x:lx,z:lz})&&
          !space.crossesWall(origin,{x:rx2,z:rz2})
        );
      };
      if(edgeClear(cx,cz,rx,rz))return {cx,cz,rx,rz};
      if(typeof a.heading==="number"){
        const hx=Math.cos(a.heading),hz=Math.sin(a.heading);
        const sign=hx*rx+hz*rz>=0?1:-1;
        const tx=hx*sign,tz=hz*sign;
        for(const blend of [.45,.75,1]){
          const bx=rx*(1-blend)+tx*blend,bz=rz*(1-blend)+tz*blend;
          const len=Math.hypot(bx,bz);
          if(len>1e-4&&edgeClear(cx,cz,bx/len,bz/len))return {cx,cz,rx:bx/len,rz:bz/len};
        }
        rx=tx;rz=tz;
      }
      for(const shift of [.05,.10,.16]){
        for(const [nx,nz] of [[rx,rz],[-rx,-rz],[-rz,rx],[rz,-rx]]){
          const px=cx+nx*shift,pz=cz+nz*shift;
          if(edgeClear(px,pz,rx,rz))return {cx:px,cz:pz,rx,rz};
        }
      }
      return {cx,cz,rx,rz};
    }

    function paperAvatar(a,time,sprite,material=14){
      const y=viewHeight(a.x,a.z), height=1.68;
      const width=height*(sprite.naturalWidth/sprite.naturalHeight);
      const bob=a.moving?Math.abs(Math.sin(time/94))*.032:0;
      const halfSpan=unit(width/2);
      const {cx,cz,rx,rz}=safeBillboardBasis(a,halfSpan);
      // A 2D Legetrick cutout stays readable from every aisle, with no brown back
      // or thick profile, while aligning away from adjacent walls so it never clips into them.
      const at=(u,v)=>{
        const x=unit((u-.5)*width);
        return [cx+x*rx,y+(1-v)*height+bob,cz+x*rz];
      };
      const uv=[[0,1],[1,1],[1,0],[0,0]], mesh=[];
      quad(mesh,uv.map(([u,v])=>at(u,v)),["#ffffff",material],1,1,1,uv);
      return mesh;
    }
    function avatarShadow(shade,a,y){
      for(const [w,d,ox,oz] of [[.49,.34,.07,.029],[.28,.19,0,0]]){
        const u=unit(w),v=unit(d),px=a.x+unit(ox),pz=a.z+unit(oz);
        quad(shade,[[px-u,y+.022,pz-v],[px+u,y+.022,pz-v],
          [px+u,y+.022,pz+v],[px-u,y+.022,pz+v]],["#25192a",7]);
      }
    }
    const avatarBuffer=new Float32Array(400000);
    const avatarGpu=gl.createBuffer();
    let avatarGpuReady=false;
    let previousDetail=new Set();
    function appendSculpt(a,time,h,far,cursor){
      const yaw=a.heading??0,c=Math.cos(yaw),s=Math.sin(yaw);
      const phase=a.moving?Math.sin(time/94):0;
      const originX=a.x*scale,originZ=a.z*scale;
      const sculpt=TourAvatar.mesh(a.avatar,phase,a.actor==="dani",far);
      if(!TourAvatar.fitsVertexBuffer(avatarBuffer.length,cursor,sculpt.length))return cursor;
      for(let i=0;i<sculpt.length;i+=6){
        const u=sculpt[i],v=sculpt[i+2];
        avatarBuffer[cursor++]=originX+u*c-v*s;
        avatarBuffer[cursor++]=h+sculpt[i+1];
        avatarBuffer[cursor++]=originZ+u*s+v*c;
        avatarBuffer[cursor++]=sculpt[i+3];avatarBuffer[cursor++]=sculpt[i+4];avatarBuffer[cursor++]=sculpt[i+5];
        avatarBuffer[cursor++]=0;avatarBuffer[cursor++]=0;avatarBuffer[cursor++]=11;
      }
      return cursor;
    }
    let actorLabels=[],actorLabelGroups=new Set();
    function drawNameTag(a,tag){
      if(!tag||tag.depth<.75||tag.depth>10.2||!a.name)return;
      const group=a.actor?.startsWith("cartel-")?"cartel-de-cards":null;
      if(group&&actorLabelGroups.has(group))return;
      ink.font="bold 13px system-ui";ink.textAlign="center";ink.textBaseline="alphabetic";
      const wide=Math.min(camera.w-14,ink.measureText(a.name).width+14);
      const bounds={left:tag.x-wide/2-3,right:tag.x+wide/2+3,top:tag.y-18,bottom:tag.y+7};
      if(bounds.left<4||bounds.right>camera.w-4||bounds.top<48||bounds.bottom>camera.h-54||actorLabels.some(b=>bounds.left<b.right&&bounds.right>b.left&&bounds.top<b.bottom&&bounds.bottom>b.top))return;
      actorLabels.push(bounds);if(group)actorLabelGroups.add(group);
      ink.fillStyle="#23182ce8";ink.beginPath();ink.roundRect(tag.x-wide/2,tag.y-15,wide,19,6);ink.fill();
      ink.fillStyle="#fff5df";ink.fillText(a.name,tag.x,tag.y,wide-10);
    }
    function avatarLabel(a,h){
      if(a.flash>0){
        const glow=project(a.x,h+1.2,a.z);
        if(glow&&glow.depth>.5&&glow.depth<30){
          const r=Math.max(18,Math.min(150,260/glow.depth));
          const g=ink.createRadialGradient(glow.x,glow.y,0,glow.x,glow.y,r);
          g.addColorStop(0,"rgba(255,255,255,"+Math.min(1,a.flash)+")");
          g.addColorStop(.4,"rgba(255,248,214,"+(a.flash*.5)+")");
          g.addColorStop(1,"rgba(255,248,214,0)");
          ink.fillStyle=g;ink.fillRect(glow.x-r,glow.y-r,r*2,r*2);
        }
      }
      drawNameTag(a,a.name&&project(a.x,h+(a.picture||a.legetrick?1.86:TourAvatar.tagHeight(a.avatar,a.actor==="dani")),a.z));
    }
    function drawCharacters(state,time) {
      const queued=[];
      for(const [i,a] of (state.visitors??[]).entries()){
        const h=viewHeight(a.x,a.z),tag=project(a.x,h+.68,a.z);
        if(tag&&tag.depth>1&&tag.depth<35&&tag.x>-100&&tag.x<camera.w+100&&visibleFloor(state.position,a)){
          const key=a.offline?"stand:"+a.stand+":"+a.actor:a.id?"peer:"+a.id:"guest:"+i;
          queued.push({a,h,depth:tag.depth,clock:time,key});
        }
      }
      if(state.behind&&camera.third){
        const a={...state.position,avatar:state.avatar,picture:state.picture,heading:state.look.yaw,moving:state.moving,rueckansicht:true};
        queued.push({a,h:viewHeight(a.x,a.z),depth:0,clock:time,key:"local",local:true});
      }
      const actors=PaperStage.charactersAt(state,time).filter(a=>!a.visitor);
      for(const a of actors){
        if(a.actor!=="dani")continue;
        const h=viewHeight(a.x,a.z),spot=project(a.x,h+.9,a.z);
        if(spot&&spot.depth>.6&&spot.depth<48&&spot.x>-90&&spot.x<camera.w+90&&visibleFloor(state.position,a)){
          queued.push({a,h,depth:spot.depth,clock:state.daniClock??time,key:"dani",mascot:true});
        }
      }
      queued.sort((a,b)=>a.depth-b.depth);
      const shades=[], paper=[], sculpted=[];
      for(const entry of queued){
        const front=Staende.illustration(entry.a)??TourPicture.get(entry.a.picture);
        const sprite=front&&entry.a.rueckansicht?rueckSprite(front)??front:front,tex=sprite&&illustrationTexture(sprite);
        if(tex)paper.push({...entry,sprite,tex});
        else if(!entry.a.legetrick)sculpted.push(entry);
      }
      previousDetail=TourAvatar.detailSlots(sculpted,previousDetail);
      let cursor=0;
      for(const {a,h,clock,key} of sculpted){
        const far=!previousDetail.has(key);
        const count=appendSculpt(a,clock,h,far,cursor);
        if(count>cursor)avatarShadow(shades,a,h);
        cursor=count;
      }
      gl.bindTexture(gl.TEXTURE_2D,blank);
      if(shades.length){
        gl.enable(gl.BLEND);gl.depthMask(false);
        draw(spriteBuffer,upload(spriteBuffer,shades,gl.STREAM_DRAW));
        gl.depthMask(true);gl.disable(gl.BLEND);
      }
      if(cursor){
        gl.bindBuffer(gl.ARRAY_BUFFER,avatarGpu);
        if(!avatarGpuReady){gl.bufferData(gl.ARRAY_BUFFER,avatarBuffer.byteLength,gl.DYNAMIC_DRAW);avatarGpuReady=true;}
        gl.bufferSubData(gl.ARRAY_BUFFER,0,avatarBuffer.subarray(0,cursor));
        draw(avatarGpu,cursor/verticesPerFace);
      }
      if(paper.length){
        // Write depth for the strong alpha mask before drawing the soft edges.
        // Later glass remains visible only when it is actually in front.
        gl.colorMask(false,false,false,false);
        for(const {a,clock,sprite,tex} of paper){
          gl.bindTexture(gl.TEXTURE_2D,tex);
          draw(spriteBuffer,upload(spriteBuffer,paperAvatar(a,clock,sprite,15),gl.STREAM_DRAW));
        }
        gl.colorMask(true,true,true,true);
        const faces=paper.reverse().map(({a,clock,sprite,tex})=>({tex,mesh:paperAvatar(a,clock,sprite)}));
        gl.enable(gl.BLEND);gl.depthMask(false);
        for(const {tex,mesh} of faces){
          gl.bindTexture(gl.TEXTURE_2D,tex);
          draw(spriteBuffer,upload(spriteBuffer,mesh,gl.STREAM_DRAW));
        }
        gl.depthMask(true);gl.disable(gl.BLEND);
      }
      for(const {a,h} of queued)avatarLabel(a,h);
      const visible=actors
        .filter(a=>a.actor!=="dani")
        .map(actor=>({actor,center:project(actor.x,1.0,actor.z),sprite:Figuren.frame(actor.actor)}))
        .filter(({center,actor,sprite})=>sprite&&center&&center.depth>(actor.visitor?1.05:.54)&&center.depth<48
          &&center.x>-90&&center.x<camera.w+90&&visibleFloor(state.position,actor))
        .sort((a,b)=>b.center.depth-a.center.depth);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      for(const {actor,sprite} of visible){
        const {x,z}=actor;
        const height=actor.actor==="dani"?1.72:1.67;
        const y=viewHeight(x,z);
        const [sx,sy,sw,sh]=sprite.rect;
        const aspect=sw/sh;
        const width=unit(height*aspect);
        const motion=actor.moving;
        const pass=motion?Math.floor((state.daniClock??time)/82)%8:0;
        const bounced=motion?[0,.047,.072,.036,0,.052,.076,.031][pass]:0;
        const lean=motion?unit((pass<4?1:-1)*.067):0;
        // Face the aisle with a slight perspective tilt, not perfectly square to the screen.
        const theta=Math.atan2(camera.sin,camera.cos)+(actor.actor==="dani"?-.11:.14);
        const rx=Math.cos(theta), rz=Math.sin(theta);
        const direction=actor.heading??0;
        const flip=motion&&(-Math.sin(direction)*camera.cos+Math.cos(direction)*camera.sin)<0;
        const lo=(flip?sx+sw:sx)/sprite.image.naturalWidth;
        const hi=(flip?sx:sx+sw)/sprite.image.naturalWidth;
        const v0=sy/sprite.image.naturalHeight,v1=(sy+sh)/sprite.image.naturalHeight;
        const uv=[[lo,v1],[hi,v1],[hi,v0],[lo,v0]];
        const tex=illustrationTexture(sprite.image);
        if(!tex)continue;
        // A broad ambient shadow and a tighter one keep the shoes planted on the actual floor.
        gl.bindTexture(gl.TEXTURE_2D,blank);
        const shade=[];
        for(const [w,d,ox,oz] of [[.49,.33,.06,.025],[.29,.21,0,0]]){
          const u=unit(w),v=unit(d),px=x+unit(ox),pz=z+unit(oz);
          quad(shade,[[px-u,y+.031,pz-v],[px+u,y+.031,pz-v],
            [px+u,y+.031,pz+v],[px-u,y+.031,pz+v]],["#211920",7]);
        }
        draw(spriteBuffer,upload(spriteBuffer,shade,gl.STREAM_DRAW));
        const cutout=[];
        const layer=(shift,drop,ink)=>{
          const left=-width/2+shift,right=width/2+shift;
          const coords=(side,level)=>[x+rx*side,y+level+bounced-drop+.011,z+rz*side];
          quad(cutout,[coords(left,0),coords(right,0),coords(right+lean,height),coords(left+lean,height)],
            ink,1,1,1,uv);
        };
        // Offset the silhouette by less than two centimetres for a visible, warm cut edge.
        layer(unit(.016),.012,["#3b2724",10]);
        layer(unit(.0075),.004,["#b99775",10]);
        layer(0,0,["#fff5e4",8]);
        gl.bindTexture(gl.TEXTURE_2D,tex);
        draw(spriteBuffer,upload(spriteBuffer,cutout,gl.STREAM_DRAW));
        const tag=actor.visitor&&project(x,y+height+.18,z);
        if(tag&&DasK.clearLine(state.position,actor))drawNameTag(actor,tag);
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    function markers(state) {
      picks=[];
      const reserved=actorLabels.slice();
      if(state.position.x<22.5){
        const sign=project(22,2.38,5.67);
        if(sign&&sign.depth<19&&sign.x>70&&sign.x<camera.w-70&&sign.y>52&&sign.y<camera.h-40){
          const font=Math.min(22,Math.max(11,92/sign.depth));
          ink.font="780 "+font+"px system-ui";
          ink.textAlign="center";
          ink.textBaseline="middle";
          const width=ink.measureText("Festsaal").width+font*.7;
          ink.fillStyle="#444f52db";
          ink.fillRect(sign.x-width/2,sign.y-font*.71,width,font*1.42);
          reserved.push({left:sign.x-width/2-4,right:sign.x+width/2+4,top:sign.y-font*.71-4,bottom:sign.y+font*.71+4});
          ink.fillStyle="#f6f7ee";
          ink.fillText("Festsaal",sign.x,sign.y);
        }
      }
      for(const zone of space.dealerZones.filter(zone=>zone.sign)){
        const edge={x:zone.x+zone.w/2,z:zone.z+zone.d};
        if(distance(state.position,edge)*scale>10||!visibleFloor(state.position,edge))continue;
        const tag=project(edge.x,.98,edge.z);
        if(!tag||tag.x<85||tag.x>camera.w-85||tag.y<48||tag.y>camera.h-55)continue;
        ink.font="780 13px system-ui";ink.textAlign="center";ink.textBaseline="middle";
        const text="Nur für Händler",tw=ink.measureText(text).width+16;
        ink.fillStyle="#282e2cf0";ink.fillRect(tag.x-tw/2,tag.y-11,tw,22);
        reserved.push({left:tag.x-tw/2-4,right:tag.x+tw/2+4,top:tag.y-15,bottom:tag.y+15});
        ink.fillStyle="#fff0cb";ink.fillText(text,tag.x,tag.y);
      }
      const visible=[];
      // A dealer's cutout is a character in the scene, never the logo or a badge.
      // Keep projected faces unobscured, even while the dealer moves.
      for(const actor of state.visitors??[]){
        if(distance(state.position,actor)*scale>10.2||!visibleFloor(state.position,actor))continue;
        const face=project(actor.x,viewHeight(actor.x,actor.z)+(actor.picture||actor.legetrick?1.48:1.48*TourAvatar.heightScale(actor.avatar)),actor.z);
        if(!face||face.depth<.4)continue;
        const r=Math.max(14,Math.min(42,95/face.depth));
        const foot=project(actor.x,viewHeight(actor.x,actor.z)+.08,actor.z);
        reserved.push({left:face.x-r,right:face.x+r,top:face.y-r,bottom:foot?Math.max(face.y+r,foot.y):face.y+r});
      }
      for(const station of space.stations){
        const active=state.targets.includes(station.id), near=state.near===station.id;
        if(station.stand){
          for(const candidate of Staende.signCandidates(station,state.position,pos=>{
            const at=project(pos.x,1.30,pos.z);
            return at&&at.x>14&&at.x<camera.w-14&&at.y>58&&at.y<camera.h-65?at:null;
          },pos=>visibleFloor(state.position,pos),scale,active,near)){
            const {at,metres}=candidate;
            const radius=active&&candidate.primary?23:Math.min(23,Math.max(13,31-at.depth*1.95));
            const title=Staende.caption(station);
            ink.font="750 13px system-ui";
            const alternatives=[1.70,1.02,1.95].map(h=>project(candidate.pos.x,h,candidate.pos.z)).filter(Boolean);
            visible.push({...candidate,radius,alternatives,title:(active||near||metres<5.4)?{text:title,width:ink.measureText(title).width+18,height:23}:null});
          }
          continue;
        }
        const reach=distance(state.position,station)*scale;
        if(reach>(station.map===false&&!active?4.8:active?27:13.6)||!visibleFloor(state.position,station))continue;
        const at=project(station.x,1.9+viewHeight(station.x,station.z),station.z);
        if(!at)continue;
        const radius=active||near?17:12;
        ink.font="750 13px system-ui";
        visible.push({station,at,active,near,primary:true,metres:reach,radius,title:active||near||at.depth<5.2?{text:station.name,width:ink.measureText(station.name).width+14,height:23}:null});
      }
      for(const {station,at,active,near,radius,title,pos,primary,opacity=1} of Staende.layoutMarkers(visible,camera.w,camera.h,reserved)){
        const size=radius;
        picks.push({station:station.stand?Staende.tableStation(station,pos):station,x:at.x,y:at.y,r:radius+3,title});
        ink.save();ink.globalAlpha=opacity;
        if(station.stand)Staende.marker(ink,station,at.x,at.y,radius,(active||near)&&primary);
        else{
        ink.save();
        ink.translate(at.x,at.y);
        ink.rotate(Math.PI/4);
        ink.fillStyle=active?"#ffdb8d":near?"#eae5c3":station.tone==="rose"?"#f5a79a":"#8ae0cb";
        ink.strokeStyle="#233e37";
        ink.beginPath();
        ink.roundRect(-size*.62,-size*.62,size*1.24,size*1.24,3);
        ink.fill();
        ink.stroke();
        ink.restore();
        ink.textAlign="center";
        ink.textBaseline="middle";
        ink.font="850 "+(size+1)+"px system-ui";
        ink.fillStyle="#233e37";
        ink.fillText(station.symbol,at.x,at.y+.6);
        }
        if(title){
          ink.font="750 13px system-ui";ink.textAlign="center";ink.textBaseline="middle";
          const {x,y,width,height,text}=title;
          ink.beginPath();ink.roundRect(x-width/2,y-height/2,width,height,6);
          ink.fillStyle="#120d17f2";ink.fill();
          ink.strokeStyle=active?"#ffd47d":"#5ce5e9";ink.lineWidth=1;ink.stroke();
          ink.fillStyle="#fbf8f3";ink.fillText(text,x,y+.5,width-14);
        }
        ink.restore();
      }
    }

    const viewHeight=(x,z)=>space.surfaceHeight(x,z);
    function cameraRayDistance(origin,yaw,maxMetres){
      const stepM=.08;
      const dx=-Math.sin(yaw),dz=Math.cos(yaw);
      let safeM=0;
      for(let d=stepM;d<=maxMetres+1e-4;d+=stepM){
        const m=Math.min(d,maxMetres);
        const px=origin.x+dx*unit(m),pz=origin.z+dz*unit(m);
        if(!space.regionAt(px,pz)||space.crossesWall(origin,{x:px,z:pz}))break;
        const bx=origin.x+dx*unit(m+.22),bz=origin.z+dz*unit(m+.22);
        if(!space.regionAt(bx,bz)||space.crossesWall(origin,{x:bx,z:bz}))break;
        safeM=m;
      }
      return safeM;
    }
    function visibleFloor(from,target) {
      if(space.crossesWall(from,target))return false;
      const steps=Math.ceil(distance(from,target)/.32);
      for(let i=1;i<steps;i++){
        if(!space.regionAt(from.x+(target.x-from.x)*i/steps,from.z+(target.z-from.z)*i/steps))return false;
      }
      return true;
    }

    function render(state,time) {
      const w=overlay.clientWidth,h=overlay.clientHeight;
      if(!w||!h||!available)return;
      const cap=state.quality==="light"?1:2;
      const ratio=Math.min(devicePixelRatio||1,cap,Math.sqrt(2350000/(w*h)));
      const cw=Math.round(w*ratio),ch=Math.round(h*ratio);
      if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
      const overlayRatio=Math.min(devicePixelRatio||1,2);
      const ow=Math.round(w*overlayRatio),oh=Math.round(h*overlayRatio);
      if(overlay.width!==ow||overlay.height!==oh){overlay.width=ow;overlay.height=oh;}
      ink.setTransform(overlayRatio,0,0,overlayRatio,0,0);
      ink.clearRect(0,0,w,h);
      const elapsed=Math.max(0,Math.min(50,time-lastRender));
      lastRender=time;
      const yaw=state.look.yaw;
      const wantedDist=state.behind&&!editor?cameraRayDistance(state.position,yaw,2.35):0;
      if(camDist===null||reducedMotion||!state.behind||editor){
        camDist=wantedDist;
      }else{
        const rate=wantedDist<camDist?45:135;
        camDist=camDist+(wantedDist-camDist)*(1-Math.exp(-elapsed/rate));
      }
      const thirdBlend=Math.max(0,Math.min(1,(camDist-.65)/.95));
      const third=camDist>.72;
      const pitch=Math.max(-.85,Math.min(1.02,state.look.pitch-.16*thirdBlend));
      const aspect=w/h, zoom=1/Math.max(.57,.53/aspect);
      const bob=state.moving&&!reducedMotion?Math.sin(time/86)*.025:0;
      const x=state.position.x-Math.sin(yaw)*unit(camDist);
      const z=state.position.z+Math.cos(yaw)*unit(camDist);
      const footing=viewHeight(state.position.x,state.position.z);
      eyeLift=eyeLift===null||reducedMotion?footing:eyeLift+(footing-eyeLift)*(1-Math.exp(-elapsed/60));
      camera={x,z,y:1.62+.50*thirdBlend+eyeLift+bob,third,w,h,sin:Math.sin(yaw),cos:Math.cos(yaw),
        tilt:Math.sin(pitch),level:Math.cos(pitch),lensX:zoom/aspect,lensY:zoom};
      gl.viewport(0,0,cw,ch);
      gl.clearColor(.77,.85,.86,1);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      function activate(next){
        activePipeline=next;gl.useProgram(next.shader);
        const {uniforms}=next;
        gl.uniform3f(uniforms.uEye,x*scale,camera.y,z*scale);
        gl.uniform2f(uniforms.uTurn,camera.sin,camera.cos);
        gl.uniform2f(uniforms.uTilt,camera.tilt,camera.level);
        gl.uniform2f(uniforms.uLens,camera.lensX,camera.lensY);
        gl.uniform1i(uniforms.uImage,0);
        gl.uniform1f(uniforms.uScale,scale);
        if(uniforms.uLite!==null)gl.uniform1f(uniforms.uLite,state.quality==="light"?1:0);
      }
      activate(mainPipeline);
      gl.bindTexture(gl.TEXTURE_2D,blank);
      draw(world,worldCount);
      // Small props disappear only beyond generous adjacent-room sightlines.
      const closeHospitality=editor || (x>=14.25-unit(18)&&x<=29.55+unit(18)&&z>=10-unit(18)&&z<=22.65+unit(18));
      if(closeHospitality)draw(hospitalityBuffer,hospitalityCount);
      activate(detailPipeline);
      draw(materialBuffer,materialCount);
      if(closeHospitality)draw(hospitalityMaterial,hospitalityMaterialCount);
      gl.bindTexture(gl.TEXTURE_2D,signTexture);
      draw(signBuffer,signCount);
      activate(mainPipeline);
      gl.bindTexture(gl.TEXTURE_2D,blank);
      // Intentional soft decals and avatar edges need the original equality rule.
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      draw(shadows,shadowCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      if(state.path[0]!==trailKey){
        trailKey=state.path[0];
        trailCount=upload(trail,buildTrail(state.position,state.path,viewHeight),gl.DYNAMIC_DRAW);
      }
      if(state.path.length)draw(trail,trailCount);
      actorLabels=[];actorLabelGroups=new Set();
      if(!editor)drawCharacters(state,time);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.bindTexture(gl.TEXTURE_2D,blank);
      draw(windows,windowsCount);
      if(closeHospitality)draw(hospitalityWindows,hospitalityWindowCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      if(!editor)markers(state);
    }

    function pick(x,y) {
      if(!camera)return {};
      const mark=picks.filter(item=>Math.hypot(x-item.x,y-item.y)<=item.r||(item.title&&Math.abs(x-item.title.x)<=item.title.width/2&&Math.abs(y-item.title.y)<=item.title.height/2))
        .sort((a,b)=>Math.hypot(x-a.x,y-a.y)-Math.hypot(x-b.x,y-b.y))[0];
      if(mark)return {station:mark.station};
      const sideways=(2*x/camera.w-1)/camera.lensX;
      const up=(1-2*y/camera.h)/camera.lensY;
      const down=camera.tilt+up*camera.level;
      if(down>-.035)return {};
      const along=camera.level-up*camera.tilt;
      const levels=[space.stage.h,...new Set(DasK.stageSteps(space.stageDeck).map(step=>step.h)),0];
      for(const height of levels){
        const depth=(height-camera.y)/down;
        if(depth<.15||depth>32)continue;
        const point={
          x:camera.x+unit((along*camera.sin+sideways*camera.cos)*depth),
          z:camera.z+unit((-along*camera.cos+sideways*camera.sin)*depth),
        };
        if(Math.abs(viewHeight(point.x,point.z)-height)>.005)continue;
        if(distance(camera,point)*scale<29&&visibleFloor(camera,point))return {point};
      }
      return {};
    }
    return {render,pick,setLayout,isAvailable:()=>available};
  }

  return {make};
})();
