import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BackLink } from "@/components/back-link";
import { Link } from "@/i18n/navigation";
import { requireProfile } from "@/lib/auth";
import { getMyBinders } from "@/lib/binders";
import { getMyHighlightCandidates, getProfileHighlights } from "@/lib/highlights";
import { photoUrl } from "@/lib/marketplace";
import { createClient } from "@/lib/supabase/server";
import { postPhotoUrl } from "@/lib/feed-shared";
import { ContentRow } from "./content-row";
import { HighlightRow } from "./highlight-row";

export async function generateMetadata({ params }: PageProps<"/[locale]/highlights">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Highlights" });
  return { title: t("manageTitle") };
}

/** Eigene Highlights verwalten: Binder als runden Kreis im Profil zeigen, Beschriftung ändern, entfernen */
export default async function HighlightsPage({ params, searchParams }: PageProps<"/[locale]/highlights">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireProfile();
  const sp = await searchParams;
  const kind = sp.art === "card" || sp.art === "listing" || sp.art === "post" ? sp.art : "binder";
  const query = typeof sp.q === "string" ? sp.q.trim().slice(0,100) : "";
  const supabase = await createClient();
  const [binders, highlights, candidates, raw] = await Promise.all([
    getMyBinders(), getProfileHighlights(me.nickname!),
    kind === "binder" ? Promise.resolve([]) : getMyHighlightCandidates(kind, query),
    supabase.from("profile_highlights").select("id,post_id,listing_id,title").eq("owner_id",me.id),
  ]);
  const visible = new Set(highlights.map(h=>h.id));
  const otherPins = (raw.data ?? []) as {id:string;post_id:string|null;listing_id:string|null;title:string}[];
  const byTarget = new Map(highlights.map(h=>[h.target_id,h]));
  const t = await getTranslations("Highlights");
  const pinned=highlights.filter(h=>h.kind===kind && kind!=="binder");
  const byBinder = new Map(highlights.map((h) => [h.binder_id, h]));

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <BackLink fallback="/profil" label={t("back")} />
      <h1 className="text-2xl font-bold">{t("manageTitle")}</h1>
      <p className="text-sm text-cream/70">{t("manageIntro")}</p>
      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={t("kind")}>
        {(["binder","card","post","listing"] as const).map(k=><Link key={k} href={`/highlights?art=${k}`} aria-current={kind===k?"page":undefined} className={`btn-ghost min-h-11 text-center ${kind===k?"border-brand text-brand-ink":""}`}>{t(`kind_${k}`)}</Link>)}
      </nav>
      {kind !== "binder" ? <>
        {pinned.length>0 && <section className="space-y-2"><h2 className="font-bold">{t("pinned")}</h2>
          {pinned.map(h=><ContentRow key={h.id} id={h.target_id} kind={h.kind==="post"?"post":"listing"} title={h.title} image={h.post_photo?postPhotoUrl(me.id,h.post_photo,"thumb"):h.card_photo?photoUrl(me.id,h.card_photo,"thumb"):h.card_image} highlightId={h.id}/>)}
        </section>}
        <form className="flex gap-2" action={`/${locale}/highlights`} method="get">
          <input type="hidden" name="art" value={kind}/><input name="q" defaultValue={query} className="input min-w-0 flex-1" aria-label={t("search")} placeholder={t("search")}/><button className="btn-ghost" type="submit">{t("search")}</button>
        </form>
        {candidates.length===0 && <p className="card text-cream/70">{t("none")}</p>}
        <ul className="space-y-2">{candidates.filter(c=>!byTarget.has(c.target_id)).map(c=>{
          const h=byTarget.get(c.target_id);
          const image=c.photo_id?(c.kind==="post"?postPhotoUrl(me.id,c.photo_id,"thumb"):photoUrl(me.id,c.photo_id,"thumb")):c.card_image;
          return <li key={c.target_id}><ContentRow id={c.target_id} kind={c.kind==="post"?"post":"listing"} title={h?.title??c.title} image={image} highlightId={h?.id}/></li>;
        })}</ul>
      </> : binders.length === 0 ? (
        <div className="card space-y-2 text-center">
          <p>{t("noBinders")}</p>
          <Link href="/binder/neu" className="btn-primary">{t("createBinder")}</Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {binders.map((b) => {
            const h = byBinder.get(b.id);
            const img = b.cover_image
              ? photoUrl(me.id, b.cover_image, "thumb")
              : h?.card_photo
                ? photoUrl(me.id, h.card_photo, "thumb")
                : null;
            return (
              <li key={b.id}>
                <HighlightRow binderId={b.id} binderName={b.name} color={b.color} image={img} active={Boolean(h)} title={h?.title ?? b.name.slice(0, 20)} />
              </li>
            );
          })}
        </ul>
      )}
      {otherPins.some(h=>!visible.has(h.id)&&(h.post_id||h.listing_id)) && <section className="space-y-2">
        <h2 className="font-bold">{t("unavailable")}</h2>
        {otherPins.filter(h=>!visible.has(h.id)&&(h.post_id||h.listing_id)).map(h=><ContentRow key={h.id} id={(h.post_id??h.listing_id)!} kind={h.post_id?"post":"listing"} title={h.title} image={null} highlightId={h.id} unavailable/>)}
      </section>}
    </div>
  );
}
