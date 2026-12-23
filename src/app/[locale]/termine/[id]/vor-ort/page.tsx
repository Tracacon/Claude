import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getMyProfile } from "@/lib/auth";
import { linkedVisitEvent } from "@/lib/event-pass/physical-visit";
import { getEvent } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";
import { RosterRefresh, TradeMessageButton, VisibilityForm } from "./controls";

const PAGE_SIZE = 36;

type TradeState =
  | { status: "sign_in" | "inactive" | "checkin" | "unavailable" }
  | { status: "ready"; available_until: string | null; people: { id: string; nickname: string }[] };

export async function generateMetadata({ params }: PageProps<"/[locale]/termine/[id]/vor-ort">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "EventTrade" });
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default async function EventTradePage({ params, searchParams }: PageProps<"/[locale]/termine/[id]/vor-ort">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  await connection();
  const t = await getTranslations("EventTrade");
  const event = await getEvent(id);
  if (!event?.published) notFound();

  const rawPage = (await searchParams).seite;
  const page = typeof rawPage === "string" && /^[1-9]\d{0,3}$/.test(rawPage) ? Number(rawPage) : 1;
  const path = `/termine/${id}/vor-ort`;
  const [profile, visitEvent] = await Promise.all([getMyProfile(), linkedVisitEvent().catch(() => null)]);
  const showPass = visitEvent === id;
  let state: TradeState = { status: "sign_in" };
  if (profile?.nickname) {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("event_trade_roster", { p_event: id, p_page: page });
    state = error || !data ? { status: "unavailable" } : data as TradeState;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap gap-x-4">
        <Link prefetch={false} href={`/termine/${id}`} className="link inline-flex min-h-11 items-center gap-2 text-sm"><span aria-hidden>←</span> {t("eventBack")}</Link>
        {showPass && <Link prefetch={false} href="/messepass" className="link inline-flex min-h-11 items-center text-sm">{t("pass")}</Link>}
      </div>
      <section className="card space-y-2">
        <p className="text-sm text-cream/75">{event.name}</p>
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-cream/80">{t("intro")}</p>
      </section>
      {state.status === "ready" ? (
        <>
          <RosterRefresh />
          <section className="card space-y-3">
            <p id="trade-consent" className="text-sm text-cream/75">
              {profile?.profile_visibility === "followers" ? t("consentPrivate") : t("consentPublic")}
            </p>
            <VisibilityForm eventId={id} visible={!!state.available_until} />
          </section>
          <section className="card space-y-3" aria-labelledby="trader-list">
            <h2 id="trader-list" className="text-xl font-bold">{t("list")}</h2>
            {state.people.length ? (
              <ul className="divide-y divide-cream/15">
                {state.people.slice(0, PAGE_SIZE).map((person) => (
                  <li key={person.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                    <div className="min-w-0">
                      <p className="font-semibold [overflow-wrap:anywhere]">{person.nickname}</p>
                      <p className="text-sm text-cream/75">{t("availability")}</p>
                    </div>
                    <TradeMessageButton eventId={id} person={person} />
                  </li>
                ))}
              </ul>
            ) : <p className="text-cream/80">{page > 1 ? t("emptyPage") : t("empty")}</p>}
            {(page > 1 || state.people.length > PAGE_SIZE) && (
              <div className="flex flex-wrap gap-2">
                {page > 1 && <Link prefetch={false} href={`${path}?seite=${page - 1}`} className="btn-ghost min-h-11">{t("previous")}</Link>}
                {state.people.length > PAGE_SIZE && page < 9999 && <Link prefetch={false} href={`${path}?seite=${page + 1}`} className="btn-ghost min-h-11">{t("next")}</Link>}
              </div>
            )}
          </section>
        </>
      ) : (
        <section className="card space-y-3">
          {profile?.nickname && <RosterRefresh />}
          <p className="text-cream/80">{state.status === "sign_in" ? t("signIn")
            : state.status === "checkin" ? t("checkin") : state.status === "inactive" ? t("inactive") : t("rosterUnavailable")}</p>
          {state.status === "sign_in" && (
            <Link prefetch={false} href={profile ? "/willkommen" : showPass ? "/anmelden?weiter=messepass" : "/anmelden"} className="btn-primary min-h-11">
              {profile ? t("setup") : t("login")}
            </Link>
          )}
          {state.status === "unavailable" && <a href={`/${locale}${path}`} className="btn-ghost min-h-11">{t("retry")}</a>}
        </section>
      )}
    </div>
  );
}
