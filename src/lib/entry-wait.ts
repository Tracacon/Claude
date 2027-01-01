export type EntryWaitView={status:'paused'|'waiting'|'called'|'paid_direct'|'finished'|'resolved'|'void';persons:number;paid:boolean;from:number|null;to:number|null;ready:number;admitted:number;deskNumber:number|null;checked?:boolean;source:'door'|'cash'|'sale'|'direct_cash'};
export type EntryWaitStatus=EntryWaitView&{scanCode:string;notify:boolean;at:string};
export const entryRange=(from:number|null,to:number|null)=>from===null?'':from===to||to===null?`E ${from}`:`E ${from}–${to}`;
export const entryScanPayload=(code:string)=>`TRACACON:E:${code}`;
export function entryScanCode(value:string){const s=value.trim().toUpperCase();const m=s.match(/^TRACACON:E:([A-F0-9]{32})$/)??s.match(/^([A-F0-9]{32})$/);return m?.[1]??null;}
