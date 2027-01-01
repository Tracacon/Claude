import { setRequestLocale } from "next-intl/server";
import { requireRole } from "@/lib/auth";
import { Catering } from "@/components/catering";
export const metadata = { title: "Stand-Catering", robots: { index: false } };
export default async function Page({ params }: PageProps<"/[locale]/team/catering">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireRole("team", "admin");
  return <Catering locale={locale} staff admin={me.role === "admin"} />;
}
