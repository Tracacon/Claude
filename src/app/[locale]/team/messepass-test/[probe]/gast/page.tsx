import { requireRole } from "@/lib/auth";
import { FlyerPass } from "@/components/event-pass/flyer-pass";

export default async function PassRehearsalGuest({ params }: { params: Promise<{ probe: string }> }) {
  await requireRole("team", "admin");
  return <FlyerPass probe={(await params).probe} />;
}
