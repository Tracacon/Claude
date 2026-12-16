/* global libheif */
self.onmessage=async({data:bytes})=>{
  let decoder, images, heif;
  try{
    if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<16||bytes.byteLength>18_000_000)throw Error("file");
    importScripts("./vendor/libheif-1.23.7.js");
    heif=await libheif();
    decoder=new heif.HeifDecoder();
    images=decoder.decode(new Uint8Array(bytes));
    const image=images.find(item=>item.is_primary())??images[0];
    if(!image)throw Error("empty");
    const width=image.get_width(),height=image.get_height();
    if(width<80||height<80||width*height>65_000_000)throw Error("dimensions");
    const pixels=new Uint8ClampedArray(width*height*4);
    for(let i=3;i<pixels.length;i+=4)pixels[i]=255;
    const decoded=await new Promise((resolve,reject)=>image.display({data:pixels,width,height},value=>value?resolve(value):reject(Error("decode"))));
    if(typeof OffscreenCanvas!=="undefined"){
      const src=new OffscreenCanvas(width,height);
      const ctx=src.getContext("2d",{alpha:false});
      if(ctx){
        ctx.putImageData(new ImageData(decoded.data,width,height),0,0);
        const scale=Math.min(1,480/Math.max(width,height));
        const out=new OffscreenCanvas(Math.round(width*scale),Math.round(height*scale));
        const draw=out.getContext("2d",{alpha:false});
        if(draw){
          draw.drawImage(src,0,0,out.width,out.height);
          src.width=1;src.height=1;
          const bitmap=out.transferToImageBitmap();
          self.postMessage({bitmap,width:out.width,height:out.height},[bitmap]);return;
        }
      }
    }
    self.postMessage({pixels:decoded.data,width,height},[decoded.data.buffer]);
  }catch{self.postMessage({error:true});}
  finally{
    if(images)for(const image of images)image.free();
    if(decoder?.decoder)heif.heif_context_free(decoder.decoder);
  }
};
