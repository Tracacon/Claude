import {beforeEach,expect,it,vi} from "vitest";
import {GET} from "@/app/api/catering/[event]/[item]/photo/route";
const {rpc,download,from}=vi.hoisted(()=>{
 const rpc=vi.fn(),download=vi.fn();
 return {rpc,download,from:vi.fn(()=>({download}))};
});
vi.mock("@/lib/supabase/server",()=>({createClient:async()=>({rpc,storage:{from}})}));
const event="c770cd6b-d38a-4269-ab29-d157e2c71f03",item="00000000-0000-4000-8000-00000000f001";
const version="00000000-0000-4000-8000-00000000f002.jpg",path=event+"/"+version;
const response=(query="")=>GET(new Request("https://example.test/api/catering/"+event+"/"+item+"/photo"+query),{params:Promise.resolve({event,item})});
beforeEach(()=>{rpc.mockReset();download.mockReset();from.mockClear();});
it("denies role/event access without touching storage and has no shared cache",async()=>{
 rpc.mockResolvedValue({data:null,error:{code:"42501"}});
 const r=await response();
 expect(r.status).toBe(404);expect(r.headers.get("Cache-Control")).toContain("no-store");
 expect(rpc).toHaveBeenCalledWith("catering_photo_path",{p_event:event,p_item:item});
 expect(download).not.toHaveBeenCalled();
});
it("uses authenticated storage only for current server-resolved photo, never arbitrary client paths",async()=>{
 rpc.mockResolvedValue({data:path,error:null});
 download.mockResolvedValue({data:new Blob([Uint8Array.from([255,216,1,255,217])]),error:null});
 const stale=await response("?v=old.jpg");
 expect(stale.status).toBe(404);expect(download).not.toHaveBeenCalled();
 const r=await response("?v="+version);
 expect(r.status).toBe(200);expect(r.headers.get("Content-Type")).toBe("image/jpeg");
 expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
 expect(from).toHaveBeenCalledWith("catering-photos");expect(download).toHaveBeenCalledWith(path);
});
it("rejects foreign path, invalid bytes, and missing storage objects",async()=>{
 rpc.mockResolvedValue({data:"other-event/x.jpg",error:null});
 expect((await response()).status).toBe(404);expect(download).not.toHaveBeenCalled();
 rpc.mockResolvedValue({data:path,error:null});
 download.mockResolvedValue({data:new Blob(["<svg/>"]),error:null});
 expect((await response()).status).toBe(404);
 download.mockResolvedValue({data:null,error:{message:"missing"}});
 expect((await response()).status).toBe(404);
});
