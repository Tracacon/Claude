import {afterEach, beforeEach, describe,expect,it,vi} from "vitest";
import {rememberWaitlist,waitlistLinks,waitlistHref,type WaitlistLink} from "@/lib/waitlist-links";
import {staffHint,type StaffStationStatus} from "@/lib/staff-station";

const event="9f56f7c7-a1ba-41f0-8d81-120034567890";
const key="tc.desk.wait."+event+".false";
const code="A123456789ABCDEF12345678";
class MemoryStorage implements Storage {
 private m=new Map<string,string>();
 get length(){return this.m.size;}
 clear(){this.m.clear();}
 getItem(k:string){return this.m.get(k)??null;}
 key(i:number){return [...this.m.keys()][i]??null;}
 removeItem(k:string){this.m.delete(k);}
 setItem(k:string,v:string){this.m.set(k,String(v));}
}
const desk:WaitlistLink={event,rehearsal:false,lane:"desk",paid:false};
let storage:MemoryStorage;
beforeEach(()=>{storage=new MemoryStorage();vi.stubGlobal("localStorage",storage);vi.stubGlobal("window",new EventTarget());});
afterEach(()=>vi.unstubAllGlobals());
describe("Meine Warteliste",()=>{
 it("findet alte K- und E-Codes nach Browser-Zurück ohne Geheimnisse in URLs",()=>{
  storage.setItem(key,code);
  storage.setItem("tc.entry.wait."+event+".true",code);
  const links=waitlistLinks(storage);
  expect(links).toEqual([desk,{event,rehearsal:true,lane:"entry",paid:false}]);
  expect(waitlistHref(links[0])).toBe("/einlass/"+event+"?tageskasse=1");
  expect(waitlistHref(links[1])).toBe("/einlass/"+event+"?probe=1");
  expect(JSON.stringify(links)).not.toContain(code);
 });
 it("führt nach bezahlter K-Nummer zum E-QR und lässt K-Poll nicht zurückstufen",()=>{
  storage.setItem(key,code);
  rememberWaitlist(desk);
  rememberWaitlist({...desk,paid:true});
  rememberWaitlist(desk);
  const links=waitlistLinks(storage);
  expect(links).toEqual([{...desk,paid:true}]);
  expect(waitlistHref(links[0])).toBe("/einlass/"+event+"?vonKasse=1");
  expect(storage.getItem(key)).toBe(code);
  expect(storage.getItem("tc.waitlist.links")).not.toContain(code);
 });
 it("beendet einen erledigten Platz ohne Geheimnis zu löschen; neue Ausgabe darf ihn ersetzen",()=>{
  storage.setItem(key,code);
  rememberWaitlist({...desk,paid:true},true);
  expect(waitlistLinks(storage)).toEqual([]);
  rememberWaitlist(desk);
  expect(waitlistLinks(storage)).toEqual([]);
  rememberWaitlist(desk,false,true);
  expect(waitlistLinks(storage)).toEqual([desk]);
 });
 it("schließt Probe und Echtbetrieb nicht zusammen und akzeptiert keine ungültigen Schlüssel",()=>{
  rememberWaitlist({...desk,rehearsal:true});
  storage.setItem(key,"invalid");
  storage.setItem("tc.desk.wait.bad.false",code);
  expect(waitlistLinks(storage)).toEqual([{...desk,rehearsal:true}]);
 });
 it("verbundene Konten erhalten ohne privaten Gerätecode eine Rückkehrroute erst nach bestätigtem Status",()=>{
  expect(waitlistLinks(storage)).toEqual([]);
  rememberWaitlist({...desk,paid:true});
  expect(waitlistLinks(storage)).toEqual([{...desk,paid:true}]);
 });
});
describe("Team-Auftrag",()=>{
 const s:StaffStationStatus={deskMode:"cash",entryMode:"open",occupancy:"ok",canIssueDesk:false,entryDigital:true,inside:300,capacity:800};
 it("zeigt genau serverseitig freigegebenen Modus",()=>{
  expect(staffHint(null,"desk")).toBe("offline");
  expect(staffHint(s,"desk")).toBe("cash");
  expect(staffHint({...s,deskMode:"waitlist",canIssueDesk:true},"desk")).toBe("waitlist");
  expect(staffHint({...s,deskMode:"waitlist",canIssueDesk:false},"desk")).toBe("closed");
  expect(staffHint({...s,deskMode:"locked"},"desk")).toBe("locked");
 });
 it("offener Einlass ist bei voller oder unbekannter Belegung kein Freigabesignal",()=>{
  expect(staffHint(s,"entry")).toBe("entryOpen");
  expect(staffHint({...s,occupancy:"unknown"},"entry")).toBe("entryCheck");
  expect(staffHint({...s,occupancy:"full"},"entry")).toBe("entryCheck");
  expect(staffHint({...s,entryMode:"paused"},"entry")).toBe("entryPaused");
 });
});
