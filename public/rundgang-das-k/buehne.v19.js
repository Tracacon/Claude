/* Orthographic paper diorama. Ground coordinates and object heights share one projection. */
window.PaperStage = (() => {
  const { regions, props, stations, extent, tones, stageDeck, entryCurve,
    cloakroom, partitions, partitionPoint } = DasK;
  const entranceFloor=[[entryCurve.x,entryCurve.z],...entryCurve.arc];
  const basis = { xx: 39.15, xz: -29.7, yx: 12.15, yz: 22.005, h: 31 };
  const det = basis.xx*basis.yz - basis.xz*basis.yx;
  const bounds = { left: -709, right: 1442, top: -127, bottom: 862 };
  // The cutaway includes the building around the marked event paths.
  const shell = [
    {x: 0, z: -3.2, w: 22, d: 5.7},
    {x: 22, z: -2.35, w: 10, d: 4.85},
    {x: 2.5, z: 10.1, w: 8.5, d: 7.55},
    {x: 17.5, z: 10.03, w: 7.25, d: 7.97},
  ];
  const markerColours = { mint: "#75e9d3", rose: "#f7a498", gold: "#f1c676" };
  const cloth = {
    rose: ["#ca746e", "#8d514f", "#643c44"],
    violet: ["#9484ab", "#6a5a85", "#534963"],
    cyan: ["#52cbd4", "#32949b", "#216770"],
    mint: ["#84c5aa", "#4d887c", "#3b695e"],
    gold: ["#d9b677", "#a4834e", "#6c543a"],
  };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  let rotatingBooth = null;
  function project(x, z, h = 0) {
    if(rotatingBooth) [x,z]=DasK.objectPoint(rotatingBooth,x-rotatingBooth.x,z-rotatingBooth.z);
    return [x*basis.xx+z*basis.xz, x*basis.yx+z*basis.yz-h*basis.h];
  }
  function unproject(x, y) {
    return { x: (x*basis.yz-y*basis.xz)/det, z: (y*basis.xx-x*basis.yx)/det };
  }
  function regionCorners(x, z, w, d, h = 0) {
    return [[x,z],[x+w,z],[x+w,z+d],[x,z+d]].map(([px,pz])=>project(px,pz,h));
  }
  function trace(ctx, points) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i=1; i<points.length; i++) ctx.lineTo(...points[i]);
    ctx.closePath();
  }
  function polygon(ctx, points, fill, edge) {
    trace(ctx, points);
    ctx.fillStyle = fill;
    ctx.fill();
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = .65;
      ctx.stroke();
    }
  }
  function shape(ctx, points, fill, edge) {
    polygon(ctx, points.map(([x,z,h])=>project(x,z,h)), fill, edge);
  }
  function line(ctx, points, color, width = 1) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (let i=1;i<points.length;i++) ctx.lineTo(...points[i]);
    ctx.stroke();
  }
  function noise(x,z) {
    const n = Math.sin(x*2467.5+z*1932.7)*37685.3;
    return n-Math.floor(n);
  }

  const grain = document.createElement("canvas");
  grain.width = grain.height = 144;
  const g = grain.getContext("2d");
  const grains = g.createImageData(144,144);
  let seed = 193;
  for (let i=0;i<grains.data.length;i+=4) {
    seed = (1664525*seed+1013904223) >>> 0;
    const value = seed%256;
    grains.data[i] = grains.data[i+1] = grains.data[i+2] = value > 102 ? 255 : 0;
    grains.data[i+3] = 3+value%11;
  }
  g.putImageData(grains,0,0);

  const grainsByContext = new WeakMap();
  function paperGrain(ctx) {
    if (!grainsByContext.has(ctx)) grainsByContext.set(ctx,ctx.createPattern(grain,"repeat"));
    return grainsByContext.get(ctx);
  }

  function prism(ctx,x,z,w,d,h,colors,y = 0, textured = false) {
    const base=regionCorners(x,z,w,d,y);
    const top=regionCorners(x,z,w,d,y+h);
    polygon(ctx,[base[3],base[2],top[2],top[3]],colors[1],"#26373547");
    polygon(ctx,[base[1],base[2],top[2],top[1]],colors[2],"#26373547");
    polygon(ctx,top,colors[0],"#f5e4bd5c");
    if (textured) {
      ctx.fillStyle = paperGrain(ctx);
      ctx.fill();
    }
  }
  function ellipse(ctx,x,z,rx,ry,fill,h = 0) {
    const [sx,sy]=project(x,z,h);
    ctx.beginPath();
    ctx.ellipse(sx,sy,rx,ry,-.13,0,Math.PI*2);
    ctx.fillStyle=fill;
    ctx.fill();
  }
  function label(ctx, x, y, value, options = {}) {
    const {size=11, bg="#172a2cea", fg="#f7eed6", border="#afd4b25c", pad=6} = options;
    ctx.font = "800 "+size+"px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const w=ctx.measureText(value).width+pad*2;
    ctx.beginPath();
    ctx.roundRect(x-w/2,y-size*.8,w,size*1.6,4);
    ctx.fillStyle=bg;
    ctx.fill();
    ctx.strokeStyle=border;
    ctx.lineWidth=1;
    ctx.stroke();
    ctx.fillStyle=fg;
    ctx.fillText(value,x,y);
  }

  const floor = document.createElement("canvas");
  floor.width = bounds.right-bounds.left;
  floor.height = bounds.bottom-bounds.top;
  function paintFloor() {
    const ctx = floor.getContext("2d");
    ctx.translate(-bounds.left,-bounds.top);
    for (const {x,z,w,d} of shell) {
      prism(ctx,x,z,w,d,.18,["#485653","#3b4a49","#34413e"],-.2,true);
      polygon(ctx,regionCorners(x+.15,z+.15,w-.3,d-.3,-.015),"#445256","#a0ada329");
    }
    for (const {x,z,w,d,tone} of regions) {
      const floorTone=tone==="food"?"#a5825d":tone==="trade"?"#ae8b68":tones[tone];
      prism(ctx,x-.025,z-.025,w+.05,d+.05,.13,
        [floorTone,"#8c7c69","#635c50"],-.16);
    }
    polygon(ctx,entranceFloor.map(point=>project(...point)),tones.hall);
    const gridSize = .5;
    for (const {x,z,w,d,tone} of regions) {
      for (let px=x;px<x+w-.001;px+=gridSize) {
        for (let pz=z;pz<z+d-.001;pz+=gridSize) {
          const tileW = Math.min(gridSize,x+w-px);
          const tileD = Math.min(gridSize,z+d-pz);
          const points = regionCorners(px,pz,tileW,tileD);
          polygon(ctx,points,tone==="food"?"#a5825d":tone==="trade"?"#ae8b68":tones[tone]);
          ctx.fillStyle=noise(px,pz)>.55?"#ead8aa0f":"#172b360a";
          ctx.fill();
          ctx.strokeStyle="#182b354a";
          ctx.lineWidth=.55;
          ctx.stroke();
          if(tone==="festsaal"||tone==="food"||tone==="trade"){
            const lengthwise=tone==="festsaal"?(Math.round(px/gridSize)+Math.round(pz/gridSize))%2===0:false;
            for(let i=1;i<4;i++){
              const from=lengthwise?[px+tileW*i/4,pz]:[px,pz+tileD*i/4];
              const to=lengthwise?[from[0],pz+tileD]:[px+tileW,from[1]];
              line(ctx,[project(...from),project(...to)],"#49312266",.44);
            }
          }
        }
      }
    }
    ctx.save();
    ctx.beginPath();
    for(const {x,z,w,d} of regions){
      const [a,b,c,e]=regionCorners(x,z,w,d);
      ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineTo(...c); ctx.lineTo(...e); ctx.closePath();
    }
    ctx.fillStyle=paperGrain(ctx);
    ctx.fill();
    ctx.restore();
    for(const {x,z,w,d} of DasK.dealerZones){
      polygon(ctx,regionCorners(x,z,w,d,.012),"#4c5759","#c0c3b0");
    }
    for (const [start,end] of [[1.7,3.8],[5.3,8.2],[11.3,14.05],[16.65,17.92],[22.75,24.5],[27.15,30.9]]) {
      polygon(ctx,regionCorners(start,2.59,end-start,1.52,.005),"#f9c8781c");
    }
    for (const [x,z,dir,colour] of [[1.25,18.75,-1,"#60907e"],[1.24,15.3,-1,"#add8c5"],[1.24,14.55,-1,"#72d6bd"],[1.24,10.06,-1,"#8acbb4"],[12.36,13.55,1,"#e99784"],[12.36,14.38,1,"#dfa184"]]) {
      shape(ctx,[[x-.48,z-dir*.25,.015],[x,z+dir*.03,.015],[x+.48,z-dir*.25,.015],
        [x+.48,z+dir*.02,.015],[x,z+dir*.33,.015],[x-.48,z+dir*.02,.015]],colour,"#30434079");
    }
    for(let i=1;i<entryCurve.arc.length;i++){
      const a=entryCurve.arc[i-1],b=entryCurve.arc[i];
      shape(ctx,[[...a,0],[...b,0],[...b,.76],[...a,.76]],i%2?"#b1b1a4":"#adafa4");
    }
    line(ctx,entryCurve.arc.map(point=>project(...point,.76)),"#d4d0bb",1.3);
    const {x,z,w,d,h}=stageDeck;
    prism(ctx,x,z,w,d,h,["#bd8b69","#58463f","#67444a"],0,true);
    for(const step of DasK.stageSteps(stageDeck)){
      prism(ctx,step.x,step.z,step.w,step.d,step.h,["#a18c7e","#635047","#54443d"],0,true);
    }
    for(let edge=z+.17;edge<z+d;edge+=.34) {
      line(ctx,[project(x,edge,h+.002),project(x+w,edge,h+.002)],"#75544269",.85);
    }
  }
  paintFloor();

  const wood = ["#c49773","#95684f","#745441"];
  // Cutaway shells now come exclusively from the same structural segments
  // as the perspective renderer, not randomly guessed doors and windows.
  const walls = [];
  const wallKey=w=>[w.id,w.axis,w.at,w.floor,w.height,w.material,w.color??""].join("|");
  const mergedWalls=[];
  for(const w of [...DasK.walls].sort((a,b)=>wallKey(a).localeCompare(wallKey(b))||a.from-b.from)){
    const last=mergedWalls.at(-1);
    if(last&&wallKey(last)===wallKey(w)&&w.from<=last.to+1e-6)last.to=Math.max(last.to,w.to);
    else mergedWalls.push({...w});
  }
  function wallPiece(w,from,to,kind,height,depth=.065,extra={}){
    if(to-from<.001)return;
    const mid=(from+to)/2,[x,z]=partitionPoint(w,mid);
    walls.push({kind,x,z,w:w.axis==="x"?depth:to-from,d:w.axis==="x"?to-from:depth,height,
      bistro:/^(food|trade):/.test(w.id),wallColor:w.color,material:w.material,...extra});
  }
  for(const w of mergedWalls){
    // High cutaway back walls, low foreground edges; doors and openings
    // remain in their exact plan locations and do not obscure the floor.
    if(w.floor>0)continue;
    const kind=w.material==="glass"?"window":"timber";
    const height=kind==="window"?1.05:w.id.endsWith(":top")||w.id.endsWith(":left")?1.42:.82;
    wallPiece(w,w.from,w.to,kind,height);
  }
  for(const p of partitions){
    for(const [from,to] of p.sides)wallPiece(p,from,to,p.material==="glass"?"window":"timber",1.06,p.depth);
    // Portal legs are the only trim that remains in cutaway; never close an
    // open passage with a fake door slab.
    const jamb=Math.min(.026,(p.left-p.from)*.65,(p.to-p.right)*.65);
    wallPiece(p,p.left-jamb,p.left,"timber",1.24,p.depth+.012,{wallColor:"#554f4a",bistro:true});
    wallPiece(p,p.right,p.right+jamb,"timber",1.24,p.depth+.012,{wallColor:"#554f4a",bistro:true});
    if(p.closed)wallPiece(p,p.left,p.right,p.finish==="glass"?"window":"door",1.12,p.depth);
    for(const leaf of p.leaves)walls.push({kind:p.finish==="glass"?"window":"door",...leaf,height:1.12,material:p.material,wallColor:p.leafColor});
  }
  function splitBooth(prop) {
    if(prop.kind!=="booth"||prop.tables===1)return [prop];
    const alongX=prop.w>=prop.d;
    const length=alongX?prop.w:prop.d;
    const count=prop.tables??Math.max(1,Math.round(length/.96));
    const width=length/count;
    return Array.from({length:count},(_,i)=>{
      const offset=width*(i+.5)-length/2;
      const number=i===Math.floor(count/2)?prop.number:null;
      return alongX?{...prop,x:prop.x+offset,w:width-.035,number}:{...prop,z:prop.z+offset,d:width-.035,number};
    });
  }
  const scenery = props.flatMap(splitBooth).concat(walls, [
    {kind:"gate",x:1.24,z:17.76,w:2.46,d:.27},
    {kind:"lectern",x:stageDeck.x+stageDeck.w/2,z:stageDeck.z+.21,w:.30,d:.29},
    {kind:"cloakroom",x:cloakroom.x+cloakroom.w/2,z:cloakroom.z+cloakroom.d/2,w:cloakroom.w,d:cloakroom.d},
    {kind:"banner",name:"GARDEROBE",x:cloakroom.x+cloakroom.w/2,z:2.45,tint:"#dab875"},
    {kind:"banner",name:"WC",x:15.65,z:2.47,tint:"#9ac9cb"},
    {kind:"banner",name:"TRADE AREA",x:15.81,z:11.05,tint:"#5ce5e9"},
    {kind:"banner",name:"DRINKS & FOOD",x:19.8,z:20.81,tint:"#5ce5e9"},
    {kind:"banner",name:"CHILL AREA",x:28.2,z:20.38,tint:"#efb598"},
    {kind:"banner",name:"AUSGANG",x:12.4,z:16.87,tint:"#f0a68d"},
  ]);

  function drawPaperProp(ctx,p) {
    const {x,z,w,d,kind}=p;
    const left=x-w/2, north=z-d/2;
    switch (kind) {
      case "booth":
      case "ticket":
      case "trade":
      case "counter": {
        if(kind==="counter"&&p.restaurant){
          prism(ctx,left,north,w,d,.895,["#3b3d3f","#27292a","#202222"],0,true);
          prism(ctx,left-.026,north-.025,w+.052,d+.050,.075,["#bd8a56","#9a653d","#754e34"],.895,true);
          for(const dx of [.4,.56])prism(ctx,left+w*dx,north+d*.38,.035,.035,.25,["#b6b9b8","#777c7e","#515758"],.97);
          break;
        }
        const height=kind==="counter"?.84:.74;
        const tint=cloth[p.tint ?? (kind==="counter"?"gold":"mint")];
        polygon(ctx,regionCorners(left+.10,north+.085,w+.09,d+.1,.013),"#102a314b");
        if(kind==="booth"||kind==="trade"){
          const feet=["#899093","#535c5f","#383e41"];
          const wide=w>=d;
          for(const offset of [.20,.80]){
            const px=wide?left+w*offset:x;
            const pz=wide?z:north+d*offset;
            prism(ctx,px-.024,pz-.024,.048,.048,height-.047,feet);
            prism(ctx,px-(wide?.026:.145),pz-(wide?.145:.026),wide?.052:.29,wide?.29:.052,.035,feet);
          }
        }else prism(ctx,left+.06,north+.05,w-.12,d-.1,height-.10,tint);
        const deck=(kind==="booth"||kind==="trade")&&p.tint!=="cyan"?["#ece9e1","#aba99f","#928c81"]:tint;
        prism(ctx,left-.012,north-.018,w+.024,d+.036,.055,deck,height-.055,true);
        if(kind==="trade"){
          const wide=w>=d,span=wide?w:d,count=Math.max(2,Math.round(span/.42));
          for(let i=0;i<count;i++){
            const cx=wide?left+w*(i+.5)/count:x,cz=wide?z:north+d*(i+.5)/count;
            const mw=wide?w/count*.77:w*.72,md=wide?d*.72:d/count*.77;
            prism(ctx,cx-mw/2,cz-md/2,mw,md,.012,["#30464e","#21323b","#17282d"],height+.003,true);
            prism(ctx,cx-mw*.37,cz-md*.32,mw*.74,md*.04,.009,["#5ce5e9","#267e87","#114a52"],height+.018);
            for(const xx of [-.18,.18])prism(ctx,cx+mw*(xx-.14),cz-md*.16,mw*.28,md*.32,.014,["#d7e1dc","#758a82","#425852"],height+.020);
          }
          break;
        }
        if(p.number==null)break;
        const accent=globalThis.Staende?.accent(p.number);
        if(accent){
          const material=[accent,accent,accent],wide=w>=d;
          if(wide){prism(ctx,left,north,w,.010,.17,material,height-.225);prism(ctx,left,north+d-.010,w,.010,.17,material,height-.225);}
          else{prism(ctx,left,north,.010,d,.17,material,height-.225);prism(ctx,left+w-.010,north,.010,d,.17,material,height-.225);}
        }
        const length=Math.max(w,d);
        const num=Math.max(1,Math.floor(length/.44));
        for(let i=0;i<num;i++){
          const wide=w>=d;
          const px=wide?left+(i+.5)*w/num:x;
          const pz=wide?z:north+(i+.5)*d/num;
          const hue = ["#ebca81","#c4e6d5","#f3ada7","#d8cde4"][Math.floor(noise(px,pz)*4)];
          const packW=Math.min(w*.53,.23), packD=Math.min(d*.53,.26);
          prism(ctx,px-packW/2,pz-packD/2,packW,packD,.035,[hue,"#6e7569","#4d5d58"],height+.003);
          if(noise(pz,px)>.63) {
            prism(ctx,px-packW*.35,pz+.05,packW*.75,packD*.35,.14,["#f5e6bf","#394948","#5a6658"],height+.01);
          }
        }
        if(p.number&&p.labelNumber!==false) {
          const [sx,sy]=project(x,z+d*.33,height+.018);
          label(ctx,sx,sy,String(globalThis.StandNr?globalThis.StandNr.label(p.number):p.number),{size:7,pad:2,bg:"#eee4cb",fg:"#24302c",border:"#526358"});
        }
        break;
      }
      case "trade-chair":
      case "cafe-chair": {
        const dark=kind==="trade-chair"?["#33383b","#23292c","#1a2023"]:["#a74b55","#7c343e","#572c33"];
        for(const dx of [-.08,.08])for(const dz of [-.08,.08])
          prism(ctx,x+dx-.009,z+dz-.009,.018,.018,.43,["#bdc0c2","#8a969a","#677278"]);
        prism(ctx,x-.105,z-.105,.21,.21,.045,dark,.43,true);
        const angle=((p.angle??0)+360)%360;
        if(angle>=45&&angle<135)prism(ctx,x+.08,z-.105,.025,.21,.38,dark,.475,true);
        else if(angle>=225&&angle<315)prism(ctx,x-.105,z-.105,.025,.21,.38,dark,.475,true);
        else prism(ctx,x-.105,z+(angle>=135&&angle<225?.08:-.105),.21,.025,.38,dark,.475,true);
        break;
      }
      case "cafe-table": {
        const oak=["#b8824f","#98683d","#805333"];
        if(p.round){
          prism(ctx,x-.035,z-.035,.07,.07,.74,["#515758","#353b3c","#282e30"]);
          polygon(ctx,Array.from({length:24},(_,i)=>project(x+Math.cos(i*Math.PI/12)*w/2,z+Math.sin(i*Math.PI/12)*d/2,.78)),oak[0],oak[2]);
        }else{
          for(const dx of [-.35,.35])for(const dz of [-.35,.35])prism(ctx,x+w*dx-.012,z+d*dz-.012,.024,.024,.74,["#515758","#353b3c","#282e30"]);
          prism(ctx,left,north,w,d,.048,oak,.74,true);
        }
        ellipse(ctx,x,z,3,1.6,"#efebe4",.79);
        break;
      }
      case "cafe-bench": {
        const red=["#a74b55","#7c343e","#572c33"];
        prism(ctx,left,north,w,d,.43,red,0,true);
        prism(ctx,left,p.double?z-.025:north,w,.05,.44,red,.43,true);
        break;
      }
      case "cafe-counter-return":
        prism(ctx,left,north,w,d,.895,["#3b3d3f","#27292a","#202222"],0,true);
        prism(ctx,left-.018,north-.018,w+.036,d+.036,.075,["#bd8a56","#9a653d","#754e34"],.895,true);
        break;
      case "door":
      case "timber":
      case "window": {
        const height=p.height;
        const colors=p.wallColor||p.bistro?(kind==="window"?["#c1d9df","#354c57","#273439"]:[p.wallColor??"#dedad3",p.wallColor??"#b9b3a8","#714c4c"]):kind==="window"?["#b5ced3","#567782","#394e56"]:p.material==="concrete"||p.material==="plaster"?["#d2d3cb","#a8aca5","#7d8886"]:wood;
        prism(ctx,left,north,w,d,height,colors,0,true);
        const isHorizontal=w>d;
        if(kind==="window") {
          const slats=Math.max(1,Math.round((isHorizontal?w:d)/.62));
          for(let i=0;i<=slats;i++) {
            const px=isHorizontal?left+w*i/slats:x+w*.53;
            const pz=isHorizontal?z+d*.53:north+d*i/slats;
            line(ctx,[project(px,pz,.035),project(px,pz,height)],"#c3b898",1.9);
          }
          const h=height*.38;
          if(isHorizontal) {
            line(ctx,[project(left,z+d*.53,h),project(left+w,z+d*.53,h)],"#b6b495",1.3);
            shape(ctx,[[left,z+d*.56,height*.66],[left+w,z+d*.56,height*.87],[left+w,z+d*.56,height*.76],[left,z+d*.56,height*.55]],"#defce520");
          } else line(ctx,[project(x+w*.53,north,h),project(x+w*.53,north+d,h)],"#b6b495",1.3);
        } else if(kind==="door") {
          const point=(u,h)=>isHorizontal?[left+w*u,z+d*.54,h]:[x+w*.54,north+d*u,h];
          shape(ctx,[point(.16,.015),point(.82,.015),point(.82,height*.79),point(.16,height*.79)],"#5b443b","#ac7c61");
          line(ctx,[project(...point(.67,height*.34)),project(...point(.75,height*.34))],"#d5bc8a",1.65);
        } else {
          for(const i of [.14,.59]){
            const at=left+w*i;
            line(ctx,[project(at,z+d*.54,.045),project(at,z+d*.54,height-.045)],"#d3a37b69",1);
          }
        }
        break;
      }
      case "glass": {
        const height=p.height??.82;
        const divisions=Math.ceil(d/.82);
        prism(ctx,left,north,w,d,height,["#c1d6c6","#649b9f8c","#61949990"],0);
        for(let i=0;i<=divisions;i++){
          const pz=north+d*i/divisions;
          line(ctx,[project(x,pz,0),project(x,pz,height)],"#c3c0a8",1.7);
        }
        line(ctx,[project(x,north,height*.36),project(x,north+d,height*.36)],"#c6c7ae",1.2);
        break;
      }
      case "cloakroom": {
        prism(ctx,left,north,w,d,.065,["#776f62","#736047","#5e4e41"],-.055);
        prism(ctx,left,north,w,.095,1.39,wood,0,true);
        const counter=cloakroom.counter;
        prism(ctx,counter.x-counter.w/2,counter.z-counter.d/2,counter.w,counter.d,.83,wood,0,true);
        for(let slot=left+.25;slot<left+w-.17;slot+=.38){
          line(ctx,[project(slot,north+.11,.19),project(slot,north+.11,1.17)],"#393634",3.4);
        }
        break;
      }
      case "column":
        ellipse(ctx,x+.1,z+.14,11,4,"#182e3470");
        prism(ctx,left,north,w,d,2.48,["#e2dbbc","#c1b697","#8a8b7b"],0,true);
        break;
      case "cafe-return":
        prism(ctx,left,north,w,d,.91,["#414447","#24282a","#1c2021"],0,true);
        prism(ctx,left,north,w,d,.07,["#bd8a56","#9a653d","#754e34"],.91,true);
        prism(ctx,left,north,w,d,.42,["#c5dadc","#8aacae","#719295"],.98);
        break;
      case "cafe-backbar":
        prism(ctx,left,north,w,d,.96,["#4f5356","#323638","#24282b"],0,true);
        for(const y of [1.32,1.76,2.13]){
          prism(ctx,left,north,w,d,.035,["#8b9899","#586063","#384345"],y);
          for(let dx=left+.07;dx<left+w-.045;dx+=.12)
            prism(ctx,dx,north+d*.30,.035,.035,.10,["#dee5e1","#aebfc0","#909e9f"],y+.04);
        }
        break;
      case "cafe-booth":
      case "seat":
        if(p.restaurant==="dining"){
          const tw=w*.79,td=.36;
          prism(ctx,x-tw/2,z-td/2,tw,td,.048,["#b8824f","#98683d","#805333"],.74,true);
          for(const dx of [-.30,0,.30])for(const side of [-1,1]){
            const cx=x+w*dx,cz=z+side*.29;
            prism(ctx,cx-.085,cz-.079,.17,.158,.15,["#a74b55","#7c343e","#572c33"],.41);
            prism(ctx,cx-.085,cz+side*.052-.025,.17,.05,.30,["#ad4e5a","#7c343e","#572c33"],.52);
            ellipse(ctx,cx,z+side*.09,3.0,1.6,"#efebe4",.791);
            prism(ctx,cx+.046,z+side*.115,.023,.023,.04,["#e8e4da","#b7b2aa","#99948c"],.791);
          }
          break;
        }
        if(p.restaurant==="booth"){
          const rx=w*.42,rz=d*.43,cx=x-.08;
          for(let k=0;k<8;k++){
            const t=Math.PI*.48+(k+.5)/8*Math.PI*1.04;
            const px=cx+Math.cos(t)*rx,pz=z+Math.sin(t)*rz;
            prism(ctx,px-.09,pz-.09,.18,.18,.44,["#963f4b","#6d323b","#45373a"],0);
            prism(ctx,px-.077,pz-.08,.154,.055,.44,["#9c4751","#73414a","#4d3437"],.48);
          }
          ellipse(ctx,x+.08,z,13,6,"#b68b65",.77);
          ellipse(ctx,x+.05,z,3.0,1.6,"#efebe4",.79);
          break;
        }
        polygon(ctx,regionCorners(left+.04,north+.10,w+.11,d+.1,.012),"#342a314a");
        prism(ctx,left,north,w,d,.37,["#c47f70","#975e57","#784b4c"],0,true);
        if(w>d){
          prism(ctx,left,north+d-.15,w,.15,.32,["#d4987c","#ad695d","#915954"],.34,true);
          line(ctx,[project(x,z-d*.27,.373),project(x,z+d*.48,.373)],"#794c4a",1);
        }else prism(ctx,left+w*.70,north,w*.3,d,.32,["#d4987c","#ad695d","#915954"],.34,true);
        break;
      case "beanbag":
        ellipse(ctx,x,z,19,10,"#6b4859a0");
        ellipse(ctx,x,z,17,9,"#bc8dba",.16);
        ellipse(ctx,x-.12,z-.04,10,5,"#d4a9cf",.33);
        break;
      case "lectern":
        prism(ctx,left,north,w,d,.91,cloth.gold,stageDeck.h,true);
        line(ctx,[project(x,z,.99+stageDeck.h),project(x-.16,z-.09,1.13+stageDeck.h)],"#4e4240",2.5);
        break;
      case "plant":
        if(p.restaurant){
          prism(ctx,left,north,w,d,.74,["#3f4444","#272b2c","#24282a"],0,true);
          for(let k=0;k<6;k++){const px=left+w*(k+.5)/6;line(ctx,[project(px,z,.74),project(px+.035*(k%2?1:-1),z,.99+(k%3)*.10)],"#72934d",2.0);}
          break;
        }
        ellipse(ctx,x,z,12,5,"#2936336b");
        prism(ctx,left,north,w,d,.33,["#bd7f66","#9a584e","#6e413c"],0);
        for(let i=0;i<8;i++){
          const angle=i*Math.PI*.25;
          ellipse(ctx,x+Math.cos(angle)*.19,z+Math.sin(angle)*.23,6,3.8,
            ["#a6b981","#7a9678","#517b69"][i%3],.48+(i%3)*.10);
        }
        break;
      case "regie":
        prism(ctx,left,north,w,d,p.height,["#5a5d60","#3e4246","#343639"],0,true);
        break;
      case "sculpture": {
        prism(ctx,left,north,w,d,.19,["#ece0c1","#b5a589","#93816e"],0,true);
        const size=p.outdoor?1.88:1;
        const a=[x-.46*size,z,1.47*size],b=[x+.62*size,z,1.28*size];
        const c=[x+.39*size,z,.24*size],bottomLeft=[x-.56*size,z,.31*size];
        const joint=[x,z,.74*size];
        shape(ctx,[a,joint,bottomLeft],"#b64a53","#702937");
        shape(ctx,[a,joint,b],"#e06b69","#752a34");
        shape(ctx,[joint,b,[x+.18*size,z,.56*size]],"#bd3f4d","#752a34");
        shape(ctx,[joint,c,[x-.12*size,z,.4*size]],"#912e41","#622737");
        break;
      }
      case "trophy": {
        prism(ctx,left,north,w,d,.43,cloth.gold,0,true);
        const [sx,sy]=project(x,z,.81);
        ctx.beginPath();
        ctx.arc(sx,sy,11,0,2*Math.PI);
        ctx.fillStyle="#f3cb73";
        ctx.fill();
        ctx.strokeStyle="#a47540";
        ctx.lineWidth=2;
        ctx.stroke();
        ctx.font="800 14px system-ui";
        ctx.textAlign="center";ctx.textBaseline="middle";
        ctx.fillStyle="#66471e";ctx.fillText("✶",sx,sy+.3);
        break;
      }
      case "stairs": {
        ellipse(ctx,x,z,54,24,"#18282f8a");
        const segments=19;
        for(let i=0;i<segments;i++){
          const a0=i*.31-.7, a1=a0+.315;
          const h=.13+i*.054;
          const arc=(a,r,y)=>[x+Math.cos(a)*r,z+Math.sin(a)*r,y];
          shape(ctx,[arc(a0,.33,h-.07),arc(a0,1.03,h-.07),arc(a0,1.03,h),arc(a0,.33,h)],"#7a6556");
          shape(ctx,[arc(a0,.33,h),arc(a0,1.03,h),arc(a1,1.03,h),arc(a1,.33,h)],"#d6c6a9","#8b7d6a");
        }
        prism(ctx,x-.07,z-.07,.14,.14,1.20,["#e5debd","#cabfa1","#7c8175"],0);
        break;
      }
      case "gate": {
        const tone=["#dbcbbb","#b7a792","#787e76"];
        prism(ctx,left,north,.16,d,2.7,tone);
        prism(ctx,left+w-.16,north,.16,d,2.7,tone);
        prism(ctx,left,north,w,d,.31,tone,2.39,true);
        prism(ctx,left+.16,north+.022,w-.32,d-.044,.09,cloth.gold,2.32);
        const [sx,sy]=project(x,z,2.57);
        label(ctx,sx,sy,"DAS K",{size:13,pad:9,bg:"#ad4750",fg:"#fff1e0",border:"#efb1a3"});
        break;
      }
      case "banner": {
        const [sx,sy]=project(x,z,.94);
        line(ctx,[project(x,z,0),[sx,sy]],"#b9aa89",1.4);
        label(ctx,sx,sy,p.name,{size:10,bg:"#263931",fg:p.tint,border:p.tint});
        break;
      }
    }
  }

  const background = document.createElement("canvas");
  background.width=420; background.height=420;
  const bgCtx=background.getContext("2d");
  bgCtx.fillStyle=bgCtx.createPattern(grain,"repeat");
  bgCtx.fillRect(0,0,background.width,background.height);
  bgCtx.fillStyle="#b8d5c625";
  for(let y=8;y<420;y+=20) for(let x=8;x<420;x+=20){
    bgCtx.fillRect(x+(y%3),y,1.2,1.2);
  }

  function drawSprite(ctx, actor, x, z, time, motion, facing, artwork) {
    const {x:deckX,z:deckZ,w:deckW,d:deckD,h:deckH}=stageDeck;
    const ground=x>=deckX&&x<=deckX+deckW&&z>=deckZ&&z<=deckZ+deckD?deckH:.015;
    const [sx,sy]=project(x,z,ground);
    const sprite=artwork?{image:artwork,rect:[0,0,artwork.naturalWidth,artwork.naturalHeight]}:Figuren.frame(actor);
    const player=actor==="player";
    const h=player?54:64;
    const moving=motion;
    const frame=Math.floor(time/(moving?82:158));
    const bob = reduced ? 0 : moving ? (frame%3===1?-4:0) : (frame%8===4?-1.8:0);
    ellipse(ctx,x,z,player?18:13,player?6.6:4.7,"#0e24286e",ground);
    if(player) {
      ctx.beginPath();
      ctx.ellipse(sx,sy,18.5,6.8,-.13,0,2*Math.PI);
      ctx.strokeStyle="#fff1ba";
      ctx.lineWidth=1.6;
      ctx.stroke();
    }
    if(!sprite) {
      ctx.fillStyle=actor==="lateGast"?"#a5b88e":player?"#f58bb1":"#edc399";
      ctx.beginPath();
      ctx.roundRect(sx-12,sy-32,24,29,6);
      ctx.fill();
      ctx.fillStyle="#ddae8a";
      ctx.beginPath();
      ctx.arc(sx,sy-37,10,0,Math.PI*2);
      ctx.fill();
      line(ctx,[[sx-6,sy-4],[sx-8,sy],[sx-12,sy]],"#3e3b46",3);
      line(ctx,[[sx+6,sy-4],[sx+8,sy],[sx+13,sy]],"#3e3b46",3);
      return;
    }
    const [, , spriteW, spriteH]=sprite.rect;
    const w=h*spriteW/spriteH;
    ctx.save();
    ctx.translate(sx,sy+bob);
    if((player||moving)&&facing<0)ctx.scale(-1,1);
    if(moving)ctx.rotate(frame%2===0?.075:-.075);
    ctx.shadowColor=player?"#2d1226c7":"#2438279d";
    ctx.shadowBlur=3;
    ctx.shadowOffsetY=2;
    ctx.drawImage(sprite.image,...sprite.rect,-w/2,-h,w,h);
    ctx.restore();
  }

  const character = (actor,x,z) => ({kind:"actor",actor,x,z});
  const hallwayStops = [
    {x:1.37,z:15.2},{x:8.24,z:6.68},stations.find(s=>s.id==="exit"),
    {x:28.25,z:3.37},{x:30.0,z:10.3},{x:27.86,z:17.63},
    {x:20.25,z:19.28},{x:16.12,z:13.42},{x:1.37,z:15.2},
  ];
  // Dani läuft erst den großen Rundweg und danach an jedem Stand vorbei (immer durch die Gänge, Luftlinie nur für die Reihenfolge).
  const standStops=(()=>{
    const todo=DasK.stations.filter(s=>s.stand);
    const order=[];
    let at=hallwayStops[0];
    while(todo.length){
      let best=0;
      for(let i=1;i<todo.length;i++)if(DasK.distance(at,todo[i])<DasK.distance(at,todo[best]))best=i;
      at=todo.splice(best,1)[0];
      order.push(at);
    }
    return order.reverse();
  })();
  const patrol = (()=>{
    const way=[hallwayStops[0]];
    let at=hallwayStops[0];
    for(const point of [...hallwayStops.slice(1,-1),...standStops,hallwayStops.at(-1)]){
      const leg=DasK.route(at,point);
      if(!leg.length)continue;
      way.push(...leg);
      at=leg.at(-1);
    }
    return way;
  })();
  let patrolLength=0;
  const patrolLegs=patrol.slice(1).map((end,index)=>{
    const start=patrol[index];
    const length=DasK.distance(start,end);
    patrolLength+=length;
    return {start,end,length,distance:patrolLength};
  }).filter(leg=>leg.length>.001);
  function organizer(time,moving) {
    const progress=patrolLength?(time*.0042/DasK.metresPerUnit)%patrolLength:0;
    const leg=patrolLegs.find(candidate=>progress<candidate.distance);
    if(!leg)return character("dani",hallwayStops[0].x,hallwayStops[0].z);
    const {start,end,length,distance}=leg;
    const t=(progress-distance+length)/length;
    const [dx]=project(end.x-start.x,end.z-start.z);
    return {...character("dani",start.x+(end.x-start.x)*t,start.z+(end.z-start.z)*t),moving,facing:dx>0?-1:1,heading:Math.atan2(start.x-end.x,end.z-start.z)};
  }
  const atDepth = entry => entry.x*basis.yx+entry.z*basis.yz;
  function charactersAt(state,time) {
    const visitors=(state.visitors??[]).map(v=>({...character(v.actor,v.x,v.z),visitor:true,name:v.name,heading:v.heading,moving:v.moving,flash:v.flash,legetrick:v.legetrick}));
    if(state.figures===false)return visitors;
    return [organizer(state.daniClock??0,state.daniMoving===true),...visitors];
  }

  function drawVisitor(ctx,state){
    const [x,y]=project(state.position.x,state.position.z,.03);
    ctx.beginPath();
    ctx.arc(x,y,7,0,Math.PI*2);
    ctx.fillStyle="#ff8abb";
    ctx.fill();
    ctx.strokeStyle="#fff0d5";
    ctx.lineWidth=2;
    ctx.stroke();
  }

  function make(canvas) {
    const ctx=canvas.getContext("2d",{alpha:false});
    let width=0, height=0, pixel=1;
    let camera=null;
    let picks=[];

    function resize(){
      width=canvas.clientWidth; height=canvas.clientHeight;
      if(!width||!height)return;
      pixel=Math.min(devicePixelRatio||1,1.8);
      if(canvas.width!==Math.round(width*pixel))canvas.width=Math.round(width*pixel);
      if(canvas.height!==Math.round(height*pixel))canvas.height=Math.round(height*pixel);
      camera=null;
    }
    new ResizeObserver(resize).observe(canvas);

    function render(state,time,dt){
      if(!width||!height)resize();
      if(!width||!height)return;
      const fullWidth=bounds.right-bounds.left;
      const fullHeight=bounds.bottom-bounds.top;
      const [playerX,playerY]=project(state.position.x,state.position.z);
      const centerX=(bounds.left+bounds.right)/2,centerY=(bounds.top+bounds.bottom)/2;
      const fullScale=Math.min((width-28)/fullWidth,(height-28)/fullHeight);
      const walkScale=Math.max(.82,Math.min(width/320,height/325,1.56));
      const view=state.overview
        ?{x:centerX,y:centerY,scale:fullScale}
        :{
          x:playerX+Math.min(width*.085/walkScale,110),
          y:playerY-Math.min(height*.21/walkScale,108),
          scale:walkScale,
        };
      if(!camera||reduced) camera=view;
      else {
        const follow=1-Math.exp(-dt*9);
        camera.x+=(view.x-camera.x)*follow;
        camera.y+=(view.y-camera.y)*follow;
        camera.scale+=(view.scale-camera.scale)*follow;
      }
      const scale=camera.scale;
      const ox=width/2-camera.x*scale,oy=height/2-camera.y*scale;
      camera.ox=ox;camera.oy=oy;
      ctx.setTransform(pixel,0,0,pixel,0,0);
      const gradient=ctx.createRadialGradient(width*.51,height*.48,0,width*.51,height*.48,Math.max(width,height)*.65);
      gradient.addColorStop(0,"#314c50");gradient.addColorStop(1,"#18242e");
      ctx.fillStyle=gradient;ctx.fillRect(0,0,width,height);
      ctx.fillStyle=ctx.createPattern(background,"repeat");ctx.fillRect(0,0,width,height);

      ctx.save();
      ctx.translate(ox,oy); ctx.scale(scale,scale);
      ctx.shadowColor="#121f2dc7";ctx.shadowOffsetY=6;ctx.shadowBlur=12;
      ctx.drawImage(floor,bounds.left,bounds.top);
      ctx.shadowColor="transparent";
      if(state.path.length) {
        const points=[state.position,...state.path].map(p=>project(p.x,p.z,.019));
        ctx.setLineDash([6/scale,7/scale]);
        ctx.lineCap="round";
        line(ctx,points,"#ffdf97",2.5/scale);
        ctx.setLineDash([]);
        ctx.lineCap="butt";
        const end=state.path.at(-1);
        ellipse(ctx,end.x,end.z,7/scale,3.7/scale,"#ffd78b",.025);
      }
      let playerDrawn=false;
      const entries=[...scenery,...charactersAt(state,time)].sort((a,b)=>atDepth(a)-atDepth(b));
      for(const entry of entries){
        if(!playerDrawn&&entry.x*basis.yx+entry.z*basis.yz>playerY){
          drawVisitor(ctx,state);
          playerDrawn=true;
        }
        const [px,py]=project(entry.x,entry.z);
        const sx=px*scale+ox,sy=py*scale+oy;
        if(sx < -240 || sx > width+240 || sy < -165 || sy > height+178)continue;
        if(entry.kind==="actor") {
          if(entry.legetrick){
            const art=globalThis.Staende?.illustration(entry);
            if(art)drawSprite(ctx,entry.actor,entry.x,entry.z,time,false,1,art);
          } else if(entry.visitor){
            ctx.save();ctx.translate(px,py);
            ctx.beginPath();ctx.arc(0,0,9/scale,0,Math.PI*2);ctx.fillStyle="#3ce4ef";ctx.fill();
            ctx.lineWidth=2/scale;ctx.strokeStyle="#181623";ctx.stroke();
            ctx.font="800 "+(12/scale)+"px system-ui";ctx.textAlign="center";ctx.textBaseline="bottom";
            ctx.lineWidth=4/scale;ctx.strokeText(entry.name,0,-12/scale);ctx.fillStyle="#fff7df";ctx.fillText(entry.name,0,-12/scale);
            ctx.restore();
          } else drawSprite(ctx,entry.actor,entry.x,entry.z,time,entry.moving??false,entry.facing??1);
          if(!state.overview&&entry.actor==="dani"&&DasK.distance(entry,state.position)<3.5) {
            label(ctx,px,py-77,"Dani",{size:10,fg:"#ffdd95"});
          }
        }
        else {
          rotatingBooth=entry.kind==="booth"&&entry.angle?entry:null;
          try { drawPaperProp(ctx,entry); } finally { rotatingBooth=null; }
        }
      }
      if(!playerDrawn)drawVisitor(ctx,state);
      ctx.restore();

      picks = [];
      const markerScale = state.overview ? .78 : 1;
      const visible=[];
      for(const s of stations){
        const active=state.targets.includes(s.id),close=state.near===s.id;
        const atPoint=(pos,h)=>{
          const [px,py]=project(pos.x,pos.z,h);
          const x=px*scale+ox,y=py*scale+oy;
          return x>=5&&x<=width-5&&y>=5&&y<=height-5?{x,y,depth:DasK.distance(state.position,pos)}:null;
        };
        if(s.stand&&!state.overview){
          for(const c of Staende.signCandidates(s,state.position,pos=>atPoint(pos,1.35),pos=>!DasK.crossesWall(state.position,pos),DasK.metresPerUnit,active,close)){
            const radius=active&&c.primary?17:Math.min(16,Math.max(11,19-c.metres));
            const text=Staende.caption(s);ctx.font="800 11px system-ui";
            visible.push({...c,radius,title:c.metres<4.6||active||close?{text,width:ctx.measureText(text).width+14,height:20}:null});
          }
        }else{
          const at=atPoint(s.stand?.sign??s,2.20);if(!at)continue;
          if(state.overview){
            const rad=(active?15:11.6)*markerScale;
            if(s.stand)Staende.marker(ctx,s,at.x,at.y,rad,active,true);
            else{
              ctx.save();ctx.translate(at.x,at.y);ctx.rotate(Math.PI/4);
              ctx.beginPath();ctx.roundRect(-rad*.75,-rad*.75,rad*1.5,rad*1.5,3.5);
              ctx.fillStyle=active?"#ffdb8d":markerColours[s.tone];ctx.fill();ctx.strokeStyle="#203d39";ctx.stroke();ctx.restore();
              ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="850 11px system-ui";ctx.fillStyle="#263934";ctx.fillText(s.symbol,at.x,at.y+.5);
            }
            picks.push({s,x:at.x,y:at.y,rad});continue;
          }
          const radius=(active?15:11.6)*markerScale;
          ctx.font="800 11px system-ui";
          visible.push({station:s,at,active,near:close,primary:true,radius,metres:at.depth*DasK.metresPerUnit,title:active||close?{text:s.name,width:ctx.measureText(s.name).width+14,height:20}:null});
        }
      }
      const reserved=[];
      if(!state.overview)for(const actor of state.visitors??[]){
        const [px,py]=project(actor.x,actor.z,1.48);
        const x=px*scale+ox,y=py*scale+oy;
        reserved.push({left:x-17,right:x+17,top:y-16,bottom:y+17});
      }
      for(const item of Staende.layoutMarkers(visible,width,height,reserved)){
        const {station:s,at:{x,y},radius:rad,active,near:close,title,opacity=1}=item;
        picks.push({s:s.stand?Staende.tableStation(s,item.pos):s,x,y,rad,title});ctx.save();ctx.globalAlpha=opacity;
        if(s.stand){
          Staende.marker(ctx,s,x,y,rad,(active||close)&&item.primary);
        }else{
        ctx.save();
        ctx.translate(x,y);
        ctx.rotate(Math.PI/4);
        ctx.beginPath();ctx.roundRect(-rad*.75,-rad*.75,rad*1.5,rad*1.5,3.5);
        ctx.fillStyle=active?"#ffdb8d":close?"#eef0d3":markerColours[s.tone];
        ctx.fill();
        ctx.strokeStyle="#203d39";
        ctx.lineWidth=1.5;
        ctx.stroke();
        ctx.restore();
        ctx.textAlign="center";ctx.textBaseline="middle";
        ctx.font="850 "+(active?17:14)*markerScale+"px system-ui";
        ctx.fillStyle="#263934";ctx.fillText(s.symbol,x,y+.5);
        }
        if(title){
          ctx.font="800 11px system-ui";ctx.textAlign="center";ctx.textBaseline="middle";
          ctx.beginPath();ctx.roundRect(title.x-title.width/2,title.y-title.height/2,title.width,title.height,5);
          ctx.fillStyle="#120d17f2";ctx.fill();ctx.strokeStyle="#5ce5e9";ctx.stroke();
          ctx.fillStyle="#fbf8f3";ctx.fillText(title.text,title.x,title.y,title.width-10);
        }
        ctx.restore();
      }
      if(state.celebrate&&time-state.celebrate<1300&&!reduced){
        const age=(time-state.celebrate)/1300;
        const [x,y]=project(state.position.x,state.position.z,1.45);
        for(let i=0;i<22;i++){
          const t=i*Math.PI*2/22;
          const px=x*scale+ox+Math.cos(t)*(16+age*95+noise(i,5)*age*38);
          const py=y*scale+oy+Math.sin(t)*(14+age*54)+age*age*42;
          ctx.save();ctx.translate(px,py);ctx.rotate(i+age*4);
          ctx.globalAlpha=1-age;
          ctx.fillStyle=["#f1cb73","#eb9abd","#84e8c9","#eee8bd"][i%4];
          ctx.fillRect(-3,-2,6,4);
          ctx.restore();
        }
      }
    }
    function pick(x,y){
      if(!camera)return {};
      const candidate=picks.filter(p=>Math.hypot(x-p.x,y-p.y)<p.rad+3||(p.title&&Math.abs(x-p.title.x)<=p.title.width/2&&Math.abs(y-p.title.y)<=p.title.height/2))
        .sort((a,b)=>Math.hypot(x-a.x,y-a.y)-Math.hypot(x-b.x,y-b.y))[0];
      if(candidate)return { station:candidate.s };
      return { point:unproject((x-camera.ox)/camera.scale,(y-camera.oy)/camera.scale) };
    }
    return { render,pick };
  }

  function drawMap(canvas,position,targets,viewport,visitors=[]){
    const width=1120, height=800;
    canvas.width=width;
    canvas.height=height;
    const ctx=canvas.getContext("2d");
    ctx.fillStyle="#1a2934";ctx.fillRect(0,0,width,height);
    ctx.fillStyle=ctx.createPattern(background,"repeat");ctx.fillRect(0,0,width,height);
    const scale=viewport.zoom*Math.min((width-95)/extent.x,(height-125)/extent.z);
    const limitCenter=(value,span,extent)=> {
      const pad=Math.min(extent/2,span/(2*scale));
      return Math.max(pad,Math.min(extent-pad,value));
    };
    const center={x:limitCenter(viewport.x,width-34,extent.x),z:limitCenter(viewport.z,height-86,extent.z)};
    const ox=width/2-center.x*scale;
    const oy=(height-52)/2-center.z*scale;
    const coordinate=(x,z)=>[x*scale+ox,z*scale+oy];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0,0,width,height-48);
    ctx.clip();
    for(const {x,z,w,d} of shell){
      ctx.fillStyle="#334a4c";ctx.fillRect(...coordinate(x,z),w*scale,d*scale);
    }
    for(const {x,z,w,d,tone} of regions){
      const topLeft=coordinate(x,z);
      ctx.fillStyle=tones[tone]; ctx.fillRect(...topLeft,w*scale+.5,d*scale+.5);
      ctx.strokeStyle="#b8d5c633"; ctx.lineWidth=1; ctx.strokeRect(...topLeft,w*scale,d*scale);
    }
    polygon(ctx,entranceFloor.map(point=>coordinate(...point)),tones.hall);
    line(ctx,entryCurve.arc.map(point=>coordinate(...point)),"#aab5ac",Math.max(3,scale*.065));
    ctx.fillStyle="#986b50";
    ctx.fillRect(...coordinate(cloakroom.x,cloakroom.z),cloakroom.w*scale,cloakroom.d*scale);
    const counter=cloakroom.counter;
    ctx.fillStyle="#dcad80";
    ctx.fillRect(...coordinate(counter.x-counter.w/2,counter.z-counter.d/2),counter.w*scale,counter.d*scale);
    for(const divider of partitions){
      const {axis,at,closed,from,to,left,right,sides,finish,depth}=divider;
      const colour=finish==="glass"?"#a8c9c7":"#d4ac8b";
      for(const [start,end] of closed?[[from,to]]:sides){
        line(ctx,[coordinate(...partitionPoint(divider,start)),coordinate(...partitionPoint(divider,end))],
          colour,Math.max(3,scale*depth));
      }
      for(const leaf of divider.leaves){
        const {x,z,w,d}=leaf;
        const ends=w>d?[[x-w/2,z],[x+w/2,z]]:[[x,z-d/2],[x,z+d/2]];
        line(ctx,ends.map(point=>coordinate(...point)),colour,Math.max(1.7,scale*.039));
      }
      if(!closed){
        line(ctx,[coordinate(...partitionPoint(divider,left)),coordinate(...partitionPoint(divider,right))],
          "#d9cdb17a",Math.max(1,scale*.021));
      }
    }
    for(const w of mergedWalls.filter(w=>w.floor===0)){
      const color=w.material==="glass"?"#a6dbe2":w.color??"#d3c7b5";
      line(ctx,[coordinate(...partitionPoint(w,w.from)),coordinate(...partitionPoint(w,w.to))],
        color,Math.max(1.7,scale*(w.material==="glass"?.057:.043)));
    }
    for(const {x,z,w,d} of DasK.dealerZones){
      const [left,top]=coordinate(x,z),bw=w*scale,bh=d*scale;
      ctx.save();
      ctx.beginPath();ctx.rect(left,top,bw,bh);ctx.clip();
      ctx.fillStyle="#505858";ctx.fillRect(left,top,bw,bh);
      ctx.strokeStyle="#c5c6b6";ctx.lineWidth=1.8;
      for(let x=left-bh;x<left+bw;x+=9){
        ctx.beginPath();ctx.moveTo(x,top+bh);ctx.lineTo(x+bh,top);ctx.stroke();
      }
      ctx.restore();
    }
    ctx.fillStyle="#d6b180";
    ctx.fillRect(...coordinate(stageDeck.x,stageDeck.z),stageDeck.w*scale,stageDeck.d*scale);
    for(const step of DasK.stageSteps(stageDeck)){
      const rect={...step,x:step.x+step.w/2,z:step.z+step.d/2};
      const [x,z]=DasK.objectPoint(DasK.stage,rect.x-DasK.stage.x,rect.z-DasK.stage.z);
      const outline=DasK.objectOutline({...rect,x,z,angle:DasK.stage.angle});
      polygon(ctx,outline.map(([x,z])=>coordinate(x,z)),"#a18c7e","#624b40");
    }
    for(const p of props){
      if(!p.solid) continue;
      ctx.fillStyle=p.kind==="regie"?"#303536":p.kind==="trade-chair"?"#30383a":p.kind==="trade"?"#d3d5d4":p.kind==="cafe-chair"||p.kind==="cafe-bench"?"#994c56":p.kind==="cafe-table"?"#bd9568":p.tint?cloth[p.tint][0]:"#b0a994";
      const [x,z]=coordinate(p.x-p.w/2,p.z-p.d/2);
      if(p.kind==="cafe-table"&&p.round){
        ctx.beginPath();ctx.ellipse(x+p.w*scale/2,z+p.d*scale/2,p.w*scale/2,p.d*scale/2,0,0,Math.PI*2);ctx.fill();
      }else if(p.kind==="booth"&&p.angle){
        polygon(ctx,DasK.objectOutline(p).map(([px,pz])=>coordinate(px,pz)),ctx.fillStyle,"#202829a0");
        continue;
      }else ctx.fillRect(x,z,p.w*scale,p.d*scale);
      if(p.kind==="booth"){
        ctx.strokeStyle="#202829a0";ctx.lineWidth=1;
        ctx.strokeRect(x,z,p.w*scale,p.d*scale);
      }
    }
    label(ctx,...coordinate(stageDeck.x+stageDeck.w/2,stageDeck.z+stageDeck.d/2),"BÜHNE",
      {size:16,pad:8,bg:"#584538",fg:"#fff3d4",border:"#d9ad71"});
    for(const [x,z,name,size] of [[11,.9,"FOYER · HÄNDLERGÄNGE",17],[29.45,5.32,"FESTSAAL",17],[19.75,19.65,"RESTAURANT",17],[3.2,21.82,"VORPLATZ",17],
      [16.38,10.48,"TRADE AREA",12],[27.90,21.05,"CHILL AREA",14],[1.27,16.0,"EINGANG",12],[12.35,16.63,"AUSGANG",12]]){
      label(ctx,...coordinate(x,z),name,{size,pad:7,bg:"#172b35",fg:"#f0f3ef",border:"#59dfe977"});
    }
    const marks=[];
    for(const s of stations.filter(s=>s.map!==false||targets.includes(s.id))){
      const [x,y]=coordinate(s.x,s.z);
      const hot=targets.includes(s.id);
      if(s.stand){
        globalThis.Staende?.marker(ctx,s,x,y,hot?13:9,hot,true);
        marks.push({x,y,s});
        continue;
      }
      ctx.beginPath();ctx.arc(x,y,hot?15:11,0,Math.PI*2);
      ctx.fillStyle=hot?"#ffdd8f":markerColours[s.tone];ctx.fill();
      ctx.strokeStyle="#1d3938";ctx.lineWidth=2;ctx.stroke();
      marks.push({x,y,s});
    }
    for(const guest of visitors){
      const [x,y]=coordinate(guest.x,guest.z);
      ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.fillStyle="#a5f3ed";ctx.fill();
      ctx.strokeStyle="#163333";ctx.lineWidth=2;ctx.stroke();
      label(ctx,x,y-22,guest.name,{size:17,pad:5,bg:"#19393a",fg:"#a5f3ed",border:"#a5f3ed"});
    }
    const [x,y]=coordinate(position.x,position.z);
    ctx.beginPath();ctx.arc(x,y,12,0,Math.PI*2);ctx.fillStyle="#ff8abb";ctx.fill();
    ctx.strokeStyle="#ffefd7";ctx.lineWidth=3;ctx.stroke();
    ctx.restore();
    ctx.fillStyle="#14232d";ctx.fillRect(0,height-48,width,48);
    ctx.font="750 21px system-ui";ctx.textAlign="left";ctx.textBaseline="middle";
    ctx.fillStyle="#ff8abb";ctx.fillText("●",26,775);
    ctx.fillStyle="#f8efdc";ctx.fillText("Du bist hier",53,775);
    ctx.fillStyle="#b7c1bd";ctx.fillRect(221,765,20,20);
    ctx.fillStyle="#f8efdc";ctx.fillText("Nur für Händler",253,775);
    ctx.fillStyle="#a5f3ed";ctx.fillText("● Gäste online",460,775);
    const bar=10*scale/DasK.metresPerUnit,edge=width-35,start=edge-bar;
    line(ctx,[[start,785],[start,776],[edge,776],[edge,785]],"#f9e3b2",2);
    ctx.textAlign="center";ctx.font="700 18px system-ui";
    ctx.fillText("10 m im Spiel",(start+edge)/2,763);
    const pick=(x,y)=>{
      if(y>height-48)return null;
      const match=marks.filter(m=>Math.hypot(x-m.x,y-m.y)<=24)
        .sort((a,b)=>Math.hypot(x-a.x,y-a.y)-Math.hypot(x-b.x,y-b.y))[0];
      return match?.s;
    };
    return {pick,scale,center};
  }
  return { make,drawMap,project,unproject,charactersAt };
})();
