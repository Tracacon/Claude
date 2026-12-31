import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { EntryState } from "@/lib/entry-state";
import { entryTime } from "@/lib/entry-state";
import { parkScene, parkSeconds, type ParkTimes } from "@/lib/park-monitor";

vi.mock("next-intl", () => ({ useTranslations: () => (key:string) => key }));
vi.mock("@/components/entry/park-friends", () => ({ ParkFriends: () => null }));
const { DeskStage } = await import("@/components/entry/desk-stage");
const { ParkStage } = await import("@/components/entry/park-stage");
const qr = "data:image/png;base64,AAAA";
const entryQr = "data:image/png;base64,BBBB";
const eventId = "test";
const base:EntryState={serverNow:"",stopUntil:null,initialSeconds:0,adjustmentMinutes:0,revision:0,hasQueue:false,calledThrough:0,lastCallFrom:0};
const times:ParkTimes={early:"10:00",regular:"11:00",late:"14:00",ends:"18:00"};
const desk = (state:EntryState|null, enabled=false, rehearsal=false) => renderToStaticMarkup(React.createElement(DeskStage,{setup:{eventId,eventName:"Test",rehearsal,guestQr:qr,digitalWait:enabled},live:{state,offline:false,time:entryTime(state,0)}}));
const park = (clock:string, offset: -1|0|1=0, state:EntryState=base) => {const seconds=parkSeconds(clock);return renderToStaticMarkup(React.createElement(ParkStage,{eventId,eventName:"Test",dayLabel:"Sonntag",times,rehearsal:false,state,time:entryTime(state,0),scene:{seconds,...parkScene(times,seconds,{hold:!!state.capacityHold,closed:state.closed===true,live:true},offset)},guestQr:entryQr,deskWaitQr:qr,party:0}));};

describe("Öffentlicher Status-QR dauerhaft sichtbar",()=>{
 it.each([null,base,{...base,closed:true},{...base,capacityHold:true},{...base,cashManaged:true,cashCurrent:1}])("Tageskasse ohne digitale Freigabe: %j",state=>{const html=desk(state);expect(html).toContain('data-qr="true"');expect(html).toContain(qr);expect(html).toContain('monitorStatusQr');});
 it("Probe und aktivierter Warteplatz verwenden denselben sichtbaren QR",()=>{expect(desk(base,false,true)).toContain(qr);expect(desk(base,true)).toContain('monitorQr');});
 it.each([['09:30',0],['09:50',0],['11:00',0],['12:00',0],['12:00',-1]] as const)("Einlassmonitor %s, Offset %s",(at,offset)=>{const html=park(at,offset);expect(html).toContain('data-qr="true"');expect(html).toContain(qr);});
 it("Einlassnummer hat Vorrang, nach Ende keine Kassenwerbung",()=>{expect(park('12:00',0,{...base,hasQueue:true})).toContain(entryQr);expect(park('18:00')).not.toContain(qr);});
});
