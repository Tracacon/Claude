import { requireRole } from "@/lib/auth";
import { GuestPass } from "@/components/event-pass/guest-pass";

export default async function PassRehearsalGuest({ params }: { params: Promise<{ probe: string }> }) {
  await requireRole("team", "admin");
  return <GuestPass probe={(await params).probe} />;
}
