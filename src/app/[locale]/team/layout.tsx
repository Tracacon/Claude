import { setRequestLocale } from "next-intl/server";
import { TeamMessages } from "@/i18n/team-messages";

export default async function TeamLayout({ children, params }: LayoutProps<"/[locale]/team">) {
  setRequestLocale((await params).locale);
  return <TeamMessages>{children}</TeamMessages>;
}
