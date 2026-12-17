/* Perspective view of the same walkable DAS K floor plan. */
window.DasKRundgang = (() => {
  const { distance, metresPerUnit: scale, ceiling, objectPoint, wallHeight:heightFor } = DasK;
  const unit = metres => metres/scale;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const paint = {
    tile: ["#62686d",1], parquet: ["#bc946d",2], plaza: ["#b7b1a3",1],
    timber: ["#ac7855",3], darkWood: ["#95694e",3],
    plaster: ["#ddd8ce",0], glass: ["#dcebf5",5], frame: ["#556064",0],
    darkFrame: ["#2d3435",0], ceiling: ["#bdbeb9",0],
    panels: ["#b6b9b8",0], hallCeiling: ["#d4d7d4",0], concrete: ["#b7b7b1",0],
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

  function box(mesh, x, z, w, d, y, h, material) {
    const a=[x,y,z], b=[x+w,y,z], c=[x+w,y,z+d], e=[x,y,z+d];
    const top = ([px,py,pz]) => [px,py+h,pz];
    quad(mesh,[a,e,top(e),top(a)],material,d*scale,h,.78);
    quad(mesh,[b,c,top(c),top(b)],material,d*scale,h,.84);
    quad(mesh,[a,b,top(b),top(a)],material,w*scale,h,.9);
    quad(mesh,[e,c,top(c),top(e)],material,w*scale,h,.96);
    flat(mesh,x,z,w,d,y,material,.69);
    flat(mesh,x,z,w,d,y+h,material,1.08);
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
    post(-width/2,0,jamb,2.52);
    post(width/2-jamb,0,jamb,2.52);
    post(-width/2,2.35,width,.17);
  }

  function glassFront(mesh,panes,axis,coord,begin,end,height,tall=false,frosted=false,material=paint.glass) {
    const colour=tall?paint.darkFrame:paint.frame;
    const band=(start,len,y,h,thickness=.086)=> {
      const depth=unit(thickness);
      if(axis==="x")box(mesh,coord-depth/2,start,depth,len,y,h,colour);
      else box(mesh,start,coord-depth/2,len,depth,y,h,colour);
    };
    const face=(along,y)=>axis==="x"?[coord,y,along]:[along,y,coord];
    quad(panes,[face(begin,.11),face(end,.11),face(end,height-.11),face(begin,height-.11)],
      material,(end-begin)*scale,height);
    if(frosted)band(begin,end-begin,1.17,.047,.011);
    const count=Math.max(1,Math.ceil((end-begin)*scale/(tall?2.45:1.75)));
    const span=(end-begin)/count;
    band(begin,end-begin,0,.12,.13);
    band(begin,end-begin,height-.11,.11,.14);
    for (const y of tall?[.52,1.64,2.88,4.14]:[1.08,2.19]){
      if(y<height-.14)band(begin,end-begin,y,tall?.10:.047,tall?.13:.10);
    }
    const mullion=unit(tall?.13:.092);
    for(let i=0;i<=count;i++)band(begin+i*span-mullion/2,mullion,0,height,tall?.16:.11);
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

  function wallPaint({material,color}){
    const surface=material==="wood"?paint.timber:paint[material];
    return [color??surface[0],surface[1]];
  }

  function walls(mesh,panes,segments) {
    for(const wall of segments){
      const {axis,at,from,to,floor,height,tall,material}=wall;
      const surface=wallPaint(wall);
      if(material==="glass"&&!floor)glassFront(mesh,panes,axis,at,from,to,height,tall,false,surface);
      else {
        alongWall(material==="glass"?panes:mesh,wall,from,to,floor,height-floor,.052,surface);
        if(!floor&&material!=="glass"&&to-from>.11)
          alongWall(mesh,wall,from+.012,to-.012,.009,.085,.064,["#716c63",0]);
      }
    }
  }

  function interiorDoors(mesh,panes,partitions) {
    for(const door of partitions){
      const {axis,at,left,right,height,depth,finish,closed}=door;
      const glass=finish==="glass";
      const head=door.head??(glass?2.36:2.12);
      const jamb=unit(.055);
      const trim=door.flush?paint.darkWood:glass?paint.frame:paint.darkFrame;
      const surface=wallPaint(door);
      const wall=door.material==="glass"?paint.concrete:surface;
      for(const [from,to] of door.sides){
        if(door.material==="glass")glassFront(mesh,panes,axis,at,from,to,head,false,true,surface);
        else alongWall(mesh,door,from,to,0,head,depth,wall);
      }
      alongWall(mesh,door,door.from,door.to,head,height-head,depth,wall);
      for(const [from,to] of [[left-jamb,left],[right,right+jamb]]){
        alongWall(mesh,door,from,to,0,head,depth+unit(door.flush?.012:.032),trim);
      }
      alongWall(mesh,door,left-jamb,right+jamb,head,jamb*scale,depth+unit(door.flush?.014:.034),trim);
      const middle=(left+right)/2;
      if(door.sign||(glass&&!door.id.startsWith("entrance-foyer"))){
        const sign=unit(.17);
        alongWall(mesh,door,middle-sign,middle+sign,head+.13,.133,depth+unit(.044),["#39865c",0]);
        alongWall(mesh,door,middle-unit(.078),middle+unit(.078),head+.19,.020,depth+unit(.050),paint.light);
      }
      for(const leaf of door.leaves){
        const {x,z,w,d}=leaf;
        if(glass){
          const horizontal=w>d;
          glassFront(mesh,panes,horizontal?"z":"x",horizontal?z:x,
            horizontal?x-w/2:z-d/2,horizontal?x+w/2:z+d/2,head-.035);
        }else box(mesh,x-w/2,z-d/2,w,d,.027,head-.07,paint.darkWood);
        const horizontal=w>d;
        const hX=horizontal?x+door.opens*w*.28:x;
        const hZ=horizontal?z:z+door.opens*d*.28;
        box(mesh,hX-(horizontal?unit(.10):w*.8),hZ-(horizontal?d*.8:unit(.10)),
          horizontal?unit(.20):w*1.6,horizontal?d*1.6:unit(.20),.97,.047,paint.frame);
      }
      if(glass){
        if(closed){
          glassFront(mesh,panes,axis,at,left,right,head,false,true);
          const handle=unit(.19);
          alongWall(mesh,door,middle-handle,middle-unit(.05),1.01,.04,unit(.19),trim);
          alongWall(mesh,door,middle+unit(.05),middle+handle,1.01,.04,unit(.19),trim);
        }
        continue;
      }

    }
  }

  function roundedEntrance(mesh,panes,entryCurve) {
    const {x,z,arc}=entryCurve;
    const surface=wallPaint(entryCurve);
    for(let i=1;i<arc.length;i++){
      const a=arc[i-1],b=arc[i];
      const fan=[[x,z],a,b,b];
      const uv=fan.map(([px,pz])=>[(px-x)*scale,(pz-z)*scale]);
      for(const [level,material] of [[.0006,paint.tile],[ceiling.foyer+.0006,paint.ceiling]]){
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

  function cardTable(mesh,p,hall) {
    const t=boothColours[p.tint??(p.kind==="counter"?"gold":"mint")];
    const packs=["#e9c381","#b3d2c3","#d98b89","#b9a8d7"];
    const wide=p.w>=p.d, length=wide?p.w:p.d;
    const table=p.kind==="booth"||p.kind==="trade";
    const segments=p.tables??Math.max(1,Math.round(length/.96));
    for(let i=0;i<segments;i++){
      const slotW=wide?p.w/segments:p.w,slotD=wide?p.d:p.d/segments;
      const w=wide?Math.min(slotW-unit(.045),unit(1.95)):Math.min(slotW,unit(.76));
      const d=wide?Math.min(slotD,unit(.76)):Math.min(slotD-unit(.045),unit(1.95));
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
      if(p.kind!=="booth"||p.number==null)continue;
      // Plausible TCG displays, not a claim about what an individual vendor will sell.
      const display=(Math.round(p.x*11+p.z*7)+i)%4;
      const top=y+.036,panel=["#333b41",0],paper=["#dbdfdb",0];
      const surface=(along,cross,alongSize,crossSize,height,lift,material)=>{
        const fx=wide?w:d, fz=wide?d:w;
        const u=(along-alongSize/2)*fx,v=(cross-crossSize/2)*fz;
        box(mesh,x+(wide?u:v),z+(wide?v:u),wide?alongSize*fx:crossSize*fz,wide?crossSize*fz:alongSize*fx,top+lift,height,material);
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
      box(mesh,rail,z,frame,d,ceiling.festsaal-.18,.18,paint.darkFrame);
    }
    for(let rail=Math.ceil(z/grid)*grid;rail<z+d-frame;rail+=grid){
      box(mesh,x,rail,w,frame,ceiling.festsaal-.24,.24,paint.darkFrame);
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
    flat(mesh,35.04,-3,14,24,-.05,["#a0ae75",0]);
    flat(mesh,35.04,-3,1.55,24,-.035,["#cac6b6",1]);
    flat(mesh,32.51,8.52,3.0,12.9,-.05,["#aeb686",0]);
    flat(mesh,-7,-3,7,23,-.048,["#bfb7a5",1]);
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

  function buildWorld(space) {
    const {regions,props,stage,stageDeck,entryCurve,cloakroom,partitions,regionAt}=space;
    const mesh=[],panes=[],shade=[];
    const contact=(x,z,w,d,y=.022)=>quad(shade,[[x-w/2,y,z-d/2],[x+w/2,y,z-d/2],[x+w/2,y,z+d/2],[x-w/2,y,z+d/2]],["#211e25",7]);
    const rooms={plaza:paint.plaza,festsaal:paint.parquet,food:["#a89470",1]};
    for(const [i,room] of regions.entries()){
      const {x,z,w,d,tone}=room;
      flat(mesh,x,z,w,d,i*.0007,rooms[tone]??paint.tile);
      if(tone==="plaza")continue;
      const high=tone==="festsaal";
      flat(mesh,x,z,w,d,heightFor(room)+i*.0006,high?paint.hallCeiling:paint.ceiling);
      if(high)hallLights(mesh,room);
      else foyerCanopies(mesh,room);
    }
    for(const zone of space.dealerZones){
      const {x,z,w,d}=zone;
      flat(mesh,x,z,w,d,.008,["#5a5e5b",4]);
      flat(mesh,x,z+d-.028,w,.028,.010,["#d2ba7a",0]);
    }
    outdoorView(mesh);
    walls(mesh,panes,space.walls);
    roundedEntrance(mesh,panes,entryCurve);
    cloakroomRecess(mesh,cloakroom);
    interiorDoors(mesh,panes,partitions);
    flat(mesh,10.94,17,3.8,4.75,-.035,paint.plaza);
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
    const stageStart=mesh.length;
    box(mesh,x,z,w,d,0,h,paint.stage);
    box(mesh,x,z+d-.024,w,.026,.008,h-.013,["#37333a",9]);
    box(mesh,x+.15,z+.016,w-.30,.05,h,2.65,["#24252b",9]);
    for(const step of DasK.stageSteps(stageDeck)){
      box(mesh,step.x,step.z,step.w,step.d,0,step.h,paint.darkWood);
      flat(mesh,step.x+.013,step.z+.022,step.w-.026,step.d-.044,step.h+.0012,["#706866",0]);
    }
    const shadeEdge=shade.length;
    contact(x+w/2,z+d+.05,w+.8,.55,.027);
    rotateMesh(shade,shadeEdge,stage);
    box(mesh,x+w/2-.14,z+.12,.28,.25,h,.83,paint.darkWood);
    box(mesh,x+w/2-.025,z+.21,.05,.05,h+.82,.18,paint.frame);
    rotateMesh(mesh,stageStart,stage);

    for(const p of props){
      const x=p.x-p.w/2,z=p.z-p.d/2;
      const start=mesh.length,glassStart=panes.length;
      switch(p.kind){
        case "booth": case "trade": case "ticket": case "counter":
          cardTable(mesh,p,regionAt(p.x,p.z)?.tone==="festsaal");
          {
            const startShade=shade.length;
            contact(p.x,p.z+.05,p.w+.44,p.d+.35);
            rotateMesh(shade,startShade,p);
          }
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
        case "glass":
          glassFront(mesh,panes,"x",p.x,z,z+p.d,p.height??ceiling.canopy);
          break;
        case "seat":
          box(mesh,x,z,p.w,p.d,0,.35,["#aa7366",4]);
          if(p.w>p.d)box(mesh,x,z,p.w,.135,.32,.32,["#ba8775",4]);
          else box(mesh,x,z,.135,p.d,.32,.32,["#ba8775",4]);
          break;
        case "beanbag":
          box(mesh,x+.09,z+.12,p.w-.18,p.d-.24,0,.28,["#a17ba6",4]);
          box(mesh,x+.18,z+.19,p.w-.36,p.d-.38,.28,.09,["#ba91b9",4]);
          break;
        case "plant":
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
    }
    return {mesh,panes,shade};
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
    varying mediump vec3 vColor;
    varying mediump vec2 vUv;
    varying mediump float vSurface;
    varying mediump float vDepth;
    varying mediump vec2 vPlan;

    void main() {
      vec3 delta = aPosition - uEye;
      float along = delta.x * uTurn.x - delta.z * uTurn.y;
      float depth = along * uTilt.y + delta.y * uTilt.x;
      float up = delta.y * uTilt.y - along * uTilt.x;
      float side = delta.x * uTurn.y + delta.z * uTurn.x;
      gl_Position = vec4(side * uLens.x, up * uLens.y, depth * 1.00164 - .21618, depth);
      vColor = aColor;
      vUv = aUv;
      vSurface = aSurface;
      vDepth = depth;
      vPlan = aPosition.xz / uScale;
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
    varying mediump vec3 vColor;
    varying mediump vec2 vUv;
    varying mediump float vSurface;
    varying mediump float vDepth;
    varying mediump vec2 vPlan;

    float grain(vec2 seed) {
      return fract(sin(dot(mod(seed, 260.0), vec2(12.9898, 41.233))) * 3137.51);
    }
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
      float noise = grain(floor(vUv * 117.0));
      if(vSurface > 12.5) {
        vec4 sprite = texture2D(uImage, vUv);
        if(sprite.a < .105) discard;
        alpha = sprite.a;
      } else if(vSurface > 11.5) {
        float grainFade = 1.0-smoothstep(3.0,13.0,vDepth);
        colour *= .965 + grainFade * (.043*noise + .014*sin(vUv.x*94.0 + vUv.y*112.0));
      } else if(vSurface > 10.5) {
        colour = min(colour * vec3(1.035,1.015,1.025), vec3(.99));
      } else if(vSurface > 9.5) {
        vec4 mask = texture2D(uImage, vUv);
        if(mask.a < .14) discard;
        alpha = mask.a;
      } else if(vSurface > 8.5) {
        float folds = .88 + .18 * cos(vUv.x * 23.0) + .033 * cos(vUv.x * 48.0);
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
        float shine = smoothstep(.49,.53,fract(vUv.x*.56+vUv.y*.48));
        colour *= .91 + shine*.09;
        alpha = (vUv.y < .52 ? .36 : .13) + shine*.055;
      } else if(vSurface > 3.5) {
        colour *= .95 + noise*.10;
      } else if(vSurface > 2.5) {
        float board = floor(vUv.x / .19);
        float seam = fract(vUv.x / .19);
        float grainLine = sin(vUv.x * 238.0 + sin(vUv.y * 5.7 + board) * 1.7)
            * sin(vUv.y * 21.0 + board * .9);
        float textureFade = 1.0 - smoothstep(5.0, 25.0, vDepth);
        colour *= 0.94 + grain(vec2(board, 4.0)) * .14
          + (grainLine * .044 - .10 * (1.0 - smoothstep(.015,.09,seam))) * textureFade;
      } else if(vSurface > 1.5) {
        float row = floor(vUv.y / .105);
        float stagger = grain(vec2(row,21.0)) * 1.35;
        vec2 coord = vec2((vUv.x + stagger) / .86,vUv.y / .105);
        vec2 seam = min(fract(coord),1.0 - fract(coord));
        float textureFade = 1.0 - smoothstep(5.0, 23.0, vDepth);
        colour *= .94 + grain(floor(coord)) * (.10 + textureFade * .065)
          - (1.0-smoothstep(.008,.047,min(seam.x*3.0,seam.y))) * .14 * textureFade
          + sin(vUv.y * 716.0 + sin(vUv.x * 15.0) * 2.0) * .026 * textureFade;
        float glassEdge = mix(35.0, 32.5, step(8.5, vPlan.y));
        float distanceFromGlass = (glassEdge-vPlan.x)*uScale;
        float windowLight = 1.0-smoothstep(.2, 13.0, distanceFromGlass);
        float bay = smoothstep(.08,.20,fract((vPlan.y*uScale+distanceFromGlass*.42)/2.45));
        colour = mix(colour, colour*1.20+vec3(.065,.067,.053), windowLight*(.49+bay*.29));
      } else if(vSurface > .5) {
        vec2 tile = fract(vUv * 1.94);
        float seam = smoothstep(.004,.035,min(tile.x,tile.y));
        colour *= .80 + seam*.20 + grain(floor(vUv*1.94))*.074 + noise*.019;
      } else {
        colour *= .985 + noise*.034;
      }
      float hall = step(22.0,vPlan.x)*step(vPlan.x,35.04)*step(vPlan.y,15.77)*step(0.0,vPlan.y);
      if(vSurface < 4.5 || (vSurface > 8.5 && vSurface < 9.5)) {
        float sky = clamp((vPlan.x - 25.0) / 10.0, 0.0, 1.0) * hall;
        colour = mix(colour * vec3(1.065,1.018,.965),
          colour * vec3(1.14,1.18,1.22) + vec3(.027,.032,.049), sky);
        // Slight warm–cool separation instead of globally brightening the whole hall.
        colour = mix(colour * vec3(.97,.982,1.018),colour,smoothstep(.15,.55,colour.g));
      }
      float distanceFade = smoothstep(18.0, 98.0, vDepth) * mix(.27,.18,hall);
      gl_FragColor = vec4(mix(colour,mix(vec3(.52,.56,.58),vec3(.68,.70,.70),hall),distanceFade),alpha);
    }
  `;

  function program(gl) {
    const shader=(type,source)=>{
      const result=gl.createShader(type);
      gl.shaderSource(result,source);
      gl.compileShader(result);
      if(!gl.getShaderParameter(result,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(result));
      return result;
    };
    const result=gl.createProgram();
    const vert=shader(gl.VERTEX_SHADER,vertex), frag=shader(gl.FRAGMENT_SHADER,fragment);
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
    let gl,p;
    try {
      gl=canvas.getContext("webgl",{alpha:false,antialias:true});
      if(!gl)return null;
      p=program(gl);
    } catch { return null; }
    const ink=overlay.getContext("2d");
    let available=true;
    canvas.addEventListener("webglcontextlost",event=>{event.preventDefault();available=false;});
    const layout = [["aPosition",3,0],["aColor",3,3],["aUv",2,6],["aSurface",1,8]]
      .map(([name,size,offset])=>({location:gl.getAttribLocation(p,name),size,offset:offset*4}));
    const uniforms = Object.fromEntries(["uEye","uTurn","uTilt","uLens","uImage","uScale"]
      .map(name=>[name,gl.getUniformLocation(p,name)]));
    const world=gl.createBuffer(), windows=gl.createBuffer(), shadows=gl.createBuffer(), trail=gl.createBuffer(), spriteBuffer=gl.createBuffer();
    let trailKey, trailCount=0, camera=null, picks=[];
    const verticesPerFace=9;
    const upload=(buffer,mesh,usage)=>{
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,mesh instanceof Float32Array?mesh:new Float32Array(mesh),usage);
      return mesh.length/verticesPerFace;
    };
    let worldCount,windowsCount,shadowCount,eyeLift=null,camDist=null,lastRender=0;
    function setLayout(next){
      space=next;
      const {mesh,panes,shade}=buildWorld(space);
      eyeLift=null;
      camDist=null;
      worldCount=upload(world,mesh,gl.STATIC_DRAW);
      windowsCount=upload(windows,panes,gl.STATIC_DRAW);
      shadowCount=upload(shadows,shade,gl.STATIC_DRAW);
    }
    setLayout(space);
    const blank=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,blank);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    function draw(buffer,count) {
      if(!count)return;
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      for(const {location,size,offset} of layout){
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location,size,gl.FLOAT,false,verticesPerFace*4,offset);
      }
      gl.drawArrays(gl.TRIANGLES,0,count);
    }
    function project(x,y,z) {
      const dx=(x-camera.x)*scale,dy=y-camera.y,dz=(z-camera.z)*scale;
      const along=dx*camera.sin-dz*camera.cos;
      const depth=along*camera.level+dy*camera.tilt;
      if(depth<.09)return null;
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
      const tag=a.name&&project(a.x,h+1.86,a.z);
      if(tag&&tag.depth>.75&&tag.depth<19){
        ink.font="bold 13px system-ui";ink.textAlign="center";
        const wide=ink.measureText(a.name).width+14;
        ink.fillStyle="#23182ce8";ink.beginPath();ink.roundRect(tag.x-wide/2,tag.y-15,wide,19,6);ink.fill();
        ink.fillStyle="#fff5df";ink.fillText(a.name,tag.x,tag.y);
      }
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
      for(const {a,h} of [...queued].reverse())avatarLabel(a,h);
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
        if(tag&&DasK.clearLine(state.position,actor)){
          ink.font="bold 13px system-ui";
          ink.textAlign="center";
          const wide=ink.measureText(actor.name).width+14;
          ink.fillStyle="#1c1323";
          ink.fillRect(tag.x-wide/2,tag.y-15,wide,19);
          ink.fillStyle="#fff5df";
          ink.fillText(actor.name,tag.x,tag.y);
        }
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    function markers(state) {
      picks=[];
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
        ink.fillStyle="#fff0cb";ink.fillText(text,tag.x,tag.y);
      }
      const visible=[];
      for(const station of space.stations){
        const active=state.targets.includes(station.id), near=state.near===station.id;
        const reach=distance(state.position,station)*scale;
        if(reach>(station.map===false&&!active?4.8:active?27:station.stand?9.5:13.6))continue;
        if(!visibleFloor(state.position,station))continue;
        // Das Schild eines Händlerstands schwebt über dem Tisch, nicht über dem Besucherplatz davor.
        let at=station.stand?project(station.stand.sign.x,1.62,station.stand.sign.z)
          :project(station.x,1.9+viewHeight(station.x,station.z),station.z);
        if(!at||at.x<13||at.x>camera.w-13||at.y<58||at.y>camera.h-65)continue;
        if(station.stand){
          const nearFaces=(state.visitors??[])
            .filter(actor=>actor.stand===station.stand.number)
            .map(actor=>project(actor.x,viewHeight(actor.x,actor.z)+1.48,actor.z))
            .filter(face=>face&&Math.abs(face.y-at.y)<52&&Math.abs(face.x-at.x)<55);
          if(nearFaces.length){
            // The marker is interactive UI, not part of the drawing: move its
            // visual and hit area together instead of covering a dealer's face.
            const right=Math.max(...nearFaces.map(face=>face.x))+55;
            const left=Math.min(...nearFaces.map(face=>face.x))-55;
            if(right<camera.w-28)at={...at,x:right};
            else if(left>28)at={...at,x:left};
          }
        }
        visible.push({station,at,active,near});
      }
      visible.sort((a,b)=>Number(b.active||b.near)-Number(a.active||a.near)||a.at.depth-b.at.depth);
      for(const {station,at,active,near} of visible){
        if(picks.some(item=>Math.hypot(at.x-item.x,at.y-item.y)<26))continue;
        const size=active||near?17:12;
        const radius=station.stand?(active||near?24:at.depth<5.2?18:12):size;
        picks.push({station,x:at.x,y:at.y,r:radius+8});
        if(station.stand)Staende.marker(ink,station,at.x,at.y,radius,active||near);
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
        if(!station.stand&&(active||near||at.depth<5.2)){
          const label=station.name;
          ink.font="750 13px system-ui";
          const measure=ink.measureText(label).width+14;
          const x=Math.min(camera.w-measure/2-5,Math.max(measure/2+5,at.x));
          const y=at.y-radius-17;
          ink.beginPath();
          ink.roundRect(x-measure/2,y-10,measure,20,5);
          ink.fillStyle="#172a27f3";
          ink.fill();
          ink.fillStyle=active?"#ffe09e":"#fff7dd";
          ink.fillText(label,x,y+.5);
        }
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
      gl.depthFunc(gl.LEQUAL);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(p);
      gl.uniform3f(uniforms.uEye,x*scale,camera.y,z*scale);
      gl.uniform2f(uniforms.uTurn,camera.sin,camera.cos);
      gl.uniform2f(uniforms.uTilt,camera.tilt,camera.level);
      gl.uniform2f(uniforms.uLens,camera.lensX,camera.lensY);
      gl.uniform1i(uniforms.uImage,0);
      gl.uniform1f(uniforms.uScale,scale);
      gl.bindTexture(gl.TEXTURE_2D,blank);
      draw(world,worldCount);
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
      if(!editor)drawCharacters(state,time);
      gl.enable(gl.BLEND);
      gl.depthMask(false);
      gl.bindTexture(gl.TEXTURE_2D,blank);
      draw(windows,windowsCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      if(!editor)markers(state);
    }

    function pick(x,y) {
      if(!camera)return {};
      const mark=picks.filter(item=>Math.hypot(x-item.x,y-item.y)<=item.r)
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
        if(depth<.12||depth>32)continue;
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
