export const CATERING_PHOTO_BUCKET = "catering-photos";
export const MAX_CATERING_PHOTO_BYTES = 524288;
export const MAX_CATERING_SOURCE_BYTES = 20 * 1024 * 1024;
const accepted = new Set(["image/jpeg","image/png","image/webp","image/heic","image/heif","image/heic-sequence","image/heif-sequence"]);
export function validCateringSource(file: Pick<File,"type"|"name"|"size">) {
  return file.size>0 && file.size<=MAX_CATERING_SOURCE_BYTES &&
    (accepted.has(file.type) || (!file.type && /\.(jpg|jpeg|png|webp|heic|heif)$/i.test(file.name)));
}
export function validJpeg(bytes: Uint8Array) {
  return bytes.length>=4 && bytes.length<=MAX_CATERING_PHOTO_BYTES &&
    bytes[0]===0xff && bytes[1]===0xd8 && bytes[bytes.length-2]===0xff && bytes[bytes.length-1]===0xd9;
}
export function cateringPhotoUrl(event:string,item:string,path:string|null|undefined) {
  if (!path) return undefined;
  // Same-origin authenticated image endpoint; version changes on replacement, no signed external URL.
  return `/api/catering/${encodeURIComponent(event)}/${encodeURIComponent(item)}/photo?v=${encodeURIComponent(path.split("/").pop()??"")}`;
}
