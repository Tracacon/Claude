import { getMyProfile } from "@/lib/auth";
import {pushEntryWait} from "@/lib/push";
import { readEntry } from "@/lib/entry-data";

const notified=new Map<string,{called:number;at:number}>();
const headers = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" };
export async function GET(request: Request, { params }: RouteContext<"/[locale]/einlass/[id]/status">) {
  const { id } = await params;
  const settings = new URL(request.url).searchParams;
  const rehearsal = settings.get("probe") === "1";
  const desk = settings.get("tageskasse") === "1";
  const team = settings.get("team") === "1";
  if (!rehearsal && !team) return Response.json(null, { status: 404, headers });
  const profile = await getMyProfile();
  if (profile?.role !== "team" && profile?.role !== "admin") return Response.json(null, { status: 403, headers });
  try {
    const state=await readEntry(id,rehearsal,team,desk);
    if(!rehearsal&&!desk&&profile.role==="admin"&&state&&!state.closed&&state.calledThrough>0){const prev=notified.get(id);if(!prev||prev.called!==state.calledThrough||Date.now()-prev.at>30000){notified.set(id,{called:state.calledThrough,at:Date.now()});pushEntryWait(id);}}
    return Response.json({ state }, { headers });
  } catch {
    return Response.json(null, { status: 503, headers });
  }
}
