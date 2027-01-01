/** Persönlicher, einmal einlösbarer Übergabe-QR: nur lokal am Tageskassenmonitor. Keine Datenbank/public URL/localStorage. */
export type DeskHandoffDisplay = { number:number; to?:number; qr:string };
type Message={kind:'ask';source:string}|{kind:'display';source:string;value:DeskHandoffDisplay|null};
const source=typeof crypto!=='undefined'&&typeof crypto.randomUUID==='function'?crypto.randomUUID():Math.random().toString(36);
const PREFIX='tracacon-desk-handoff';
const current=new Map<string,DeskHandoffDisplay|null>();
export const deskDisplayKey=(event:string,rehearsal:boolean,lane:"desk"|"entry"="desk")=>`${PREFIX}:${lane}:${event}:${rehearsal}`;
export const validDeskDisplay=(value:unknown):value is DeskHandoffDisplay=>!!value&&typeof value==='object'&&'number'in value&&Number.isInteger(value.number)&&Number(value.number)>0&&'qr'in value&&typeof value.qr==='string'&&value.qr.length<100_000&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(value.qr);
export function publishDeskDisplay(event:string,rehearsal:boolean,value:DeskHandoffDisplay|null,lane:"desk"|"entry"="desk"){
 const key=deskDisplayKey(event,rehearsal,lane);current.set(key,value);
 if(typeof window==='undefined')return;
 window.dispatchEvent(new CustomEvent(key,{detail:value}));
 if(typeof BroadcastChannel!=='undefined'){const c=new BroadcastChannel(key);c.postMessage({kind:'display',source,value} satisfies Message);c.close();}
}
export function subscribeDeskDisplay(event:string,rehearsal:boolean,update:(value:DeskHandoffDisplay|null)=>void,lane:"desk"|"entry"="desk"){
 const key=deskDisplayKey(event,rehearsal,lane);const c=typeof BroadcastChannel!=='undefined'?new BroadcastChannel(key):null;
 const receive=(value:unknown)=>{if(value===null||validDeskDisplay(value))update(value);};
 if(c)c.onmessage=({data}:MessageEvent<Message>)=>{if(!data||data.source===source)return;if(data.kind==='ask'&&current.has(key))c.postMessage({kind:'display',source,value:current.get(key)??null} satisfies Message);else if(data.kind==='display'){current.delete(key);receive(data.value);}};
 const local=(e:Event)=>receive((e as CustomEvent).detail);
 window.addEventListener(key,local);if(current.has(key))receive(current.get(key));else c?.postMessage({kind:'ask',source} satisfies Message);
 return()=>{window.removeEventListener(key,local);c?.close();};
}
