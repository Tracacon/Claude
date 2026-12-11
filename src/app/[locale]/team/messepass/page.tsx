import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { DrawControl } from "@/components/event-pass/draw-control";
import { passConfigured } from "@/lib/event-pass/data";

export default async function DrawControlPage() {
  await requireRole("team", "admin");
  if (!passConfigured()) notFound();
  return <DrawControl />;
}
