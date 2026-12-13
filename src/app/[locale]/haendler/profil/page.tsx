import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { myPortal } from "@/lib/dealer-portal-server";
import { websiteAccount, websiteTables } from "@/lib/dealer-portal";
import { DealerShopForm } from "@/components/dealer-shop-form";
import { Link } from "@/i18n/navigation";
import { requireProfile } from "@/lib/auth";
import { dealerLogoUrl } from "@/lib/dealer-challenge";
import { DEALER_PRODUCTS } from "@/lib/event-details";
import { getMyDealerOverview } from "@/lib/dealer-demo";
import { getDealerShop, getMyDealerBilling, getMyDealerPlace } from "@/lib/profiles";

export async function generateMetadata({ params }: PageProps<"/[locale]/haendler/profil">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "DealerProfile" });
  return { title: t("editTitle"), robots: { index: false } };
}

/** Händler gestaltet sein Schaufenster: Logo, Shop-Name, Beschreibung, Link, Sortiment */
export default async function DealerShopEditPage({ params }: PageProps<"/[locale]/haendler/profil">) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await requireProfile();
  const t = await getTranslations("DealerProfile");
  const linked = await myPortal();
  const tp = await getTranslations("DealerPortal");
  if (linked === null) return <p className="card" role="alert">{tp("offline")}</p>;
  if (linked.length) return (
    <section className="mx-auto max-w-lg space-y-4">
      <Link href="/profil" className="link text-sm">← {t("backToProfile")}</Link>
      <header className="space-y-2">
        <p className="kicker">{tp("area")}</p>
        <h1 className="text-3xl">{tp("title")}</h1>
        <p>{tp("linked")}</p>
      </header>
      <h2 className="text-xl">{tp("events")}</h2>
      <ul className="space-y-3">{linked.map(({event_id,event,shop})=>
        <li key={event_id} className="card space-y-2">
          <p className="kicker">✓ {tp("approved")}</p>
          <h3 className="text-lg">{event}</h3>
          <p className="text-sm">{shop ? shop.name : tp("private")}</p>
          <Link className="link" href={`/termine/${event_id}#haendler`}>{tp("show")}</Link>
        </li>)}</ul>
      <div className="card space-y-3">
        <h2 className="text-xl">{tp("siteTitle")}</h2>
        <p className="text-sm">{tp("source")}</p>
        <a className="btn-primary w-full" href={websiteAccount}>{tp("website")}</a>
        <a className="link block text-center" href={websiteTables}>{tp("book")}</a>
      </div>
      <Link href={`/u/${me.nickname}`} className="btn-ghost w-full">{tp("public")}</Link>
    </section>
  );
  const [shop, { events }, place, billing] = await Promise.all([getDealerShop(me.id), getMyDealerOverview(me), getMyDealerPlace(), getMyDealerBilling()]);
  // Vorbelegung beim ersten Mal: Angaben aus dem Händlerprofil auf tracacon.de bzw. der Tischbuchung
  const odoo = events.find((ev) => ev.shop)?.shop ?? null;
  const productKeys = DEALER_PRODUCTS.map((p) => p.key) as readonly string[];

  return (
    <div className="mx-auto max-w-md space-y-4">
      <Link href="/profil" className="text-sm underline">← {t("backToProfile")}</Link>
      <div className="space-y-2">
        <span className="kicker">{tp("area")}</span>
        <h1 className="text-2xl font-bold">{t("editTitle")}</h1>
        <p className="text-cream/85">{t("editIntro")}</p>
      </div>
      {events.length === 0 ? (
        <p className="card text-sm">{t("editNotDealer")}</p>
      ) : (
        <DealerShopForm
          userId={me.id}
          initial={{
            shopName: shop?.shop_name ?? odoo?.name ?? events[0].name.slice(0, 60),
            about: shop?.about ?? "",
            link: shop?.link_url ?? odoo?.link_url ?? "",
            city: place.city,
            address: place.address,
            billing,
            tcgs: shop?.tcgs ?? odoo?.tcgs ?? [],
            products: shop?.products ?? (odoo?.products ?? []).filter((k) => productKeys.includes(k)),
            logoUrl: shop?.logo ? dealerLogoUrl(shop.logo) : null,
          }}
        />
      )}
    </div>
  );
}
