import { setRequestLocale } from "next-intl/server";
import { TeamMessages } from "@/i18n/team-messages";

export default async function AdminLayout({ children, params }: LayoutProps<"/[locale]/admin">) {
  setRequestLocale((await params).locale);
  return <TeamMessages>{children}</TeamMessages>;
}
