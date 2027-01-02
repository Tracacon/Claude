import {expect,it} from "vitest";
import {validCateringSource,validJpeg,cateringPhotoUrl,MAX_CATERING_SOURCE_BYTES,MAX_CATERING_PHOTO_BYTES} from "@/lib/catering-photo";
it("validates source type and bounds, including native HEIC but not SVG",()=>{
 expect(validCateringSource({name:"food.jpg",size:500,type:"image/jpeg"})).toBe(true);
 expect(validCateringSource({name:"food.HEIC",size:500,type:""})).toBe(true);
 expect(validCateringSource({name:"food.svg",size:500,type:"image/svg+xml"})).toBe(false);
 expect(validCateringSource({name:"food.jpg",size:MAX_CATERING_SOURCE_BYTES+1,type:"image/jpeg"})).toBe(false);
});
it("validates encoded JPEG bytes and serves only same-origin item routes",()=>{
 expect(validJpeg(Uint8Array.from([255,216,1,255,217]))).toBe(true);
 expect(validJpeg(Uint8Array.from([255,216,1,2]))).toBe(false);
 expect(validJpeg(new Uint8Array(MAX_CATERING_PHOTO_BYTES+1))).toBe(false);
 expect(cateringPhotoUrl("event","item","https://evil.example/x.jpg")).toBe("/api/catering/event/item/photo?v=x.jpg");
 expect(cateringPhotoUrl("event","item",null)).toBeUndefined();
});
