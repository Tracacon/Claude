import {createHmac,timingSafeEqual} from "node:crypto";
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const SECRET=/^[a-f0-9]{64}$/;
function sign(value:string,key:string){return createHmac("sha256",key).update(`hall-guest:v1:${value}`).digest("hex");}
export function issueHallGuestToken(event:string,secret:string,expires:number,key:string){
  const value=`${event}.${secret}.${expires}`;
  return `${value}.${sign(value,key)}`;
}
export function verifyHallGuestToken(value:string|undefined,key:string,now=Date.now()){
  if(!value||!key||value.length>200)return null;
  const [event,secret,raw,sig,...rest]=value.split(".");
  const expires=Number(raw);
  if(rest.length||!UUID.test(event??"")||!SECRET.test(secret??"")||!/^\d{13}$/.test(raw??"")||!SECRET.test(sig??"")||!Number.isSafeInteger(expires)||expires<=now||expires>now+12*3600_000)return null;
  if(!timingSafeEqual(Buffer.from(sig,"hex"),Buffer.from(sign(`${event}.${secret}.${raw}`,key),"hex")))return null;
  return {event,secret,expires};
}
