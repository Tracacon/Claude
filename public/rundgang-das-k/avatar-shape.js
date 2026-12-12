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
  function parts(input,phase=0){
    const a=normalize(input), shirt=tones[a.shirt], skin=skins[a.skin], hair=hairs[a.hair];
    const b=(x,y,z,w,h,d,c)=>[x,y,z,w,h,d,c];
    return [
      b(-.21,.06,-.12+phase,.19,.56,.235,"#39354b"),b(.02,.06,-.12-phase,.19,.56,.235,"#39354b"),
      b(-.22,0,-.17+phase,.22,.11,.29,"#242637"),b(0,0,-.17-phase,.22,.11,.29,"#242637"),
      b(-.26,.59,-.15,.52,.52,.3,shirt),b(-.24,.59,-.153,.48,.12,.306,"#48344e"),
      b(-.38,.71,-.09-phase*.55,.13,.34,.19,shirt),b(.25,.71,-.09+phase*.55,.13,.34,.19,shirt),
      b(-.38,.61,-.09-phase*.55,.13,.115,.19,skin),b(.25,.61,-.09+phase*.55,.13,.115,.19,skin),
      b(-.094,1.05,-.08,.188,.14,.16,skin),
      b(-.16,1.13,-.14,.32,.045,.30,skin),
      b(-.206,1.17,-.184,.412,.055,.372,skin),
      b(-.244,1.224,-.207,.488,.214,.408,skin),
      b(-.219,1.438,-.185,.438,.064,.375,skin),
      b(-.166,1.5,-.137,.332,.062,.293,hair),
      b(-.209,1.451,-.190,.418,.061,.41,hair),
      b(-.224,a.style==="lang"?1.13:1.28,.115,.448,a.style==="lang"?.38:.23,.095,hair),
      ...(a.style==="lang"?[b(-.255,1.105,-.145,.052,.39,.35,hair),b(.2,1.105,-.145,.052,.39,.35,hair)]:[]),
      ...(a.style==="lockig"?[b(-.25,1.49,-.16,.22,.135,.36,hair),b(.027,1.47,-.21,.22,.14,.4,hair)]:[]),
      ...(a.style==="kappe"?[b(-.254,1.47,-.236,.508,.145,.465,shirt),b(-.211,1.46,-.369,.422,.034,.2,shirt)]:[]),
      b(-.155,1.31,-.214,.139,.111,.011,"#fff4dd"),
      b(.016,1.31,-.214,.139,.111,.011,"#fff4dd"),
      b(-.093,1.343,-.227,.037,.053,.009,"#302630"),
      b(.057,1.343,-.227,.037,.053,.009,"#302630"),
      b(-.067,1.254,-.216,.134,.023,.009,"#824753"),
      b(-.009,.719,-.154,.019,.34,.006,"#4c334f"),
      ...(a.glasses?[b(-.18,1.397,-.225,.36,.025,.02,"#402d41"),b(-.18,1.308,-.225,.13,.023,.02,"#402d41"),b(.05,1.308,-.225,.13,.023,.02,"#402d41"),
      ...[-.18,-.072,.05,.158].map(x=>b(x,1.322,-.225,.02,.08,.02,"#402d41"))]:[]),
    ];
  }
  function preview(canvas,input,angle){
    const g=canvas.getContext("2d"), w=canvas.width,h=canvas.height;
    g.clearRect(0,0,w,h);g.fillStyle="#f1e4ce";g.fillRect(0,0,w,h);
    g.fillStyle="#d6c3ad";g.beginPath();g.ellipse(w/2,h*.85,w*.227,h*.035,0,0,Math.PI*2);g.fill();
    const cx=Math.cos(angle),sx=Math.sin(angle), scale=h*.42;
    const project=([x,y,z])=>[w/2+(x*cx-z*sx)*scale,h*.85-y*scale+(z*cx+x*sx)*scale*.18,z*cx+x*sx+y*.06];
    const faces=[];
    for(const [x,y,z,dx,dy,dz,color] of parts(input)){
      const p=[[x,y,z],[x+dx,y,z],[x+dx,y,z+dz],[x,y,z+dz],[x,y+dy,z],[x+dx,y+dy,z],[x+dx,y+dy,z+dz],[x,y+dy,z+dz]].map(project);
      for(const [ids,shade] of [[[0,1,5,4],0],[[3,2,6,7],.15],[[0,3,7,4],.17],[[1,2,6,5],.1],[[4,5,6,7],0]]){
        const poly=ids.map(i=>p[i]);faces.push({poly,z:poly.reduce((sum,v)=>sum+v[2],0)/4,color,shade});
      }
    }
    faces.sort((a,b)=>b.z-a.z);
    for(const face of faces){
      g.beginPath();face.poly.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.closePath();
      g.fillStyle=face.color;g.fill();
      if(face.shade){g.fillStyle="rgba(33,22,44,"+face.shade+")";g.fill();}
    }
  }
  return {normalize,parts,preview,fallback};
})();
