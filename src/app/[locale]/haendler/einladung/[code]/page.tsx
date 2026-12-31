import { InlineIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { redeemDealerInvite } from "@/lib/actions/dealer-accounts";
import { getMyProfile } from "@/lib/auth";
import { hasDasKHallPlan } from "@/lib/event-hall-plan";
import { getEvent } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";

type Info = { name: string; event: string; event_id: string; used: boolean; mine: boolean };

export async function generateMetadata({ params }: PageProps<"/[locale]/haendler/einladung/[code]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "DealerAccounts" });
  return { title: t("inviteTitle"), robots: { index: false } };
}

/** Einladungslink des Teams: verknüpft das eigene Konto als Händler mit einem Termin */
export default async function DealerInvitePage({ params }: PageProps<"/[locale]/haendler/einladung/[code]">) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("DealerAccounts");
  const profile = await getMyProfile();
  if (!profile?.nickname) {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-2xl font-bold">{t("inviteTitle")}</h1>
        <section className="card space-y-3">
          <p>{t("inviteLogin")}</p>
          <div className="flex flex-wrap gap-2">
            <Link href={profile ? "/willkommen" : "/anmelden"} className="btn-primary">{t("login")}</Link>
            {!profile && <Link href="/registrieren" className="btn-ghost">{t("register")}</Link>}
          </div>
        </section>
      </div>
    );
  }
  const supabase = await createClient();
  const { data } = /^[a-z0-9]{16,32}$/.test(code) ? await supabase.rpc("dealer_invite_info", { p_code: code }) : { data: null };
  const info = data as Info | null;
  const ev = info?.mine ? await getEvent(info.event_id) : null;
  const hasChallenge = Boolean(ev && hasDasKHallPlan(ev));

  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-bold">{t("inviteTitle")}</h1>
      {!info ? (
        <p className="card text-sm">{t("inviteInvalid")}</p>
      ) : info.mine ? (
        <section className="card space-y-3">
          <p><InlineIcon name="done" /> {t("inviteDone", { name: info.name, event: info.event })}</p>
          <Link href={hasChallenge ? `/termine/${info.event_id}/haendler-challenge` : "/profil"} className="btn-primary">
            {hasChallenge ? t("toChallenge") : t("toDealerProfile")}
          </Link>
        </section>
      ) : info.used ? (
        <p className="card text-sm">{t("inviteUsed")}</p>
      ) : (
        <form action={redeemDealerInvite} className="card space-y-3">
          <input type="hidden" name="code" value={code} />
          <p>{t("inviteText", { name: info.name, event: info.event })}</p>
          <button className="btn-primary">{t("inviteAccept")}</button>
        </form>
      )}
    </div>
  );
}
