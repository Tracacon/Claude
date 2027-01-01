import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { teamMessages } from "./client-messages";

/** Rahmen für Team, Admin und Moderation: gibt dem Browser zusätzlich die Texte dieser Bereiche. */
export async function TeamMessages({ children }: { children: React.ReactNode }) {
  return <NextIntlClientProvider messages={teamMessages(await getMessages())}>{children}</NextIntlClientProvider>;
}
