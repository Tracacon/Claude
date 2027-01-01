import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AreaHeader, AreaLinkGroup, type AreaLink } from "@/components/area-navigation";
import { requireRole } from "@/lib/auth";
import { hasServiceKey } from "@/lib/service";
import { getUserMenu } from "@/lib/user-menu-data";

export async function generateMetadata({ params }: PageProps<"/[locale]/team">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Nav" });
  return { title: t("teamTitle"), robots: { index: false } };
}

/** Team: Übersicht aller Team-Seiten (im Profilmenü steht dafür nur noch der eine Eintrag „Team“) */
export default async function TeamPage({ params }: PageProps<"/[locale]/team">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { role } = await requireRole("team", "admin");
  const t = await getTranslations("Nav");
  const entry = await getTranslations("Entry");
  const hall = await getTranslations("Hall");
  const { reports, feedback } = await getUserMenu();

  const ui = await getTranslations("AreaUX");
  const desk: AreaLink[] = [
    { href: "/team/catering", icon: "shop", label: locale === "de" ? "Stand-Catering" : "Stand catering" },
    // Den Einlass steuern nur Admins. Das Team erreicht über denselben Weg allein die Tageskasse.
    role === "admin"
      ? { href: "/team/einlass", icon: "door", label: entry("title"), hint: ui("entryHint") }
      : { href: "/team/einlass", icon: "ticket", label: entry("desk"), hint: ui("deskHint") },
    { href: "/team/hallenzaehler", icon: "counter", label: hall("page"), hint: hall("menuHint") },
    { href: "/team/termine", icon: "calendar", label: t("teamEvents") },
    { href: "/team/stationen", icon: "pin", label: t("teamStations") },
    { href: "/team/preis-qr", icon: "scan", label: ui("priceQr"), hint: ui("priceQrHint") },
    { href: "/team/monitorfiguren", icon: "stats", label: ui("monitorFigures"), hint: ui("monitorFiguresHint") },
    { href: "/team/zufallsgenerator", icon: "ticket", label: ui("numberDraw"), hint: ui("numberDrawHint") },
    ...(hasServiceKey() ? [{ href: "/team/messepass", icon: "ticket" as const, label: t("teamPassLive"), hint: ui("raffleHint") }] : []),
  ];
  const staff: AreaLink[] = [
    { href: "/team/haendler", icon: "shop", label: t("teamDealers") },
    { href: "/team/haendler-challenge", icon: "cards", label: ui("challenge"), hint: ui("challengeHint") },
    { href: "/team/rollen", icon: "team", label: t("teamRoles") },
    { href: "/team/zahlen", icon: "stats", label: t("teamStats") },
    { href: "/moderation", icon: "shield", label: t("moderation"), count: reports },
    { href: "/team/kummerkasten", icon: "message", label: t("teamFeedback"), count: feedback },
  ];
  const rehearsal: AreaLink[] = [
    { href: "/team/messepass-test", icon: "ticket", label: t("teamPassTest"), hint: ui("passTestHint") },
    { href: "/team/scan-test", icon: "scan", label: t("teamScanTest"), hint: ui("scanTestHint") },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-7">
      <AreaHeader title={t("teamTitle")} />
      <AreaLinkGroup title={ui("venue")} items={desk} columns />
      <AreaLinkGroup title={ui("management")} items={staff} columns />
      <AreaLinkGroup title={ui("rehearsal")} items={rehearsal} columns />
    </div>
  );
}
