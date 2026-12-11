import { connection } from "next/server";
import { notFound } from "next/navigation";
import { FlyerPass } from "@/components/event-pass/flyer-pass";
import { passConfigured } from "@/lib/event-pass/data";

export default async function EventPassPage() {
  await connection();
  if (!passConfigured()) notFound();
  return <FlyerPass />;
}
