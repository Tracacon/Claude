import { setRequestLocale } from "next-intl/server";
import { TeamMessages } from "@/i18n/team-messages";

export default async function ModerationLayout({ children, params }: LayoutProps<"/[locale]/moderation">) {
  setRequestLocale((await params).locale);
  return <TeamMessages>{children}</TeamMessages>;
}
