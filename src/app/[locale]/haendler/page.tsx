import { InlineIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { portalMode, websiteAccount, websiteTables } from "@/lib/dealer-portal";
import { myPortal } from "@/lib/dealer-portal-server";
import { getMyProfile } from "@/lib/auth";
import { eventDay } from "@/lib/event-format";
import { getEvent, getEvents } from "@/lib/events";
import { getMyDealerOverview } from "@/lib/dealer-demo";
import { createClient } from "@/lib/supabase/server";
import { DealerRequestForm } from "./request-form";
import { DealerSelfClaimForm } from "./self-claim-form";
import { AreaHeader, AreaLinkGroup } from "@/components/area-navigation";
import { CateringEntryCard } from "@/components/catering-preview";

type MyRequest = { event_id: string; event: string; name: string; status: "pending" | "approved" | "rejected" };

export async function generateMetadata({ params }: PageProps<"/[locale]/haendler">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "DealerProfile" });
  return { title: t("hubTitle") };
}

/**
 * Einstieg für Händler, z. B. vom Knopf „Für Händler“ auf tracacon.de.
 * Händler landen direkt in ihrem Händlerprofil. Alle anderen sehen, was das Händlerprofil kann,
 * (mit ?weitere=1 bleiben sie hier und beantragen die nächste Messe),
 * können „Händler werden“ beantragen (das Team gibt frei). Oben stehen für alle die kommenden Messen mit freien Tischen.
 */
export default async function DealerHubPage({ params, searchParams }: PageProps<"/[locale]/haendler">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("DealerProfile");
  const me = await getMyProfile();
  const portal = portalMode() === "active";
  const tp = await getTranslations("DealerPortal");
  const linked = portal && me?.nickname ? await myPortal() : [];
  const upcoming = await getEvents(false);
  const query = await searchParams;
  const target = query.messe;
  const more = query.weitere === "1";
  const nycs = "c770cd6b-d38a-4269-ab29-d157e2c71f03";
  const claimFlag = process.env.TRACACON_NYCS_SELFCLAIM === "true" && portalMode() === "off";
  const claimEnabled = claimFlag && me?.nickname && me.role === "member" && (target === undefined || target === nycs);
  // list_events(false) enthält auch laufende Termine. Bei einem direkten NYCS-
  // Link bleibt das Anmelde-/Registrierungsziel selbst bei kurzer Liste erhalten.
  const currentNycs = claimEnabled || (claimFlag && target === nycs)
    ? upcoming.find(e => e.id === nycs) ?? await getEvent(nycs) : null;
  // Upcoming-list RPC already filters by ends_at. The explicit detail RPC
  // separately supplies is_past so direct links use the same server-side clock.
  const currentNycsOpen = currentNycs
    && (!("is_past" in currentNycs) || !currentNycs.is_past)
    && (!("published" in currentNycs) || currentNycs.published) ? currentNycs : null;
  const claimEvent = claimEnabled ? currentNycsOpen : null;
  const invitedFor = typeof target === "string"
    ? upcoming.find(e => e.id === target) ?? (target === nycs ? currentNycsOpen ?? undefined : undefined)
    : undefined;
  if (!more && linked?.length && (!invitedFor || linked.some(e=>e.event_id === invitedFor.id))) {
    return redirect({href:"/haendler/profil",locale});
  }
  const mine = me?.nickname ? await getMyDealerOverview(me) : { events: [], demo: false };
  // Beispiel-Messen der Händler-Ansicht des Teams zählen nicht als Freigabe
  const approved = mine.demo ? [] : mine.events;
  const again = approved.length > 0 || Boolean(linked?.length);
  const ta = await getTranslations("DealerAccounts");
  let requests: MyRequest[] = [];
  if (me?.nickname) {
    const { data, error } = await (await createClient()).rpc("my_dealer_requests");
    if (error) console.error("my_dealer_requests", error.message);
    requests = Array.isArray(data) ? (data as MyRequest[]) : [];
  }
  const nycsRequest = requests.find(r => r.event_id === nycs);
  const canClaim = Boolean(claimEvent && !approved.some(e => e.event_id === nycs)
    && (!nycsRequest || nycsRequest.status === "pending"));
  if (!more && !invitedFor && mine.events.length > 0 && !canClaim) redirect({ href: "/profil", locale });
  const asked = new Set([...requests.map((r) => r.event_id), ...approved.map((e) => e.event_id), ...(linked ?? []).map((e) => e.event_id)]);
  const open = (invitedFor ? [invitedFor] : upcoming).filter((e) => !asked.has(e.id)).slice(0, 10)
    .map((e) => ({ id: e.id, label: [e.name, eventDay(e, locale)].filter(Boolean).join(" · ") }));
  const shopName = approved[0]?.name.slice(0, 60);

  return (
    <div className="mx-auto max-w-md space-y-5">
      <AreaHeader eyebrow={tp("area")} title={t("hubTitle")} intro={t("hubIntro")} />
      {upcoming.some(e=>e.id===nycs) && <CateringEntryCard locale={locale} nycs/>}

      {again && <AreaLinkGroup title={t("hubMine")} items={[
        { href: linked?.length ? "/haendler/profil" : "/profil", icon: "shop", label: t("hubMineProfile"), hint: t("hubMineProfileHint") },
        { href: "/meine-inserate", icon: "bag", label: t("hubMineShop"), hint: t("hubMineShopHint") },
      ]} />}

      {!me && !portal && (
        <section className="card space-y-3 border-brand/50" data-testid="dealer-account-entry">
          <h2 className="text-lg font-bold">{t("hubLogin")}</h2>
          <p className="text-sm text-cream/85">{t("hubLoginHint")}</p>
          <div className="grid gap-2">
            {/* Kein Vorabladen: /weiter merkt sich das Ziel in einem Cookie */}
            <a href={`/${locale}/weiter/haendler${invitedFor ? `-${invitedFor.id}` : ""}?registrieren=1`} className="btn-primary min-h-11 text-center">{t("hubRegister")}</a>
            <a href={`/${locale}/weiter/haendler${invitedFor ? `-${invitedFor.id}` : ""}`} className="btn-ghost min-h-11 text-center">{t("hubLoginButton")}</a>
          </div>
        </section>
      )}

      {me && !me.nickname && !portal && (
        <a href={`/${locale}/weiter/haendler${invitedFor ? `-${invitedFor.id}` : ""}`} className="btn-primary min-h-11 w-full text-center">{tp("complete")}</a>
      )}

      {canClaim && <DealerSelfClaimForm locale={locale} pendingRequest={nycsRequest?.status === "pending"} />}

      <section className="space-y-3" aria-labelledby="haendler-messen" data-testid="dealer-events">
        <div>
          <h2 id="haendler-messen" className="text-xl font-bold">{t("hubEventsTitle")}</h2>
          <p className="text-sm text-cream/75">{upcoming.length > 0 ? t("hubEventsIntro") : t("hubEventsEmpty")}</p>
        </div>
        <ul className="space-y-2">
          {upcoming.map((e) => {
            const free = e.tables?.on_sale ? e.tables.free : 0;
            return (
              <li key={e.id} className="card flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1 basis-40">
                  <span className="block break-words font-semibold">{e.name}</span>
                  <span className="block text-xs text-cream/75">{[eventDay(e, locale), e.city].filter(Boolean).join(" · ")}</span>
                  <span className={`block text-sm font-bold ${free > 0 ? "text-brand-ink" : "text-cream/75"}`}>{free > 0 ? t("tablesFree", { count: free }) : t("tablesNone")}</span>
                </span>
                <Link href={`/termine/${e.id}#haendler`} className={`${free > 0 ? "btn-primary" : "btn-ghost"} min-h-11`}>{free > 0 ? t("book") : t("tablesNoneShort")}</Link>
              </li>
            );
          })}
        </ul>
      </section>

      {portal && !linked?.length && <section className="card space-y-3">
        <h2 className="text-xl">{tp("booking")}</h2>
        <p>{!me ? tp("loginHint") : linked === null ? tp("offline") : tp("noLink")}</p>
        {!me && <a className="btn-primary w-full" href={`/${locale}/haendler/start`}>{tp("open")}</a>}
        {me && !me.nickname && <Link className="btn-primary" href="/willkommen">{tp("complete")}</Link>}
        <div className="flex flex-wrap gap-3 text-sm">
          <a className="link" href={websiteAccount}>{tp("website")}</a>
          <a className="link" href={websiteTables}>{tp("book")}</a>
        </div>
      </section>}
      <ul className="card space-y-2 text-[15px]">
        {(["hubPoint1", "hubPoint2", "hubPoint3", "hubPoint4"] as const).map((k) => (
          <li key={k} className="flex gap-2"><span aria-hidden><InlineIcon name="done" /></span><span>{t(k)}</span></li>
        ))}
      </ul>

      {me?.nickname ? (
        <section className="card space-y-3 border-sun bg-sun/10">
          <h2 className="text-lg font-bold">{portal ? tp("specialTitle") : again ? ta("moreTitle") : ta("requestTitle")}{invitedFor ? ` · ${invitedFor.name}` : ""}</h2>
          <p className="text-sm">{portal ? tp("special") : again ? ta("moreIntro") : ta("requestIntro")}</p>
          {requests.length > 0 && (
            <ul className="space-y-1 text-sm">
              {requests.map((r) => (
                <li key={r.event_id} className="flex gap-2">
                  <span aria-hidden>{r.status === "approved" ? <InlineIcon name="done" /> : r.status === "rejected" ? <InlineIcon name="close" /> : <InlineIcon name="clock" />}</span>
                  <span>{ta(`requestStatus_${r.status}`, { name: r.name, event: r.event })}</span>
                </li>
              ))}
            </ul>
          )}
          {again && open.length === 0 && <p className="text-sm font-semibold">{ta("moreNone")}</p>}
          {open.length > 0 && (portal ? (
            <details className="space-y-3">
              <summary className="cursor-pointer font-semibold">{tp("exception")}</summary>
              <DealerRequestForm events={open} portal shopName={shopName} />
            </details>
          ) : <DealerRequestForm events={open} shopName={shopName} />)}
        </section>
      ) : null}
    </div>
  );
}
