import { connection } from "next/server";
import { notFound } from "next/navigation";
import { FlyerPass } from "@/components/event-pass/flyer-pass";
import { passPublic } from "@/lib/event-pass/data";
import { linkedVisitEvent } from "@/lib/event-pass/physical-visit";

export default async function EventPassPage({ searchParams }: PageProps<"/[locale]/messepass">) {
  await connection();
  if (!(await linkedVisitEvent()) && !(await passPublic())) notFound();
  const scan = (await searchParams).scan;
  return <FlyerPass scan={typeof scan === "string" ? scan : undefined} />;
}
