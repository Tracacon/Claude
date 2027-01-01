import {expect,it,vi} from 'vitest';
import {publishDeskDisplay,subscribeDeskDisplay} from '@/lib/desk-handoff-display';
it('lokaler QR bleibt bis nächste Ausgabe, niemals in anderem Event/Probe, nach Wechsel leer',()=>{
 vi.stubGlobal('window',new EventTarget());const event='demo',one={number:1,qr:'data:image/png;base64,AAAA'},two={number:2,qr:'data:image/png;base64,BBBB'};
 const seen:unknown[]=[],other:unknown[]=[],entry:unknown[]=[];const a=subscribeDeskDisplay(event,false,x=>seen.push(x));const b=subscribeDeskDisplay(event,true,x=>other.push(x));const d=subscribeDeskDisplay(event,false,x=>entry.push(x),"entry");
 try{publishDeskDisplay(event,false,one);expect(seen.at(-1)).toEqual(one);const late:unknown[]=[];const c=subscribeDeskDisplay(event,false,x=>late.push(x));try{expect(late.at(-1)).toEqual(one);publishDeskDisplay(event,false,two);expect(seen.at(-1)).toEqual(two);expect(late.at(-1)).toEqual(two);expect(other).toEqual([]);expect(entry).toEqual([]);publishDeskDisplay(event,false,{number:3,to:4,qr:one.qr},"entry");expect(entry.at(-1)).toMatchObject({number:3,to:4});expect(seen.at(-1)).toEqual(two);publishDeskDisplay(event,false,null);expect(seen.at(-1)).toBeNull();expect(late.at(-1)).toBeNull();}finally{c();}}finally{a();b();d();vi.unstubAllGlobals();}
});
