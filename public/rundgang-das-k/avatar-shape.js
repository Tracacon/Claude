/* One modular model for local preview and in-hall rendering. */
globalThis.TourAvatar = (() => {
  const tones={violett:"#8a58d0",tuerkis:"#369b94",koralle:"#e27665",gelb:"#d9a83b",nacht:"#343848",weiss:"#ede8dd",rosa:"#ef86ba",gruen:"#6fa449",blau:"#5c96d9",rot:"#d64c53",orange:"#e78c42"};
  const hairs={braun:"#43302e",schwarz:"#25222d",blond:"#bf8e46",rot:"#a24238",grau:"#8b8796",rosa:"#e97cad",blau:"#527ec4",gruen:"#639947"};
  const skins={sand:"#e3a978",hell:"#f2c5a6",warm:"#b87555",tief:"#774936"};
  // Only short, finite values are accepted, including from old saved accounts
  // and untrusted WebSocket messages. Legacy cap hairstyles retain their look.
  const options=Object.freeze({
    shirt:Object.keys(tones),hair:Object.keys(hairs),skin:Object.keys(skins),
    style:["kurz","lang","lockig","kahl","iro","kappe"],
    hat:["ohne","cap","beanie","zylinder","krone","hasenohren","zauberhut","horn"],
    height:["klein","normal","gross"],
    top:["jacke","shirt","hoodie","umhang"],
    pattern:["uni","streifen","punkte","stern","herz","blitz"],
    pants:["hose","shorts","latzhose","cargo"],
    pantsColor:["aubergine",...Object.keys(tones)],
    shoes:["sneaker","stiefel","clown","hausschuhe"],
    shoesColor:["dunkel",...Object.keys(tones)],
    accessory:["ohne","fliege","schal","schnurrbart","clownsnase","fluegel","rucksack"],
    hatColor:["passend",...Object.keys(tones)],
  });
  const fallback=Object.freeze({shirt:"violett",hair:"braun",style:"kurz",skin:"sand",glasses:false,
    hat:"ohne",height:"normal",top:"jacke",pattern:"uni",pants:"hose",pantsColor:"aubergine",
    shoes:"sneaker",shoesColor:"dunkel",accessory:"ohne",hatColor:"passend"});
  function normalize(v) {
    const clean={};
    for(const [field,values] of Object.entries(options)){
      clean[field]=values.includes(v?.[field])?v[field]:fallback[field];
    }
    if(v?.style==="kappe"&&!options.hat.includes(v?.hat))clean.hat="cap";
    clean.glasses=v?.glasses===true;
    return clean;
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
    const key=[...Object.values(a),step,dani?1:0,far?1:0].join("|");
    const hit=cache.get(key);
    if(hit){cache.delete(key);cache.set(key,hit);return hit;}
    const out=[], shirt=dani?"#e8c984":tones[a.shirt], skin=skins[a.skin], hair=hairs[a.hair];
    const pants=dani?"#98705a":(tones[a.pantsColor]??"#51405f"),shoe=tones[a.shoesColor]??"#322638",seam="#482e43";
    const hatColor=dani?"#4d3a5a":(tones[a.hatColor]??shirt);
    const hat=dani?"cap":a.hat, bodyHeight=dani?1:({klein:.82,normal:1,gross:1.07}[a.height]);
    const walk=step/phases,swing=walk*.13;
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
      // All shape dimensions are controlled by finite presets, never by a
      // value supplied by a room participant. Feet stay on the floor.
      if(bodyHeight!==1)for(let i=1;i<out.length;i+=6)out[i]*=bodyHeight;
      const result=new Float32Array(out);
      if(cache.size>=240) cache.delete(cache.keys().next().value);
      cache.set(key,result);
      return result;
    };
    const jacket=[[-.34,.38],[.34,.38],[.32,.56],[.22,.91],[.11,.97],[-.11,.97],[-.22,.91],[-.32,.56]];
    const star=(x,y,r1,r2,n=5)=>Array.from({length:n*2},(_,i)=>{
      const angle=Math.PI/2+i*Math.PI/n,r=i%2?r2:r1;
      return [x+r*Math.cos(angle),y+r*Math.sin(angle)];
    });
    function decorateShirt(z,back=false,simple=false){
      const cream="#fff0bc",contrast=a.shirt==="weiss"||a.shirt==="gelb"?"#4d3568":cream;
      if(dani||a.pattern==="uni")return;
      if(a.pattern==="streifen"){
        for(const y of [.5,.63,.76])ink([[-.23,y],[.23,y],[.22,y+.052],[-.22,y+.052]],z,contrast,back);
      }else if(a.pattern==="punkte"){
        for(const [x,y] of [[-.15,.56],[.13,.56],[0,.69],[-.15,.82],[.13,.82]])
          if(!simple||y===.69)ink(ellipse(x,y,.035,.035,8),z,contrast,back);
      }else{
        const symbol=a.pattern==="stern"?star(0,.66,.135,.064):
          a.pattern==="herz"?[[-.15,.69],[-.11,.76],[-.04,.77],[0,.71],[.04,.77],[.11,.76],[.15,.69],[0,.53]]:
          [[.055,.79],[-.10,.66],[-.014,.66],[-.065,.51],[.12,.70],[.03,.70]];
        // Triangulate the concave star and heart around their middle; a
        // normal convex fan would fill the notches.
        if(a.pattern==="stern"||a.pattern==="herz")
          for(let i=0;i<symbol.length;i++)ink([[0,.66],symbol[i],symbol[(i+1)%symbol.length]],z,contrast,back);
        else ink(symbol,z,contrast,back);
      }
    }
    function makeHat(simple=false){
      if(hat==="ohne")return;
      const f=simple?-.23:-.243,b=simple?.255:.267, trim="#e7c7a6";
      const paper=(p,c=hatColor,reverse=c)=>simple?ink(p,f,c):cut(p,f,b,c,reverse,"#44304d");
      if(hat==="cap"){
        const cap=[[-.394,1.49],[.394,1.49],[.341,1.618],[.244,1.711],[.123,1.76],[-.123,1.76],[-.244,1.711],[-.341,1.618]];
        paper(cap);paper([[-.415,1.48],[.415,1.48],[.40,1.53],[-.39,1.53]],dani?"#a65d79":trim);
        if(!simple){cut(ellipse(.02,1.495,.417,.045,12),-.285,.258,dani?"#a65d79":trim,trim,"#6b4556");if(dani)ink(ellipse(.13,1.619,.048,.045,10),-.25,"#f1ce7b");}
      }else if(hat==="beanie"){
        paper([[-.39,1.49],[-.35,1.68],[-.22,1.79],[0,1.83],[.22,1.79],[.35,1.68],[.39,1.49]]);
        paper([[-.41,1.48],[.41,1.48],[.38,1.57],[-.38,1.57]],trim);
        if(!simple)paper(ellipse(0,1.85,.068,.064,10),hatColor);
      }else if(hat==="zylinder"){
        paper([[-.26,1.56],[-.27,1.83],[.27,1.83],[.26,1.56]]);
        paper([[-.45,1.51],[.45,1.51],[.45,1.575],[-.45,1.575]]);
        if(!simple)ink([[-.26,1.585],[.26,1.585],[.26,1.635],[-.26,1.635]],f-.007,trim);
      }else if(hat==="krone"){
        paper([[-.38,1.50],[-.40,1.77],[-.22,1.63],[0,1.84],[.22,1.63],[.40,1.77],[.38,1.50]],"#e6b431");
        if(!simple)for(const x of [-.23,0,.23])ink(ellipse(x,1.56,.035,.035,8),f-.006,hatColor);
      }else if(hat==="hasenohren"){
        for(const sign of [-1,1]){
          paper(ellipse(sign*.20,1.765,.093,.21,10,-sign*.17));
          if(!simple)ink(ellipse(sign*.20,1.80,.043,.125,10,-sign*.17),f-.006,"#f3a5b8");
        }
        paper([[-.32,1.53],[.32,1.53],[.30,1.58],[-.30,1.58]]);
      }else if(hat==="zauberhut"){
        paper([[-.30,1.56],[.04,1.94],[.30,1.56]]);
        paper([[-.45,1.51],[.45,1.51],[.43,1.57],[-.43,1.57]]);
        if(!simple)ink(star(.04,1.69,.048,.024),f-.006,"#f8d972");
      }else if(hat==="horn"){
        paper([[-.1,1.56],[-.03,1.92],[.12,1.56]],"#ffe6b4");
        for(const [x,y] of [[-.14,1.53],[.02,1.52],[.16,1.53]])paper(ellipse(x,y,.08,.08,8),hatColor);
      }
    }
    function makeAccessory(simple=false){
      if(dani||a.accessory==="ohne")return;
      const z=simple?-.143:-.196, c="#ffcb56";
      if(a.accessory==="fliege"){
        ink([[-.15,.91],[0,.85],[-.15,.79]],z,c);ink([[.15,.91],[0,.85],[.15,.79]],z,c);
        if(!simple)ink(ellipse(0,.85,.042,.04,8),z-.003,"#e78c42");
      }else if(a.accessory==="schal"){
        ink([[-.24,.91],[.24,.91],[.20,.82],[-.2,.82]],z,"#d64c53");
        ink([[.09,.86],[.20,.86],[.22,.58],[.11,.58]],z-.003,"#d64c53");
      }else if(a.accessory==="schnurrbart"){
        // Tiny moustache under the nose, not an arbitrary picture.
        for(const sign of [-1,1])ink(ellipse(sign*.065,1.218,.078,.033,8,sign*.25),-.233,hair);
      }else if(a.accessory==="clownsnase"){
        ink(ellipse(0,1.244,.065,.060,10),-.234,"#e04454");
        if(!simple)ink(ellipse(-.023,1.265,.018,.014,7),-.235,"#ffc9ca");
      }else if(a.accessory==="fluegel"){
        for(const sign of [-1,1]){
          const wing=[[sign*.22,.90],[sign*.57,1.21],[sign*.61,.91],[sign*.45,.68],[sign*.24,.65]];
          if(simple)ink(wing,.24,"#a4dbeb",true);else cut(wing,.18,.24,"#a4dbeb","#d4eff5","#8aa9d0");
        }
      }else if(a.accessory==="rucksack"&&!simple){
        cut([[-.24,.41],[.24,.41],[.29,.89],[-.29,.89]],.17,.30,c,c,"#a8613e");
        ink([[-.15,.53],[.15,.53],[.15,.72],[-.15,.72]],.306,"#de9853",true);
      }
    }
    if(far){
      cut(ellipse(0,1.30,.405,.40,9),-.16,.24,skin,hair,hair);
      cut(jacket,-.12,.14,shirt,shirt,shirt);
      cut([[-.31,.04],[.31,.04],[.23,.43],[-.23,.43]],-.109,.095,pants,pants,shoe);
      for(const sign of [-1,1]){
        ink(ellipse(sign*.112,1.33,.102,.127,8,-sign*.38),-.164,"#fff9e8");
        ink(ellipse(sign*.073,1.326,.024,.033,6),-.167,"#251b28");
      }
      if(!dani&&a.style==="lang"){
        for(const sign of [-1,1])ink([[sign*.26,1.43],[sign*.40,1.45],[sign*.39,1.00],[sign*.28,1.08]],-.164,hair);
      }
      for(const sign of [-1,1])ink([[sign*.06,.04],[sign*.28,.04],[sign*.28,.10],[sign*.06,.10]],-.114,shoe);
      decorateShirt(-.132,false,true);
      makeHat(true);makeAccessory(true);
      return save();
    }
    for (const sign of [-1,1]) {
      const x=sign*.147,z=sign*swing,lift=Math.max(0,-sign*walk)*.044;
      const leg=[[x-.105,.083+lift],[x+.105,.083+lift],[x+.089,.45],[x-.089,.45]];
      cut(leg,z-.083,z+.118,a.pants==="shorts"&&!dani?skin:pants,a.pants==="shorts"&&!dani?skin:pants,"#382c42");
      if(a.pants==="shorts"&&!dani)cut([[x-.109,.30],[x+.109,.30],[x+.09,.45],[x-.09,.45]],z-.091,z+.126,pants,pants,"#382c42");
      if(a.pants==="cargo"&&!dani)ink([[x-.062,.25],[x+.062,.25],[x+.062,.34],[x-.062,.34]],z-.086,"#a197a0");
      if(a.shoes==="stiefel"&&!dani){
        cut([[x-.102,.07+lift],[x+.102,.07+lift],[x+.101,.25+lift],[x-.101,.25+lift]],z-.13,z+.12,shoe,shoe,"#211b29");
      }
      const rx=a.shoes==="clown"&&!dani?.184:.144;
      cut(ellipse(x+sign*.026,.084+lift,rx,.069,10),z-.201,z+.11,shoe,shoe,"#211b29");
      ink(ellipse(x+sign*.035,.105+lift,.092,.012,8),z-.203,a.shoes==="hausschuhe"?"#ffb8d2":"#716078");
      if(a.shoes==="hausschuhe"&&!dani)for(const n of [-1,1])
        ink(ellipse(x+n*.034,.135+lift,.026,.043,8),z-.205,"#ffb8d2");
    }
    for (const sign of [-1,1]) {
      const x=sign*.325,z=-sign*swing*.75;
      const sleeve=ellipse(x,a.top==="shirt"&&!dani?.75:.647,.115,a.top==="shirt"&&!dani?.13:.218,12,sign*.40);
      if(a.top==="shirt"&&!dani)cut(ellipse(x+sign*.052,.55,.090,.145,10,sign*.15),z-.104,z+.113,skin,skin,"#754551");
      cut(sleeve,z-.119,z+.138,shirt,shirt,"#654e62");
      cut(ellipse(x+sign*.090,.441,.093,.109,12,sign*.15),z-.136,z+.059,dani?"#a76170":skin,dani?"#a76170":skin,"#754551");
      ink(ellipse(x+sign*.057,.463,.026,.043,8),z-.139,dani?"#d18b90":"#8d574e");
    }
    cut(jacket,-.171,.158,shirt,shirt,"#68404b");
    if(dani||a.top==="jacke"){
      ink([[-.19,.916],[.19,.916],[.10,.762],[0,.801],[-.10,.762]],-.176,dani?"#ab6474":"#e6c6d9");
      ink([[-.013,.401],[.013,.401],[.013,.811],[-.013,.811]],-.177,dani?"#8b5e60":"#8b646c");
      for(const y of [.51,.63,.74])ink(ellipse(.045,y,.019,.019,8),-.178,"#462d43");
      ink([[-.17,.862],[0,.774],[.17,.862],[.10,.931],[-.10,.931]],.161,dani?"#a36172":"#76607b",true);
    }else if(a.top==="hoodie"){
      cut(ellipse(0,.87,.23,.17,12),.161,.217,shirt,shirt,"#654e62");
      ink([[-.16,.54],[.16,.54],[.12,.66],[-.12,.66]],-.18,"#e6c6d9");
      for(const sign of [-1,1])ink([[sign*.065,.89],[sign*.09,.89],[sign*.09,.75],[sign*.065,.75]],-.181,"#e6c6d9");
    }else if(a.top==="umhang"){
      cut([[-.42,.25],[.42,.25],[.22,.90],[-.22,.90]],.164,.181,"#c74c79","#c74c79","#7c355f");
    }else ink([[-.13,.94],[.13,.94],[.10,.85],[-.10,.85]],-.175,skin);
    decorateShirt(-.187);
    if(a.pants==="latzhose"&&!dani){
      ink([[-.21,.40],[.21,.40],[.16,.69],[-.16,.69]],-.19,pants);
      for(const sign of [-1,1]){
        ink([[sign*.14,.65],[sign*.22,.65],[sign*.18,.90],[sign*.11,.90]],-.192,pants);
        ink(ellipse(sign*.13,.68,.022,.022,8),-.194,"#eac165");
      }
    }

    const big=ellipse(0,1.30,.401,.396,24), face=ellipse(0,1.277,.369,.343,24);
    cut(big,-.142,.232,skin,a.style==="kahl"&&!dani?skin:hair,"#9c6352");
    cut(face,-.210,-.141,skin,skin,"#c18a68");
    for(const sign of [-1,1]){
      cut(ellipse(sign*.366,1.243,.056,.073,8),-.104,.043,skin,skin,"#9c6352");
    }
    if(!dani&&a.style!=="kahl"){
      const fringe=[[-.39,1.367],[-.30,1.579],[-.14,1.675],[0,1.696],[.17,1.654],[.32,1.573],[.39,1.42],[.27,1.51],[.04,1.472],[-.15,1.529],[-.30,1.423]];
      ink(fringe,-.216,hair);
      if(a.style==="lang"){
        for(const sign of [-1,1])cut(ellipse(sign*.317,1.184,.100,.219,10,sign*.1),-.09,.207,hair,hair,"#49314a");
      }else if(a.style==="lockig"){
        for(const [x,y] of [[-.27,1.55],[-.15,1.652],[0,1.686],[.145,1.646],[.273,1.55]])ink(ellipse(x,y,.111,.084,12),-.219,hair);
      }else if(a.style==="iro"){
        cut([[-.12,1.52],[-.095,1.84],[-.01,1.91],[.105,1.80],[.14,1.52]],-.22,.20,hair,hair,"#49314a");
      }
    }
    makeHat();
    for(const sign of [-1,1]){
      const x=sign*.103;
      if(a.glasses)ink(ellipse(x,1.315,.138,.164,14,-sign*.38),-.219,"#382338");
      ink(ellipse(x,1.318,.114,.139,16,-sign*.42),-.223,"#fff9ed");
      ink(ellipse(x-sign*.039,1.314,.024,.037,10),-.226,"#261d2a");
    }
    if(a.glasses)ink([[-.064,1.342],[.064,1.342],[.064,1.366],[-.064,1.366]],-.228,"#382338");
    ink([[-.080,1.139],[-.045,1.113],[.017,1.102],[.067,1.124],[.091,1.161],[.031,1.141],[-.025,1.134]],-.222,"#6f3a43");
    if(dani)ink([[-.044,1.138],[.046,1.145],[.027,1.126],[-.028,1.122]],-.224,"#fff4d8");
    makeAccessory();
    return save();
  }

  function heightScale(input,dani=false){return dani?1:({klein:.82,normal:1,gross:1.07}[normalize(input).height]);}
  function tagHeight(input,dani=false){
    const a=normalize(input);
    const top=dani?1.76:({hasenohren:1.98,zauberhut:1.94,horn:1.92,zylinder:1.83,beanie:1.92,krone:1.84,cap:1.76}[a.hat]??(a.style==="iro"?1.91:1.70));
    return Math.max(1.86*heightScale(a,dani),top*heightScale(a,dani)+.12);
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
  function previewFit(data){
    let top=0;
    for(let i=1;i<data.length;i+=6)top=Math.max(top,data[i]);
    return Math.min(1,1.9/Math.max(1,top));
  }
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
            attribute vec3 p;attribute vec3 ink;uniform vec3 view;uniform float fit;varying mediump vec3 colour;
            void main(){
              float x=p.x*view.x-p.z*view.y;
              float z=p.z*view.x+p.x*view.y;
              gl_Position=vec4(x*.87*view.z*fit,p.y*.87*fit-z*.15-.73,z*.48+p.y*.055,1.);
              colour=ink;
            }`);
          shader(gl.FRAGMENT_SHADER,`precision mediump float;varying mediump vec3 colour;
            void main(){gl_FragColor=vec4(min(colour,vec3(.99)),1.);}`);
          gl.linkProgram(program);
          if(gl.getProgramParameter(program,gl.LINK_STATUS)){
            previewGL={surface,gl,program,buffer:gl.createBuffer(),view:gl.getUniformLocation(program,"view"),
              p:gl.getAttribLocation(program,"p"),ink:gl.getAttribLocation(program,"ink"),fit:gl.getUniformLocation(program,"fit")};
          }
        }
      }catch{ /* canvas fallback below */ }
    }
    if(!previewGL||previewGL.gl.isContextLost())return false;
    const {surface,gl,program,buffer,view,p,ink,fit}=previewGL;
    if(surface.width!==w||surface.height!==h){surface.width=w;surface.height=h;}
    gl.viewport(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);gl.useProgram(program);
    gl.uniform3f(view,Math.cos(angle),Math.sin(angle),h/w);
    gl.uniform1f(fit,previewFit(data));
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STREAM_DRAW);
    gl.enableVertexAttribArray(p);gl.enableVertexAttribArray(ink);
    gl.vertexAttribPointer(p,3,gl.FLOAT,false,24,0);gl.vertexAttribPointer(ink,3,gl.FLOAT,false,24,12);
    gl.drawArrays(gl.TRIANGLES,0,data.length/6);
    g.drawImage(surface,0,0);return true;
  }

  // „clear“ lässt den Hintergrund frei: Im Figurenstudio steht die Figur direkt auf der Bühne.
  function preview(canvas,input,angle,dani=false,clear=false) {
    const g=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
    if(clear)g.clearRect(0,0,w,h);else{
    const bg=g.createLinearGradient(0,0,w,h);
    bg.addColorStop(0,"#fbf8f3");bg.addColorStop(.58,"#ffffff");bg.addColorStop(1,"#a6f2f4");
    g.fillStyle=bg;g.fillRect(0,0,w,h);
    const halo=g.createRadialGradient(w*.50,h*.36,0,w*.5,h*.45,h*.68);
    halo.addColorStop(0,"#5ce5e933");halo.addColorStop(1,"#00000000");g.fillStyle=halo;g.fillRect(0,0,w,h);
    }
    const shade=g.createRadialGradient(w/2,h*.865,1,w/2,h*.865,w*.25);
    shade.addColorStop(0,"#120d1766");shade.addColorStop(1,"#120d1700");
    g.save();g.translate(w/2,h*.865);g.scale(1,.21);g.translate(-w/2,-h*.865);
    g.fillStyle=shade;g.fillRect(w*.2,h*.865-w*.3,w*.6,w*.6);g.restore();
    const data=mesh(input,0,dani);
    if(paintSculpt(g,w,h,data,angle))return;
    const cx=Math.cos(angle),sx=Math.sin(angle), scale=h*.435*previewFit(data);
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
  // Kleines Bild für eine Auswahlkachel: ein quadratischer Ausschnitt der ganzen Figur.
  const parts={ganz:[0,1],kopf:[.03,.5],oben:[.02,.72],rumpf:[.36,.46],beine:[.56,.36],fuss:[.7,.22]};
  let sheet;
  function thumb(canvas,input,part="ganz",angle=0){
    sheet??=Object.assign(document.createElement("canvas"),{width:480,height:540});
    preview(sheet,input,angle,false,true);
    const [top,size]=parts[part]??parts.ganz, edge=size*sheet.height, g=canvas.getContext("2d");
    g.clearRect(0,0,canvas.width,canvas.height);
    g.drawImage(sheet,(sheet.width-edge)/2,top*sheet.height,edge,edge,0,0,canvas.width,canvas.height);
  }
  return {normalize,mesh,preview,thumb,cutout,fallback,options,heightScale,tagHeight,detailSlots,fitsVertexBuffer};
})();
