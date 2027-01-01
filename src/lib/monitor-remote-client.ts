import type {RemoteMonitorState,RemoteMonitorError} from "@/lib/monitor-remote";
type Scope={event:string;rehearsal:boolean;lane:"desk"|"entry"};
type Heartbeat={full:boolean;offline:boolean;sound?:boolean;volume?:number};
const endpoint=({event,rehearsal,lane}:Scope)=>`/api/einlass/${event}/monitor?lane=${lane}${rehearsal?"&probe=1":""}`;
async function call<T>(scope:Scope,body?:object):Promise<T|RemoteMonitorError>{
 try{
  const r=await fetch(endpoint(scope),{method:body?"POST":"GET",cache:"no-store",credentials:"same-origin",signal:AbortSignal.timeout(8000),...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
  if(r.status===429)return {error:"busy",code:"RATE_LIMIT"};
  const data=await r.json();if(r.ok||typeof data?.error==="string")return data as T|RemoteMonitorError;
  return {error:"unavailable",code:`HTTP_${r.status}`};
 }catch{return {error:"unavailable",code:"CONNECTION"};}
}
export function readRemoteMonitorClient(scope:Scope,heartbeat?:Heartbeat){return call<RemoteMonitorState>(scope,heartbeat?{op:"heartbeat",heartbeat}:undefined);}
export function setRemoteMonitorClient(input:Scope&{action:"notice"|"sound"|"volume"|"clear";value?:number;number?:number}){return call<{ok:true}>(input,{op:"change",action:input.action,value:input.value,number:input.number});}
