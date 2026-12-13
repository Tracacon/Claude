import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getMyProfile } from "@/lib/auth";
import { getEvent } from "@/lib/events";
import { createClient } from "@/lib/supabase/server";
import { startBring } from "@/lib/actions/bring";
import { eventDay } from "@/lib/event-format";

export const metadata = { robots: { index: false } };
const PAGE = 20;
type Card = { id: string; title: string; status: "collection" | "active" | "reserved"; tcg: string };

export default async function BringPage({ params, searchParams }: PageProps<"/[locale]/termine/[id]/mitbringen">) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const [event, profile, t, sp] = await Promise.all([getEvent(id), getMyProfile(), getTranslations("Bring"), searchParams]);
  if (!event?.published) notFound();
  const back = <Link className="link" href={`/termine/${id}#mitbringen`}>← {event.name}</Link>;
  if (event.is_past) return <div>{back}<p>{t("over")}</p></div>;
  if (!profile?.nickname) return <form className="card space-y-3" action={startBring.bind(null,id)}>
    {back}<h1 className="text-xl">{t("title")}</h1><p>{t("guest")}</p>
    <button className="btn-primary">{t("login")}</button>
  </form>;

  const term = typeof sp.q === "string" ? sp.q.trim().slice(0,80) : "";
  const page = typeof sp.seite === "string" && /^[1-9]\d{0,3}$/.test(sp.seite) ? Number(sp.seite) : 1;
  const db = await createClient();
  let query = db.from("listings").select("id,title,status,tcg")
    .eq("owner_id",profile.id).in("status",["collection","active","reserved"]);
  if (term) query = query.ilike("title",`%${term.replace(/[\\%_]/g, "\\$&")}%`);
  const { data,error } = await query.order("updated_at",{ascending:false}).order("id").range((page-1)*PAGE,page*PAGE);
  const cards = (data ?? []) as Card[];
  const pageLink = (n:number) => ({pathname:`/termine/${id}/mitbringen`,query:{q:term,seite:String(n)}});
  return <section className="mx-auto max-w-xl space-y-4">
    {back}
    <div><p className="kicker">{eventDay(event,locale)}</p><h1 className="text-2xl">{t("title")}</h1></div>
    <p>{t("consent")}</p>
    <Link href={{pathname:"/marktplatz/neu",query:{termin:id,hand:"1"}}} className="btn-primary">{t("new")}</Link>
    <h2 className="text-xl">{t("own")}</h2>
    <form method="get" className="flex flex-wrap gap-2">
      <input type="search" name="q" maxLength={80} defaultValue={term} className="input min-w-0 flex-1" aria-label={t("search")} placeholder={t("search")}/>
      <button className="btn-ghost">{t("find")}</button>
    </form>
    {error ? <p role="alert" className="error">{t("retry")}</p> : cards.length === 0 ? <p>{t("empty")}</p> :
      <ul className="space-y-2">{cards.slice(0,PAGE).map(card=><li key={card.id}>
        <Link className="card block space-y-1 break-words p-3" href={{pathname:`/marktplatz/${card.id}/bearbeiten`,query:{termin:id}}}>
          <span className="block text-xs font-bold uppercase">{card.tcg.replaceAll("_"," ")} · {t(card.status)}</span>
          <strong>{card.title}</strong><span className="link block text-sm">{t("review")} →</span>
        </Link>
      </li>)}</ul>}
    <nav className="flex justify-between gap-3">
      {page>1 && <Link className="link" href={pageLink(page-1)}>← {t("prev")}</Link>}
      {cards.length>PAGE && <Link className="link" href={pageLink(page+1)}>{t("next")} →</Link>}
    </nav>
  </section>;
}
