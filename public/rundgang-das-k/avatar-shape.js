/* One modular model for local preview and in-hall rendering. */
globalThis.TourAvatar = (() => {
  const tones={violett:"#8a58d0",tuerkis:"#369b94",koralle:"#e27665",gelb:"#d9a83b",nacht:"#343848",weiss:"#ede8dd"};
  const hairs={braun:"#43302e",schwarz:"#25222d",blond:"#bf8e46",rot:"#a24238",grau:"#8b8796"};
  const skins={sand:"#e3a978",hell:"#f2c5a6",warm:"#b87555",tief:"#774936"};
  const style=["kurz","lang","lockig","kappe"];
  const fallback={shirt:"violett",hair:"braun",style:"kurz",skin:"sand",glasses:false};
  const key=(set,v,def)=>typeof v==="string"&&Object.hasOwn(set,v)?v:def;
  function normalize(v) {
    return {shirt:key(tones,v?.shirt,fallback.shirt),hair:key(hairs,v?.hair,fallback.hair),
      skin:key(skins,v?.skin,fallback.skin),style:style.includes(v?.style)?v.style:fallback.style,glasses:v?.glasses===true};
  }
  // Paper-sculpted silhouettes with visible thickness. Geometry is shared by
  // the profile preview and the game; only the appearance parameters go online.
  const cache = new Map(), colours = new Map();
  const palette = (hex, light) => {
    if (!colours.has(hex)) {
      const n = parseInt(hex.slice(1),16);
      colours.set(hex, [(n>>16)&255,(n>>8)&255,n&255]);
    }
    const [r,g,b] = colours.get(hex);
    return [r*light/255,g*light/255,b*light/255];
  };
  function mesh(input, stride=0, dani=false, far=false){
    const a=normalize(input);
    const phases=far?1:2;
    const step=Math.round(Math.max(-1,Math.min(1,stride))*phases);
    const key=[a.shirt,a.hair,a.style,a.skin,a.glasses?1:0,step,dani?1:0,far?1:0].join("|");
    const hit=cache.get(key);
    if(hit){cache.delete(key);cache.set(key,hit);return hit;}
    const out=[], shirt=dani?"#e8c984":tones[a.shirt], skin=skins[a.skin], hair=hairs[a.hair];
    const pants=dani?"#98705a":"#51405f", shoe="#322638", seam="#482e43";
    const walk=step/phases, swing=walk*.13;
    function poly(points,tone,light=1) {
      const rgb=palette(tone,light);
      for(let i=1;i<points.length-1;i++) for(const p of [points[0],points[i],points[i+1]]) out.push(...p,...rgb);
    }
    const ellipse=(x,y,rx,ry,n=16,slant=0)=>Array.from({length:n},(_,i)=>{
      const t=i*Math.PI*2/n, u=rx*Math.cos(t),v=ry*Math.sin(t);
      return [x+u*Math.cos(slant)-v*Math.sin(slant),y+u*Math.sin(slant)+v*Math.cos(slant)];
    });
    const trace=(points,z)=>points.map(([x,y])=>[x,y,z]);
    // Flat paper faces, a separate coloured stock edge, and an independently composed reverse.
    function cut(points,front,back,tone,reverse=tone,edge=seam) {
      const f=trace(points,front), b=trace(points,back);
      poly([...f].reverse(),tone);poly(b,reverse,.92);
      for(let i=0;i<points.length;i++){
        const j=(i+1)%points.length;
        const light=.88+.16*Math.max(0,points[j][0]-points[i][0])+.14*(i%3/2);
        poly([f[i],f[j],b[j],b[i]],edge,light);
      }
    }
    function ink(points,z,tone,back=false){
      const shape=trace(points,z);poly(back?shape:[...shape].reverse(),tone);
    }
    const save=()=>{
      const result=new Float32Array(out);
      if(cache.size>=240) cache.delete(cache.keys().next().value);
      cache.set(key,result);
      return result;
    };
    const jacket=[[-.34,.38],[.34,.38],[.32,.56],[.22,.91],[.11,.97],[-.11,.97],[-.22,.91],[-.32,.56]];
    if(far){
      cut(ellipse(0,1.30,.405,.40,9),-.16,.24,skin,hair,hair);
      cut(jacket,-.12,.14,shirt,shirt,shirt);
      cut([[-.31,.04],[.31,.04],[.23,.43],[-.23,.43]],-.109,.095,pants,pants,shoe);
      for(const sign of [-1,1]){
        ink(ellipse(sign*.112,1.33,.102,.127,8,-sign*.38),-.164,"#fff9e8");
        ink(ellipse(sign*.073,1.326,.024,.033,6),-.167,"#251b28");
      }
      if(dani||a.style==="kappe")ink([[-.37,1.49],[.37,1.49],[.21,1.73],[-.21,1.73]],-.226,dani?"#493c54":shirt);
      return save();
    }
    for (const sign of [-1,1]) {
      const x=sign*.147,z=sign*swing,lift=Math.max(0,-sign*walk)*.044;
      const leg=[[x-.105,.083+lift],[x+.105,.083+lift],[x+.089,.45],[x-.089,.45]];
      cut(leg,z-.083,z+.118,pants,pants,"#382c42");
      cut(ellipse(x+sign*.026,.084+lift,.144,.069,10),z-.201,z+.11,shoe,shoe,"#211b29");
      ink(ellipse(x+sign*.035,.105+lift,.092,.012,8),z-.203,"#716078");
    }
    for (const sign of [-1,1]) {
      const x=sign*.325,z=-sign*swing*.75;
      const sleeve=ellipse(x,.647,.115,.218,12,sign*.40);
      cut(sleeve,z-.119,z+.138,shirt,shirt,"#654e62");
      cut(ellipse(x+sign*.090,.441,.093,.109,12,sign*.15),z-.136,z+.059,dani?"#a76170":skin,dani?"#a76170":skin,"#754551");
      ink(ellipse(x+sign*.057,.463,.026,.043,8),z-.139,dani?"#d18b90":"#8d574e");
    }
    cut(jacket,-.171,.158,shirt,shirt,"#68404b");
    ink([[-.19,.916],[.19,.916],[.10,.762],[0,.801],[-.10,.762]],-.176,dani?"#ab6474":"#e6c6d9");
    ink([[-.013,.401],[.013,.401],[.013,.811],[-.013,.811]],-.177,dani?"#8b5e60":"#8b646c");
    for(const y of [.51,.63,.74])ink(ellipse(.045,y,.019,.019,8),-.178,"#462d43");
    ink([[-.17,.862],[0,.774],[.17,.862],[.10,.931],[-.10,.931]],.161,dani?"#a36172":"#76607b",true);

    const big=ellipse(0,1.30,.401,.396,24), face=ellipse(0,1.277,.369,.343,24);
    cut(big,-.142,.232,skin,hair,"#9c6352");
    cut(face,-.210,-.141,skin,skin,"#c18a68");
    for(const sign of [-1,1]){
      cut(ellipse(sign*.366,1.243,.056,.073,8),-.104,.043,skin,skin,"#9c6352");
    }
    if(!dani&&a.style!=="kappe"){
      const fringe=[[-.39,1.367],[-.30,1.579],[-.14,1.675],[0,1.696],[.17,1.654],[.32,1.573],[.39,1.42],[.27,1.51],[.04,1.472],[-.15,1.529],[-.30,1.423]];
      ink(fringe,-.216,hair);
      if(a.style==="lang"){
        for(const sign of [-1,1])cut(ellipse(sign*.317,1.184,.100,.219,10,sign*.1),-.09,.207,hair,hair,"#49314a");
      }else if(a.style==="lockig"){
        for(const [x,y] of [[-.27,1.55],[-.15,1.652],[0,1.686],[.145,1.646],[.273,1.55]]){
          ink(ellipse(x,y,.111,.084,12),-.219,hair);
        }
      }
    }else{
      const hat=dani?"#4d3a5a":shirt, band=dani?"#a65d79":"#e7c7a6";
      const cap=[[-.394,1.49],[.394,1.49],[.341,1.618],[.244,1.711],[.123,1.76],[-.123,1.76],[-.244,1.711],[-.341,1.618]];
      cut(cap,-.235,.260,hat,hat,"#39283f");
      cut(ellipse(0,1.501,.415,.052,16),-.284,.259,band,band,"#6b4556");
      if(dani)ink(ellipse(.13,1.619,.048,.045,10),-.241,"#f1ce7b");
    }
    for(const sign of [-1,1]){
      const x=sign*.103;
      if(a.glasses)ink(ellipse(x,1.315,.138,.164,14,-sign*.38),-.219,"#382338");
      ink(ellipse(x,1.318,.114,.139,16,-sign*.42),-.223,"#fff9ed");
      ink(ellipse(x-sign*.039,1.314,.024,.037,10),-.226,"#261d2a");
    }
    if(a.glasses)ink([[-.064,1.342],[.064,1.342],[.064,1.366],[-.064,1.366]],-.228,"#382338");
    ink([[-.080,1.139],[-.045,1.113],[.017,1.102],[.067,1.124],[.091,1.161],[.031,1.141],[-.025,1.134]],-.222,"#6f3a43");
    if(dani)ink([[-.044,1.138],[.046,1.145],[.027,1.126],[-.028,1.122]],-.224,"#fff4d8");
    return save();
  }

  // The near radius has a one-metre dead band; retaining a slot never raises the six-model budget.
  function detailSlots(entries, previous, limit=6){
    const select=new Set();
    const eligible=entries.filter(entry=>entry.depth<=(previous.has(entry.key)?14.5:13.5));
    const keep=(entry)=>{if(select.size<limit)select.add(entry.key);};
    for(const entry of eligible)if(entry.mascot||entry.local)keep(entry);
    for(const entry of eligible)if(previous.has(entry.key))keep(entry);
    for(const entry of eligible)keep(entry);
    return select;
  }
  function fitsVertexBuffer(capacity,cursor,sculptFloats){
    return cursor+sculptFloats/6*9<=capacity;
  }

  let previewGL;
  function paintSculpt(g,w,h,data,angle){
    if(previewGL===undefined){
      previewGL=null;
      try{
        const surface=document.createElement("canvas");
        const gl=surface.getContext("webgl",{alpha:true,antialias:true,premultipliedAlpha:false});
        if(gl){
          const program=gl.createProgram();
          const shader=(type,source)=>{
            const shader=gl.createShader(type);
            gl.shaderSource(shader,source);gl.compileShader(shader);
            if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
            gl.attachShader(program,shader);gl.deleteShader(shader);
          };
          shader(gl.VERTEX_SHADER,`
            attribute vec3 p;attribute vec3 ink;uniform vec3 view;varying mediump vec3 colour;
            void main(){
              float x=p.x*view.x-p.z*view.y;
              float z=p.z*view.x+p.x*view.y;
              gl_Position=vec4(x*.87*view.z,p.y*.87-z*.15-.73,z*.48+p.y*.055,1.);
              colour=ink;
            }`);
          shader(gl.FRAGMENT_SHADER,`precision mediump float;varying mediump vec3 colour;
            void main(){gl_FragColor=vec4(min(colour,vec3(.99)),1.);}`);
          gl.linkProgram(program);
          if(gl.getProgramParameter(program,gl.LINK_STATUS)){
            previewGL={surface,gl,program,buffer:gl.createBuffer(),view:gl.getUniformLocation(program,"view"),
              p:gl.getAttribLocation(program,"p"),ink:gl.getAttribLocation(program,"ink")};
          }
        }
      }catch{ /* canvas fallback below */ }
    }
    if(!previewGL||previewGL.gl.isContextLost())return false;
    const {surface,gl,program,buffer,view,p,ink}=previewGL;
    if(surface.width!==w||surface.height!==h){surface.width=w;surface.height=h;}
    gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);gl.useProgram(program);
    gl.uniform3f(view,Math.cos(angle),Math.sin(angle),h/w);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STREAM_DRAW);
    gl.enableVertexAttribArray(p);gl.enableVertexAttribArray(ink);
    gl.vertexAttribPointer(p,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(ink,3,gl.FLOAT,false,24,12);
    gl.drawArrays(gl.TRIANGLES,0,data.length/6);
    g.drawImage(surface,0,0);return true;
  }

  function preview(canvas,input,angle,dani=false) {
    const g=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
    const bg=g.createLinearGradient(0,0,w,h);
    bg.addColorStop(0,"#332442");bg.addColorStop(.58,"#625371");bg.addColorStop(1,"#274951");
    g.fillStyle=bg;g.fillRect(0,0,w,h);
    const halo=g.createRadialGradient(w*.50,h*.36,0,w*.5,h*.45,h*.68);
    halo.addColorStop(0,"#f8cb9335");halo.addColorStop(1,"#00000000");g.fillStyle=halo;g.fillRect(0,0,w,h);
    const shade=g.createRadialGradient(w/2,h*.865,1,w/2,h*.865,w*.25);
    shade.addColorStop(0,"#150f2acc");shade.addColorStop(1,"#150f2a00");
    g.save();g.translate(w/2,h*.865);g.scale(1,.21);g.translate(-w/2,-h*.865);
    g.fillStyle=shade;g.fillRect(w*.2,h*.865-w*.3,w*.6,w*.6);g.restore();
    const data=mesh(input,0,dani);
    if(paintSculpt(g,w,h,data,angle))return;
    const cx=Math.cos(angle),sx=Math.sin(angle), scale=h*.435;
    const project=(x,y,z)=>[w/2+(x*cx-z*sx)*scale,h*.865-y*scale+(z*cx+x*sx)*scale*.17,z*cx+x*sx+y*.12];
    const faces=[];
    for(let i=0;i<data.length;i+=18) {
      const a=project(data[i],data[i+1],data[i+2]),b=project(data[i+6],data[i+7],data[i+8]),c=project(data[i+12],data[i+13],data[i+14]);
      if ((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]) <= 0) continue;
      faces.push({a,b,c,z:(a[2]+b[2]+c[2])/3,rgb:[data[i+3],data[i+4],data[i+5]]});
    }
    faces.sort((a,b)=>b.z-a.z);
    for(const {a,b,c,rgb} of faces){
      g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.lineTo(c[0],c[1]);g.closePath();
      g.fillStyle=`rgb(${rgb.map(n=>Math.round(Math.min(1,n)*255)).join(",")})`;
      g.fill();g.strokeStyle=g.fillStyle;g.lineWidth=.6;g.stroke();
    }
  }
  // Dieselbe Figur von vorn ohne Hintergrund, für den Messe-Monitor. null, wenn das Gerät sie nicht zeichnen kann.
  function cutout(input) {
    const canvas=document.createElement("canvas");canvas.width=360;canvas.height=400;
    return paintSculpt(canvas.getContext("2d"),360,400,mesh(input,0,false),0)?canvas:null;
  }
  return {normalize,mesh,preview,cutout,fallback,detailSlots,fitsVertexBuffer};
})();
