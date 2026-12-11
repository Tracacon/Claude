import { POST_BUCKET } from "@/lib/feed-shared";
import { PHOTO_BUCKET, UUID_PATTERN } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";

const FILE_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?:_t)?\.jpg$/;
const IMAGE_TYPES = new Set(["image/jpeg", "image/webp"]);
const NO_CACHE = { "Cache-Control": "private, no-store", "Vary": "Cookie", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request, { params }: RouteContext<"/api/media/[bucket]/[owner]/[file]">) {
  const { bucket, owner, file } = await params;
  if ((bucket !== PHOTO_BUCKET && bucket !== POST_BUCKET) || !UUID_PATTERN.test(owner) || !FILE_PATTERN.test(file)) {
    return new Response(null, { status: 404, headers: NO_CACHE });
  }

  const supabase = await createClient();
  const path = `${owner}/${file}`;
  // Die explizite Prüfung gilt auch während der Umstellung, solange alte öffentliche Links noch funktionieren.
  const { data: visible, error } = await supabase.rpc("can_read_app_photo", { p_bucket: bucket, p_path: path });
  if (error || visible !== true) return new Response(null, { status: 404, headers: NO_CACHE });

  const { data: photo } = await supabase.storage.from(bucket).download(path, {}, {
    cache: "no-store",
    signal: request.signal,
  });
  if (!photo || !IMAGE_TYPES.has(photo.type)) return new Response(null, { status: 404, headers: NO_CACHE });
  return new Response(photo, {
    headers: {
      "Cache-Control": "private, max-age=300, must-revalidate",
      "Vary": "Cookie",
      "Content-Type": photo.type,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
