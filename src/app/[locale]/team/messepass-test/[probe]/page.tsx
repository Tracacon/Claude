import { requireRole } from "@/lib/auth";
import { DrawControl } from "@/components/event-pass/draw-control";

export default async function PassRehearsalDraw({ params }: { params: Promise<{ probe: string }> }) {
  await requireRole("team", "admin");
  return <DrawControl probe={(await params).probe} />;
}
