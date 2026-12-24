import { describe, expect, it } from "vitest";
import { DEMO_PREFIX, frameFor, initialDemo, reduceDemo, type DemoState, type Lane } from "@/lib/self-check-in-demo";

const scan = (state: DemoState, id: string, lane: Lane = 0, at = 1000) => reduceDemo(state, { type:"scan", code:DEMO_PREFIX+id, lane, at });
const time = (state: DemoState, minutes: number) => reduceDemo(state,{type:"time",minutes});
describe("Scanplatz-Probe", () => {
  it("lässt ein Early-Access-Ticket erst ab 10:00 zu",()=>{
    const early=scan(time(initialDemo(),599),"EA18");
    expect(early.results[0].status).toBe("tooEarly");
    expect(early.used).toEqual({});
    expect(scan(time(early,600),"EA18").results[0].status).toBe("accepted");
  });
  it.each([["REG18",660],["REG12",660],["REG0",660],["LATE18",840]])("entwertet %s nicht vor der Einlasszeit", (id,minutes)=>{
    const early=scan(time(initialDemo(),minutes-1),id);
    expect(early.results[0].status).toBe("tooEarly");
    expect(early.used).toEqual({});
    expect(scan(time(early,minutes),id).results[0].status).toBe("accepted");
  });
  it("erkennt dieselbe Vorlage an beiden Stationen; kein zweiter Zutritt",()=>{
    const s=scan(initialDemo(),"EA18");
    const duplicate=scan(s,"EA18",1);
    expect(duplicate.results[1]).toMatchObject({status:"duplicate",firstLane:0,age:"adult",tier:"early"});
    expect(duplicate.used).toEqual(s.used);
  });
  it("zeigt die Altersklasse des Tickets",()=>{
    const s=scan(time(initialDemo(),660),"REG12");
    expect(s.results[0]).toMatchObject({status:"accepted", age:"youth"});
    expect(scan(s,"REG0",1).results[1]).toMatchObject({status:"accepted",age:"child"});
  });
  it("kennt ausschließlich fiktive, explizit definierte Tickets",()=>{
    for(const code of ["", "EA18", "REAL-QR-CODE", DEMO_PREFIX+"EA18-more", DEMO_PREFIX+"UNKNOWN", DEMO_PREFIX+"VOID"]){
      const s=reduceDemo(initialDemo(),{type:"scan",code,lane:0,at:1});
      expect(s.results[0].status).toBe("invalid");
      expect(s.used).toEqual({});
      if (code) expect(JSON.stringify(s)).not.toContain(code);
    }
  });
  it("stoppt bei Einlassstopp und simuliertem Verbindungsausfall",()=>{
    for(const type of ["open","online"] as const){
      const s=reduceDemo(scan(initialDemo(),"EA18"),{type,value:false});
      const result=scan(time(s,660),"REG18",1);
      expect(result.results[1].status).toBe(type==="open"?"stopped":"offline");
      expect(Object.keys(result.used)).toEqual(["EA18"]);
      expect(frameFor(result,1000).lanes.every(x=>x.status===(type==="open"?"stopped":"offline"))).toBe(true);
    }
  });
  it("entfernt die alte grüne Anzeige nach 5 Sekunden, behält die Entwertung",()=>{
    const s=scan(initialDemo(),"EA18",0,1000);
    expect(frameFor(s,5999).lanes[0].status).toBe("accepted");
    expect(frameFor(s,6000).lanes[0].status).toBe("waiting");
    expect(scan(s,"EA18",1,7000).results[1].status).toBe("duplicate");
  });
  it("liefert niemals Ticket-ID oder Code an den Monitor",()=>{
    const state=scan(initialDemo(),"EA18");
    const serialized=JSON.stringify(frameFor(state,1000));
    expect(serialized).not.toContain("EA18");
    expect(serialized).not.toContain(DEMO_PREFIX);
    expect(serialized).not.toContain("used");
  });
  it("verwirft simulierte Freigaben bei Einstellungsänderung und setzt nur die Probe zurück",()=>{
    const s=scan(initialDemo(),"EA18");
    expect(time(s,660).results[0].status).toBe("waiting");
    expect(reduceDemo(s,{type:"reset"})).toEqual(initialDemo());
  });
});
