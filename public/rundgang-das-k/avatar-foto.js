globalThis.TourPhoto=(()=>{
  const brands=new Set(["heic","heix","hevc","hevx","heim","heis","hevm","hevs","mif1","msf1"]);
  async function isHeif(file){
    const header=new Uint8Array(await file.slice(0,128).arrayBuffer());
    const tag=i=>String.fromCharCode(...header.subarray(i,i+4));
    if(header.length<16||tag(4)!=="ftyp")return false;
    const box=new DataView(header.buffer).getUint32(0);
    if(box<16)return false;
    const found=[tag(8)];
    for(let i=16;i+4<=Math.min(box,header.length);i+=4)found.push(tag(i));
    return !found.includes("avif")&&!found.includes("avis")&&found.some(value=>brands.has(value));
  }
  async function nativeImage(file){
    const address=URL.createObjectURL(file);
    try{
      const image=new Image();image.src=address;await image.decode();
      return {image,width:image.naturalWidth,height:image.naturalHeight};
    }finally{URL.revokeObjectURL(address);}
  }
  async function heifImage(file,signal){
    const bytes=await file.arrayBuffer();
    if(signal?.aborted)throw Error("abort");
    return new Promise((resolve,reject)=>{
      const worker=new Worker("/rundgang-das-k/avatar-heic-worker.js?v=1");
      const finish=(error,result)=>{
        clearTimeout(timeout);worker.terminate();signal?.removeEventListener("abort",cancel);
        if(error)reject(error);
        else resolve(result);
      };
      const cancel=()=>finish(Error("abort"));
      const timeout=setTimeout(()=>finish(Error("timeout")),20_000);
      signal?.addEventListener("abort",cancel,{once:true});
      worker.onmessage=({data})=>{
        if(!data||data.error){finish(Error("heic"));return;}
        if(data.bitmap){finish(null,{image:data.bitmap,width:data.width,height:data.height});return;}
        try{
          const source=document.createElement("canvas");
          source.width=data.width;source.height=data.height;
          source.getContext("2d").putImageData(new ImageData(data.pixels,data.width,data.height),0,0);
          finish(null,{image:source,width:data.width,height:data.height});
        }catch(error){finish(error);}
      };
      worker.onerror=()=>finish(Error("heic"));
      try{worker.postMessage(bytes,[bytes]);}catch(error){finish(error);}
    });
  }
  async function resizedJpeg(file,signal){
    if(!file||file.size>18_000_000)throw Error("size");
    const heif=await isHeif(file);
    if(!heif&&!file.type.startsWith("image/"))throw Error("file");
    let source;
    try{source=await nativeImage(heif&&!/^image\/hei[cf]$/.test(file.type)?file.slice(0,file.size,"image/heic"):file);}
    catch(error){
      if(!heif)throw error;
      try{source=await heifImage(file,signal);}catch{throw Error("heic");}
    }
    try{
      const {image,width,height}=source;
      if(width<80||height<80||width*height>65_000_000)throw Error("dimensions");
      const scale=Math.min(1,480/Math.max(width,height));
      const surface=document.createElement("canvas");
      surface.width=Math.max(1,Math.round(width*scale));
      surface.height=Math.max(1,Math.round(height*scale));
      const draw=surface.getContext("2d",{alpha:false});
      if(!draw)throw Error("canvas");
      draw.fillStyle="#fff";draw.fillRect(0,0,surface.width,surface.height);
      draw.drawImage(image,0,0,surface.width,surface.height);
      for(const q of [.84,.65,.46]){
        const blob=await new Promise(resolve=>surface.toBlob(resolve,"image/jpeg",q));
        if(blob?.type==="image/jpeg"&&blob.size>200&&blob.size<=350_000)return blob;
      }
      throw Error("encoding");
    }finally{source?.image?.close?.();}
  }
  return {isHeif,resizedJpeg};
})();
