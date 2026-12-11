import { connection } from "next/server";
import { notFound } from "next/navigation";
import { FlyerPass } from "@/components/event-pass/flyer-pass";
import { passPublic } from "@/lib/event-pass/data";

export default async function EventPassPage() {
  await connection();
  if (!(await passPublic())) notFound();
  return <FlyerPass />;
}
