import { prepareFlyer } from "@/lib/event-pass/flyer-actions";

export async function GET(request: Request) {
  const probe = new URL(request.url).searchParams.get("probe") ?? undefined;
  const ready = await prepareFlyer(probe);
  return new Response(null, { status: ready ? 204 : 404, headers: { "Cache-Control": "private, no-store" } });
}
