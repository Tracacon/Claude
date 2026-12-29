import type { Metadata } from "next";
import { z } from "zod";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { HallGuestCounter } from "@/components/entry/hall-guest-counter";

export const metadata: Metadata = { title:"Belegungsmonitor · Security", robots:{index:false,follow:false}, referrer:"no-referrer" };

export default async function HallGuestPage({params}:PageProps<"/[locale]/zaehler-gast/[id]">) {
  const {locale,id}=await params;
  setRequestLocale(locale);
  if(!z.uuid().safeParse(id).success) notFound();
  return <HallGuestCounter event={id}/>;
}
