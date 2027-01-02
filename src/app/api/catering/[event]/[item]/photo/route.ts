import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { CATERING_PHOTO_BUCKET, MAX_CATERING_PHOTO_BYTES, validJpeg } from "@/lib/catering-photo";

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Vary": "Cookie",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};
export async function GET(request: Request, { params }: RouteContext<"/api/catering/[event]/[item]/photo">) {
  const { event, item } = await params;
  if (!z.uuid().safeParse(event).success || !z.uuid().safeParse(item).success) return new Response(null,{status:404,headers});
  try {
    const supabase = await createClient();
    const { data: path, error } = await supabase.rpc("catering_photo_path",{p_event:event,p_item:item});
    if (error || typeof path !== "string" || !path.startsWith(event+"/")) return new Response(null,{status:404,headers});
    const version=new URL(request.url).searchParams.get("v");
    if(version!==null && version!==path.split("/").pop())return new Response(null,{status:404,headers});
    // User session and Storage RLS, not a bypassing service credential.
    const { data, error: storageError } = await supabase.storage.from(CATERING_PHOTO_BUCKET).download(path);
    if (storageError || !data || data.size>MAX_CATERING_PHOTO_BYTES) return new Response(null,{status:404,headers});
    const bytes=await data.arrayBuffer();
    if (!validJpeg(new Uint8Array(bytes))) return new Response(null,{status:404,headers});
    return new Response(bytes,{headers:{...headers,"Content-Type":"image/jpeg"}});
  } catch {
    return new Response(null,{status:503,headers});
  }
}
