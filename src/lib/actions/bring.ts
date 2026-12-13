"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getMyProfile } from "@/lib/auth";
import { getEvent } from "@/lib/events";
import { bringPath } from "@/lib/bring";
import { rememberBring } from "@/lib/bring-login";

export async function startBring(id: string) {
  const locale = await getLocale();
  const path = bringPath(id);
  const event = path ? await getEvent(id) : null;
  if (!path || !event?.published || event.is_past) return redirect({href: "/termine",locale});
  const profile = await getMyProfile();
  if (profile?.nickname) return redirect({href: path, locale});
  await rememberBring(id);
  return redirect({href: profile ? "/willkommen" : "/anmelden",locale});
}
