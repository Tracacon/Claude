import {expect,it} from "vitest";
import {publicMonitorPath,remoteHandoffPath} from "@/lib/monitor-remote";
import QRCode from "qrcode";
import sharp from "sharp";
import jsQR from "jsqr";
const id="c770cd6b-d38a-4269-ab29-d157e2c71f03",code="A123456789ABCDEF12345678";
it("public live QR never contains handoff, claim, practice or team flags",async()=>{
 const url="https://tracacon-app.sm-f98.workers.dev"+publicMonitorPath("de",id);
 const {data,info}=await sharp(await QRCode.toBuffer(url,{margin:4,width:480})).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 expect(jsQR(new Uint8ClampedArray(data),info.width,info.height)?.data).toBe(url);
 expect(new URL(url).search).toBe("?live=1");expect(new URL(url).hash).toBe("");
});
it("individual remote QR paths remain separate by lane and probe",()=>{
 expect(remoteHandoffPath("de",id,false,"entry",code)).toBe(`/de/einlass/${id}#einlass=${code}`);
 expect(remoteHandoffPath("de",id,true,"desk",code)).toBe(`/de/einlass/${id}?probe=1&tageskasse=1#uebergabe=${code}`);
 expect(remoteHandoffPath("de",id,false,"entry","fake")).toBeNull();
});
