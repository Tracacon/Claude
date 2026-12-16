/* A confirmed paper figure is a light, transparent sprite, not the original photo. */
globalThis.TourPicture=(()=>{
  const path=value=>typeof value==="string"&&/^\/api\/rundgang\/figurbild\/[0-9a-f-]{36}$/.test(value)?value:null;
  // Eigene Figur nur auf diesem Gerät (Sicherung, falls das Speichern im Konto scheitert).
  const local=value=>typeof value==="string"&&value.length<100_000&&/^data:image\/(webp|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)?value:null;
  const images=new Map();
  function get(source){
    if(!path(source)&&!local(source))return null;
    let image=images.get(source);
    if(!image){
      if(images.size>=100)images.delete(images.keys().next().value);
      image=new Image();image.decoding="async";image.src=source;images.set(source,image);
    }
    return image.complete&&image.naturalWidth?image:null;
  }
  async function draft(blob,fromAI=false){
    if(!blob || blob.size>18_000_000 || (!fromAI&&!["image/png","image/jpeg","image/webp"].includes(blob.type)))throw Error("Bildformat");
    const address=URL.createObjectURL(blob);
    try{
      const image=new Image();image.src=address;await image.decode();
      if(image.naturalWidth<48||image.naturalHeight<48||image.naturalWidth*image.naturalHeight>48_000_000)throw Error("Bildgröße");
      const canvas=document.createElement("canvas");
      const scale=Math.min(1,420/Math.max(image.naturalWidth,image.naturalHeight));
      canvas.width=Math.round(image.naturalWidth*scale);canvas.height=Math.round(image.naturalHeight*scale);
      const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(image,0,0,canvas.width,canvas.height);
      const {width:w,height:h}=canvas, pixels=ctx.getImageData(0,0,w,h), p=pixels.data;
      // Prefer real transparency when the provider supplies it; do not strip colours again.
      // Require substantial clear canvas and clear corners, not stray single alpha pixels.
      let clearPixels=0;
      if(fromAI)for(let i=3;i<p.length;i+=4)if(p[i]<=12)clearPixels++;
      const corners=[0,w-1,(h-1)*w,w*h-1];
      const nativeAlpha=clearPixels>=w*h*.06&&corners.filter(i=>p[i*4+3]<=12).length>=3;
      if(fromAI&&!nativeAlpha){
        // Only remove green connected to the outside, not an enclosed green shirt or accessory.
        const seen=new Uint8Array(w*h), todo=[];
        const touch=i=>{
          if(seen[i])return;
          seen[i]=1;
          const n=i*4,[r,g,b]=[p[n],p[n+1],p[n+2]];
          if(g>95&&g>r*1.35+10&&g>b*1.25+10){p[n+3]=0;todo.push(i);}
        };
        for(let x=0;x<w;x++){touch(x);touch((h-1)*w+x);}
        for(let y=0;y<h;y++){touch(y*w);touch(y*w+w-1);}
        for(let i=0;i<todo.length;i++){
          const cell=todo[i],x=cell%w,y=Math.floor(cell/w);
          if(x)touch(cell-1);if(x+1<w)touch(cell+1);if(y)touch(cell-w);if(y+1<h)touch(cell+w);
        }
        if(todo.length<w*h*.13||todo.length>w*h*.95)throw Error("Nicht freistellbar");
        ctx.putImageData(pixels,0,0);
      }
      let left=w,right=-1,top=h,bottom=-1,clear=0;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(p[(y*w+x)*4+3]>35){
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      }else clear++;
      if(right-left<20||bottom-top<20)throw Error("Keine Figur sichtbar");
      const out=document.createElement("canvas");out.width=right-left+1;out.height=bottom-top+1;
      out.getContext("2d").drawImage(canvas,left,top,out.width,out.height,0,0,out.width,out.height);
      const prefix="data:image/webp;base64,";
      const limit=99_000;
      let target=out, format="image/webp";
      for(const maxEdge of [420,360,300,240,192,144,96,64]){
        const edge=Math.max(out.width,out.height);
        if(maxEdge<edge){
          const width=Math.max(1,Math.round(out.width*maxEdge/edge));
          const height=Math.max(1,Math.round(out.height*maxEdge/edge));
          if(target.width===width&&target.height===height)continue;
          target=document.createElement("canvas");
          target.width=width;target.height=height;
          const render=target.getContext("2d");
          render.imageSmoothingQuality="high";
          // Scale from the original crop each time; preserve shape and alpha.
          render.drawImage(out,0,0,width,height);
        }else if(target!==out||maxEdge!==420)continue;
        for(const q of [.89,.72,.57,.42]){
          const data=target.toDataURL(format,q);
          if(data.startsWith(prefix)&&format==="image/webp"){
            if(data.length<limit)return {src:data,transparent:clear>w*h*.01};
          }else if(data.startsWith("data:image/png;base64,")){
            // Some browsers silently substitute PNG. Keep the transparency and
            // retry with fewer pixels, since PNG ignores the quality setting.
            format="image/png";
            if(data.length<limit)return {src:data,transparent:clear>w*h*.01};
            break;
          }else throw Error("Die App konnte das fertige Figurenbild nicht speichern. Deine bisherige Figur bleibt. (FOTO-FORMAT)");
        }
      }
      throw Error("Die App konnte das fertige Figurenbild nicht klein genug speichern. Deine bisherige Figur bleibt. (FOTO-BILDGROESSE)");
    }finally{URL.revokeObjectURL(address);}
  }
  return {path,local,get,draft};
})();
