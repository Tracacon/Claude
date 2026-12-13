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
    const out=[], shirt=dani?"#e9d8b8":tones[a.shirt], skin=skins[a.skin], hair=hairs[a.hair];
    const pants=dani?"#c5b29a":"#39364a", shoe=dani?"#e7d8bc":"#332c42";
    const walk=step/phases, swing=walk*.12;
    const fold="#49354f", dark="#35232d";
    function poly(points,tone) {
      const [a,b,c]=points;
      const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
      const length=Math.hypot(nx,ny,nz)||1;
      const keyLight=Math.max(0,(-.42*nx+.73*ny-.54*nz)/length);
      const bounce=Math.max(0,(.58*nx+.36*ny+.46*nz)/length);
      const rgb=palette(tone,.76+.34*keyLight+.10*bounce);
      for(let i=1;i<points.length-1;i++) for(const p of [points[0],points[i],points[i+1]]) out.push(...p,...rgb);
    }
    // Rings are [centre x, height, centre z, width radius, depth radius].
    const sides=far?4:8;
    function rings(tone,sections,n=sides){
      const shape=sections.map(([x,y,z,rx,rz])=>Array.from({length:n},(_,i)=>{
        const t=(i+.5)*Math.PI*2/n;
        return [x+rx*Math.cos(t),y,z+rz*Math.sin(t)];
      }));
      poly(shape[0],tone);
      for(let row=1;row<shape.length;row++) for(let i=0;i<n;i++){
        const j=(i+1)%n;
        poly([shape[row-1][j],shape[row-1][i],shape[row][i],shape[row][j]],tone);
      }
      poly([...shape.at(-1)].reverse(),tone);
    }
    function oval(x,y,z,rx,ry,rz,tone,n=sides){
      rings(tone,[[x,y-ry,z,rx*.47,rz*.47],[x,y-ry*.63,z,rx*.86,rz*.88],
        [x,y,z,rx,rz],[x,y+ry*.65,z,rx*.85,rz*.86],[x,y+ry,z,rx*.47,rz*.49]],n);
    }
    function appliqué(cx,cy,z,rx,ry,tone,n=10){
      const outline=Array.from({length:n},(_,i)=>[cx+rx*Math.cos(i*2*Math.PI/n),cy+ry*Math.sin(i*2*Math.PI/n),z]);
      poly(outline.reverse(),tone);
    }
    const save=()=>{
      const result=new Float32Array(out);
      if(cache.size>=240) cache.delete(cache.keys().next().value);
      cache.set(key,result);
      return result;
    };
    if(far){
      // A folded silhouette instead of distant face, fingers, trim and ears.
      for(const sign of [-1,1]){
        const x=sign*.125,z=sign*swing;
        rings(pants,[[x,.025,z-.044,.13,.16],[x,.60,0,.132,.108]]);
      }
      rings(shirt,[[0,.54,0,.33,.176],[0,.99,0,.35,.184],[0,1.08,0,.235,.14]]);
      rings(skin,[[0,1.10,0,.18,.134],[0,1.37,-.014,.30,.236],[0,1.48,.01,.28,.218]]);
      rings(dani?"#45404c":hair,[[0,1.44,.023,.34,.23],[0,dani?1.73:1.60,.045,.30,.216]]);
      return save();
    }
    for (const sign of [-1,1]) {
      const x=sign*.125,z=sign*swing, lift=Math.max(0,-sign*walk)*.044;
      rings(shoe,[[x,.019+lift,z-.045,.104,.153],[x,.052+lift,z-.055,.113,.17],[x,.126+lift,z-.023,.094,.132]]);
      rings(pants,[[x,.093+lift,z+.004,.093,.092],[x,.32,z*.6,.103,.109],[x,.561,0,.101,.092]]);
      if(!far) appliqué(x,.08+lift,z-.206,.057,.012,dani?"#f5e8ce":"#d4c7b5",6);
    }
    rings(shirt,[[0,.54,0,.262,.14],[0,.61,0,.28,.155],[0,.93,0,.29,.166],[0,1.035,0,.248,.143],[0,1.078,0,.16,.111]]);
    if(!far){
      // Small layered shapes read like collage seams rather than printed detail.
      appliqué(0,.687,-.155,.132,.066,dani?"#d9c6a4":a.shirt==="weiss"?"#d7cabe":"#5f427a",6);
      appliqué(0,1.004,-.144,.105,.054,dani?"#fff0cc":"#dbcbe4",8);
      appliqué(.125,.896,-.159,.030,.026,dani?"#5b4b47":"#e6d3af",6);
    }
    for (const sign of [-1,1]) {
      const x=sign*.335,z=-sign*swing*.74;
      rings(shirt,[[x+sign*.028,.743,z,.081,.082],[x,.87,z*.49,.105,.107],[x-sign*.079,1.023,0,.104,.107]]);
      oval(x+sign*.028,.703,z,.071,.074,.071,skin,6);
    }
    rings(skin,[[0,1.013,0,.108,.096],[0,1.184,0,.107,.099]]);
    oval(-.26,1.335,0,.071,.082,.061,skin,6);
    oval(.26,1.335,0,.071,.082,.061,skin,6);
    rings(skin,[[0,1.115,-.012,.133,.107],[0,1.184,-.017,.232,.151],[0,1.34,-.014,.269,.197],
      [0,1.468,.001,.259,.198],[0,1.55,.007,.203,.164],[0,1.58,.009,.124,.129]]);
    rings(hair,[[0,1.434,.033,.245,.173],[0,1.515,.008,.28,.216],[0,1.612,.01,.256,.193],[0,1.64,.049,.169,.138]]);
    if(a.style==="lang"){
      for(const sign of [-1,1]) oval(sign*.225,1.308,.061,.089,.242,.151,hair,6);
    }else if(a.style==="lockig"){
      for(const [x,y,z] of [[-.19,1.577,-.02],[-.077,1.633,-.039],[.071,1.628,-.028],[.197,1.577,-.012]]) oval(x,y,z,.095,.073,.15,hair,6);
    }
    if(dani||a.style==="kappe"){
      const top=dani?"#45404c":shirt;
      const bill=dani?"#302c37":fold;
      rings(bill,[[0,1.478,-.022,.324,dani?.246:.239],[0,1.526,-.025,.337,.248]]);
      rings(top,[[0,1.52,.012,.27,.198],[0,1.643,.017,.26,.197],[0,dani?1.762:1.685,.02,.224,.175]]);
      if(!dani) appliqué(0,1.595,-.169,.056,.031,"#ede0c1",6);
    }
    for(const sign of [-1,1]){
      const x=sign*.09;
      if(a.glasses) appliqué(x,1.355,-.209,.09,.08,dark);
      appliqué(x,1.359,-.215,.063,.078,"#fff4e4");
      appliqué(x+sign*.008,1.358,-.217,.019,.027,dark,8);
      if(!far) appliqué(x-.004,1.370,-.219,.006,.007,"#ffffff",6);
      if(!a.glasses&&!far) appliqué(x,1.449,-.199,.05,.012,hair,7);
    }
    if(a.glasses) appliqué(0,1.361,-.213,.036,.011,dark,6);
    if(!far) oval(0,1.281,-.187,.038,.047,.048,skin,6);
    appliqué(0,1.225,-.173,dani?.078:.052,.027,"#714042",10);
    if(dani) appliqué(0,1.232,-.175,.058,.011,"#ffedcd",8);
    return save();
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
  return {normalize,mesh,preview,fallback};
})();
