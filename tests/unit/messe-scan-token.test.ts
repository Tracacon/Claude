import { describe, expect, it } from "vitest";
import { issueMesseGrant, messeCodeHash, verifyMesseGrant } from "@/lib/messe-scan-token";
import { checkRateLimit, type RateLimiter } from "@/lib/rate-limit";
const now=Date.now(), key="test-private-key", event="00000000-0000-0000-0000-000000000001";
describe("Messe-Zugang",()=>{
  it("nur signierte, kurzzeitige Browser-Freigaben; Veränderung oder Ablauf abgewiesen",()=>{
    const token=issueMesseGrant(event,now+3600000,key);
    const g=verifyMesseGrant(token,key,now)!;
    expect(g.event).toBe(event); expect(g.guest).toMatch(/^[a-f0-9]{64}$/);
    expect(verifyMesseGrant(token,key,now+3600000)).toBeNull();
    expect(verifyMesseGrant(token,"wrong",now)).toBeNull();
    expect(verifyMesseGrant(token.replace(event,"00000000-0000-0000-0000-000000000002"),key,now)).toBeNull();
    expect(verifyMesseGrant(token,"",now)).toBeNull();
    expect(messeCodeHash("bad")).toBeNull();
    expect(messeCodeHash("a".repeat(32))).toMatch(/^[a-f0-9]{64}$/);
  });
  it("500 gültige Browser teilen ein WLAN, gewöhnliche anonyme Writes bleiben limitiert",async()=>{
    function limiter(max:number): RateLimiter { const counts=new Map<string,number>(); return {async limit({key}) {const n=(counts.get(key)??0)+1;counts.set(key,n);return {success:n<=max};}}; }
    const env={RL_MESSE_SCAN:limiter(30),RL_ANON_WRITE:limiter(120),RL_IP_FLOOD:limiter(4000)};
    const ip="192.0.2.1";
    const responses=await Promise.all(Array.from({length:500},(_,i)=>checkRateLimit(env,{method:"POST",ip,userId:null,messeGuest:String(i)})));
    expect(responses.every(Boolean)).toBe(true);
    for(let i=0;i<120;i++) expect(await checkRateLimit(env,{method:"POST",ip,userId:null})).toBe(true);
    expect(await checkRateLimit(env,{method:"POST",ip,userId:null})).toBe(false);
    for(let i=0;i<29;i++) expect(await checkRateLimit(env,{method:"POST",ip,userId:null,messeGuest:"0"})).toBe(true);
    expect(await checkRateLimit(env,{method:"POST",ip,userId:null,messeGuest:"0"})).toBe(false);
  });
});
