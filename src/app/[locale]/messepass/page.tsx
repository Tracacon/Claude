import { connection } from "next/server";
import { notFound } from "next/navigation";
import { GuestPass } from "@/components/event-pass/guest-pass";
import { passConfigured } from "@/lib/event-pass/data";

export default async function EventPassPage() {
  await connection();
  if (!passConfigured()) notFound();
  return <GuestPass />;
}
