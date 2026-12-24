import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTranslations, setRequestLocale } from "next-intl/server";
import QRCode from "qrcode";
import { Link } from "@/i18n/navigation";
import { requireRole } from "@/lib/auth";
import { PosterExport } from "../termine/[id]/aushang/poster-export";
import { PrintButton } from "./print-button";

export async function generateMetadata({ params }: PageProps<"/[locale]/team/preis-qr">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "GuestScan" });
  return { title: t("posterTitle"), robots: { index: false } };
}

/** Team: Aushang mit QR-Code zum Preis-Check ohne Konto (/preis) */
export default async function PriceQrPage({ params }: PageProps<"/[locale]/team/preis-qr">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole("team", "admin");
  const t = await getTranslations("GuestScan");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const local = host.startsWith("localhost") || host.startsWith("127.");
  const url = `${h.get("x-forwarded-proto") ?? (local ? "http" : "https")}://${host}/preis`;
  const svg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 1, color: { dark: "#000000", light: "#ffffff" } });
  const steps = [t("posterStep1"), t("posterStep2"), t("posterStep3")];

  return (
    <div className="space-y-5">
      <div className="space-y-3 print:hidden">
        <Link href="/team" className="link text-sm">← {t("posterBack")}</Link>
        <p className="text-sm text-cream/70">{t("posterIntro")}</p>
        <PrintButton label={t("posterPrint")} />
      </div>
      <article className="mx-auto max-w-xl rounded-3xl bg-white p-8 text-center text-black print:max-w-none print:rounded-none print:p-0">
        <p className="text-sm font-bold tracking-[0.2em]">Tracacon</p>
        <h1 className="mt-2 text-4xl font-black text-black">{t("posterTitle")}</h1>
        <p className="mt-2 text-xl font-bold">{t("posterOffer")}</p>
        <div role="img" aria-label={t("posterQr")} className="mx-auto my-6 w-full max-w-sm [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
        <ol className="mx-auto max-w-sm space-y-1 text-left text-lg">
          {steps.map((s, i) => <li key={s}>{i + 1}. {s}</li>)}
        </ol>
        <p className="mt-6 break-all text-xs text-neutral-500" data-testid="price-url">{url}</p>
      </article>
      <PosterExport url={url} fileName="tracacon-preis-check" text={[t("posterTitle"), t("posterOffer"), "", ...steps.map((s, i) => `${i + 1}. ${s}`)].join("\n")} />
    </div>
  );
}
