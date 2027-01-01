export type RemoteMonitorError={error:"missing"|"forbidden"|"unavailable"|"busy";code?:string};
export type RemoteMonitorState={
 handoff:{number:number;to:number;code:string}|null;
 notice:boolean;sound:boolean|null;volume:number|null;connected:boolean;full:boolean;offline:boolean;
};
export function remoteHandoffPath(locale:string,event:string,rehearsal:boolean,lane:"desk"|"entry",code:string){
 if(!/^[A-F0-9]{24}$/.test(code)||!["de","en"].includes(locale)||!/^[0-9a-f-]{36}$/i.test(event))return null;
 const query=[rehearsal?"probe=1":"",lane==="desk"?"tageskasse=1":""].filter(Boolean).join("&");
 return `/${locale}/einlass/${event}${query?"?"+query:""}#${lane==="desk"?"uebergabe":"einlass"}=${code}`;
}
export function publicMonitorPath(locale:string,event:string){return `/${locale}/einlass/${event}?live=1`;}
