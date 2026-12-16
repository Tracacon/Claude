const pngSignature=[137,80,78,71,13,10,26,10];
const textMetadata=new Set(["tEXt","zTXt","iTXt","eXIf","acTL","fcTL","fdAT"]);
const tag=(bytes,offset)=>String.fromCharCode(...bytes.subarray(offset,offset+4));

/** WebP bleibt wie bisher; kleine, stehende PNGs von jedem Browser (auch iPhone-Safari) sind erlaubt. */
export function figureImageType(bytes){
  if(!bytes||bytes.length<20||bytes.length>75_000)return null;
  if(tag(bytes,0)==="RIFF"&&tag(bytes,8)==="WEBP")return "image/webp";
  if(bytes.length<57||!pngSignature.every((n,i)=>bytes[i]===n)||tag(bytes,12)!=="IHDR")return null;
  const h=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const width=h.getUint32(16),height=h.getUint32(20);
  // Jede Farbtiefe/Farbart, keine Animation. Zusatzblöcke (Kleinbuchstabe vorn) sind erlaubt, denn die Datei
  // wird nur als Bild mit sperrendem Schutz (nosniff, sandbox) ausgeliefert.
  if(h.getUint32(8)!==13||width<1||width>420||height<1||height>420||![8,16].includes(bytes[24])||
     ![0,2,4,6].includes(bytes[25])||bytes[26]!==0||bytes[27]!==0||bytes[28]>1)return null;
  let offset=33,idat=false;
  while(offset+12<=bytes.length){
    const len=h.getUint32(offset),kind=tag(bytes,offset+4),end=offset+12+len;
    if(end>bytes.length)return null;
    if(kind==="IEND")return idat&&len===0&&end===bytes.length?"image/png":null;
    if(kind==="IDAT")idat||=len>0;
    else if(textMetadata.has(kind))return null;
    else if(!(kind[0]>="a"&&kind[0]<="z")&&kind!=="PLTE")return null;
    offset=end;
  }
  return null;
}
