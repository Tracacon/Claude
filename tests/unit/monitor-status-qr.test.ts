import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { EntryState } from "@/lib/entry-state";
import { activeDeskNotice, MONITOR_DEFAULTS, parseMonitorSettings } from "@/lib/monitor-link";
import { entryTime } from "@/lib/entry-state";
import { parkScene, parkSeconds, type ParkTimes } from "@/lib/park-monitor";
import {validDeskDisplay,deskDisplayKey} from "@/lib/desk-handoff-display";
vi.mock("@/lib/actions/monitor-remote",()=>({readRemoteMonitor:vi.fn(),setRemoteMonitor:vi.fn()}));
vi.mock("next-intl", () => ({ useTranslations: () => (key:string,params?:Record<string,number>) => key+(params?JSON.stringify(params):'') }));
vi.mock("@/components/entry/park-friends", () => ({ ParkFriends: () => null }));
const { DeskStage } = await import("@/components/entry/desk-stage");
const { ParkStage } = await import("@/components/entry/park-stage");
const qr = "data:image/png;base64,AAAA", nextQr="data:image/png;base64,CCCC", entryQr="data:image/png;base64,BBBB";
const eventId = "test";
const base:EntryState={serverNow:"",stopUntil:null,initialSeconds:0,adjustmentMinutes:0,revision:0,hasQueue:false,calledThrough:0,lastCallFrom:0};
const times:ParkTimes={early:"10:00",regular:"11:00",late:"14:00",ends:"18:00"};
const desk=(state:EntryState|null,queueNotice=false,offline=false,now=2000,rehearsal=false,handoff:{number:number;qr:string}|null=null)=>renderToStaticMarkup(React.createElement(DeskStage,{setup:{eventId,eventName:"Test",rehearsal,issueWindow:{starts:1000,ends:5000}},live:{state,offline,time:entryTime(state,0)},queueNotice,now,handoff}));
const park = (clock:string, offset:-1|0|1=0, state:EntryState=base) => {const seconds=parkSeconds(clock);return renderToStaticMarkup(React.createElement(ParkStage,{eventId,eventName:"Test",dayLabel:"Sonntag",times,rehearsal:false,state,time:entryTime(state,0),scene:{seconds,...parkScene(times,seconds,{hold:!!state.capacityHold,closed:state.closed===true,live:true},offset)},guestQr:entryQr,party:0}));};
describe("Nur persönlicher QR auf dem Tageskassenmonitor",()=>{
 it.each([null,base,{...base,closed:true},{...base,capacityHold:true},{...base,cashManaged:true,cashCurrent:1}])("kein statischer QR in Kassenstatus %j",state=>expect(desk(state)).toContain('data-qr="false"'));
 it("neue Nummer ersetzt QR, Aufrufmodus und Offline löschen ihn",()=>{const old=desk({...base,closed:true},true,false,2000,false,{number:1,qr});expect(old).toContain(qr);expect(old).toContain('data-mode="handoff"');const next=desk({...base,closed:true},true,false,2000,false,{number:2,qr:nextQr});expect(next).toContain(nextQr);expect(next).not.toContain(qr);expect(desk(base)).not.toContain(nextQr);expect(desk(base,false,true,2000,false,{number:2,qr:nextQr})).not.toContain(nextQr);expect(desk(base,false,false,6000,false,{number:2,qr:nextQr})).not.toContain(nextQr);});
 it.each([['09:30',0],['09:50',0],['11:00',0],['12:00',0],['12:00',-1]] as const)("Einlassmonitor %s, Offset %s ohne Kassen-QR",(at,offset)=>{expect(park(at,offset)).toContain('data-qr="false"');});
 it("ursprünglicher Einlass-QR nur bei tatsächlicher Einlasswarteschlange",()=>{expect(park('12:00',0,{...base,hasQueue:true})).toContain(entryQr);expect(park('18:00')).not.toContain(entryQr);});
 it("Display-Nachricht nur als lokale PNG und mit gültiger Nummer",()=>{expect(validDeskDisplay({number:1,qr})).toBe(true);expect(validDeskDisplay({number:1,qr:'https://example.com'})).toBe(false);expect(validDeskDisplay({number:-1,qr})).toBe(false);expect(deskDisplayKey('a',true)).not.toBe(deskDisplayKey('a',false));});
});
describe("Wartelisten-Anzeige und Wartezeit",()=>{
 it("zeigt bei geschlossener Kasse wahlweise Warteplatz statt geschlossen",()=>{const closed={...base,closed:true,cashManaged:true};expect(desk(closed,false)).toContain('data-mode="closed"');const html=desk(closed,true);expect(html).toContain('data-mode="issuing"');expect(html).toContain('title.issuing');expect(html).toContain('stripIssuing');});
 it("nur bei Verbindung innerhalb der Messe oder in Probe",()=>{expect(desk(null,true)).toContain('data-mode="issuing"');expect(desk({...base,closed:true},true,true)).not.toContain('data-mode="issuing"');expect(desk(null,true,false,6000)).not.toContain('data-mode="issuing"');expect(desk(null,true,false,6000,true)).toContain('data-mode="issuing"');});
 it("Aufruf und Öffnung unverändert, Schätzung ausdrücklich als Schätzung",()=>{expect(desk(base,true)).toContain('data-mode="open"');expect(desk({...base,cashManaged:true,cashCurrent:3},true)).toContain('data-mode="customer"');expect(desk({...base,closed:true,estimatedWaitMinutes:30},true)).toContain('estimatedMinutes');expect(desk({...base,closed:true,estimatedWaitMinutes:30},true,true)).not.toContain('estimatedMinutes');});
 it("trennt Event, Probe und Live; Auswahl verfällt nach 12 Stunden",()=>{const s=parseMonitorSettings(JSON.stringify({...MONITOR_DEFAULTS,deskNotice:{event:eventId,probe:true,at:1000}}));expect(activeDeskNotice(s,eventId,true,2000)).toBe(true);expect(activeDeskNotice(s,eventId,false,2000)).toBe(false);expect(activeDeskNotice(s,'other',true,2000)).toBe(false);expect(activeDeskNotice(s,eventId,true,1000+12*3600_000)).toBe(false);});
});

it("öffentlicher Live-QR bleibt getrennt vom persönlichen QR; persönlicher QR hat vorübergehend Vorrang",()=>{
 const seconds=parkSeconds("12:00"),state={...base,hasQueue:true,entryDigitalWait:true};
 const props={eventId,eventName:"Test",dayLabel:"Sonntag",times,rehearsal:false,state,time:entryTime(state,0),scene:{seconds,...parkScene(times,seconds,{hold:false,closed:false,live:true},0)},guestQr:null,party:0};
 const watch=renderToStaticMarkup(React.createElement(ParkStage,{...props,watchQr:entryQr}));expect(watch).toContain(entryQr);expect(watch).toContain("watchQr");expect(watch).not.toContain(qr);
 const personal=renderToStaticMarkup(React.createElement(ParkStage,{...props,watchQr:entryQr,handoff:{number:1,to:2,qr}}));expect(personal).toContain(qr);expect(personal).not.toContain(entryQr);
 const mobile=renderToStaticMarkup(React.createElement(ParkStage,{...props,publicView:true}));expect(mobile).toContain('data-qr="false"');expect(mobile).not.toContain(entryQr);expect(mobile).not.toContain(qr);
});
