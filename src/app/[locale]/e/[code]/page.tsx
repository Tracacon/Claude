import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SaleForm } from "@/components/labels/sale-form";
import { Link, redirect } from "@/i18n/navigation";
import { getSessionUser } from "@/lib/auth";
import { lookupLabel } from "@/lib/labels";
import { photoUrl } from "@/lib/marketplace";

export async function generateMetadata({ params }: PageProps<"/[locale]/e/[code]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Labels" });
  return { title: t("sellTitle"), robots: { index: false } };
}

/**
 * Ziel der QR-Codes auf den Etiketten: /e/<code>.
 * Gehört das Inserat mir → abbuchen. Sonst → zum Inserat im Marktplatz (so können auch Besucher das Etikett scannen).
 */
export default async function LabelPage({ params }: PageProps<"/[locale]/e/[code]">) {
  const { locale, code: raw } = await params;
  setRequestLocale(locale);
  const code = raw.toLowerCase();
  const [label, user] = await Promise.all([lookupLabel(code), getSessionUser()]);
  const t = await getTranslations("Labels");

  if (label && !label.mine && label.listing_id) return redirect({ href: `/marktplatz/${label.listing_id}`, locale });

  return (
    <div className="mx-auto max-w-md space-y-4">
      {label?.mine && <Link href="/haendler/verkauf" className="text-sm underline">← {t("scanTitle")}</Link>}
      <h1 className="text-2xl font-bold">{label?.mine ? t("sellTitle") : t("goneTitle")}</h1>
      {label?.mine && (
        <SaleForm
          code={code}
          open={label.status === "active" || label.status === "reserved"}
          title={label.title}
          image={label.cover_photo_id && user ? photoUrl(user.id, label.cover_photo_id, "thumb") : null}
          priceCents={label.offer === "trade" || label.offer === "gift" ? null : label.price_cents}
          quantity={label.quantity}
        />
      )}
      {!label?.mine && (
        <div className="card space-y-3">
          <p>{label ? t("goneText") : t("unknownText")}</p>
          {!user && <p className="text-sm text-cream/80">{t("goneLogin")}</p>}
          <div className="flex flex-wrap gap-2">
            <Link href="/marktplatz" className="btn-primary flex-1 whitespace-nowrap">{t("toMarket")}</Link>
            {!user && <Link href="/anmelden" className="btn-ghost flex-1 whitespace-nowrap">{t("login")}</Link>}
          </div>
        </div>
      )}
    </div>
  );
}
