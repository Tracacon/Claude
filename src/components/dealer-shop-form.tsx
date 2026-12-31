"use client";
/* eslint-disable @next/next/no-img-element -- Vorschau des eigenen Logos */

import { InlineIcon } from "@/components/area-icons";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { DealerTagPicker } from "@/components/dealer-offer-form";
import { FormError } from "@/components/form-error";
import { ImageCropper } from "@/components/image-cropper";
import { PhotoSourceSheet } from "@/components/photo-source-sheet";
import { Link } from "@/i18n/navigation";
import type { DealerBilling } from "@/lib/profiles";
import { saveDealerProfile, type ShopState } from "@/lib/actions/dealer-profile";
import { DEALER_LOGO_BUCKET } from "@/lib/dealer-challenge";
import { canvasToJpeg, loadImage } from "@/lib/image";
import { createClient } from "@/lib/supabase/client";

/** Händler pflegt sein Schaufenster: Logo (rund zugeschnitten), Shop-Name, Beschreibung, Link, Sortiment */
export function DealerShopForm({ userId, initial }: {
  userId: string;
  initial: { shopName: string; about: string; link: string; city: string; address: string; billing: DealerBilling; tcgs: string[]; products: string[]; logoUrl: string | null };
}) {
  const t = useTranslations("DealerProfile");
  const [state, action, pending] = useActionState<ShopState, FormData>(saveDealerProfile, {});
  const [sheet, setSheet] = useState(false);
  const [crop, setCrop] = useState<{ img: HTMLImageElement; url: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(initial.logoUrl);
  const [logo, setLogo] = useState("");
  const [removed, setRemoved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = uploading || pending;

  async function choose(files: File[]) {
    setError(null);
    try {
      setCrop(await loadImage(files[0]));
    } catch {
      setError("not_an_image");
    }
  }

  function closeCrop() {
    if (crop) URL.revokeObjectURL(crop.url);
    setCrop(null);
  }

  async function upload(canvas: HTMLCanvasElement) {
    closeCrop();
    setUploading(true);
    try {
      const blob = await canvasToJpeg(canvas, 512, 0.88);
      const id = crypto.randomUUID();
      const { error: e } = await createClient().storage.from(DEALER_LOGO_BUCKET)
        .upload(`${userId}/${id}.jpg`, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
      if (e) throw e;
      setLogo(id);
      setRemoved(false);
      setPreview((old) => {
        if (old?.startsWith("blob:")) URL.revokeObjectURL(old);
        return URL.createObjectURL(blob);
      });
    } catch (e) {
      console.error("Händlerlogo", e);
      setError("upload_failed");
    } finally {
      setUploading(false);
    }
  }

  return (
    <form action={action} className="card space-y-5">
      <input type="hidden" name="logo" value={logo} />
      <input type="hidden" name="remove_logo" value={removed ? "1" : ""} />

      <div className="space-y-2">
        <span className="font-semibold">{t("fieldLogo")} *</span>
        <p className="hint mt-0">{t("fieldLogoHint")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setSheet(true)}
            disabled={busy}
            className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl border-[3px] border-[#120d17] bg-white text-4xl shadow-[4px_4px_0_#120d17]"
            aria-label={preview ? t("logoChange") : t("logoAdd")}
          >
            {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <span aria-hidden><InlineIcon name="shop" /></span>}
          </button>
          <button type="button" className="btn-ghost" onClick={() => setSheet(true)} disabled={busy}>
            {uploading ? t("uploading") : preview ? t("logoChange") : t("logoAdd")}
          </button>
          {preview && (
            <button type="button" className="text-sm underline" disabled={busy} onClick={() => { setPreview(null); setLogo(""); setRemoved(true); }}>
              {t("logoRemove")}
            </button>
          )}
        </div>
      </div>

      <label className="block space-y-1">
        <span className="font-semibold">{t("fieldName")}</span>
        <input name="shop_name" required maxLength={60} className="input" defaultValue={initial.shopName} />
      </label>

      <label className="block space-y-1">
        <span className="font-semibold">{t("fieldAbout")} *</span>
        <textarea name="about" required maxLength={300} rows={4} className="input" defaultValue={initial.about} placeholder={t("fieldAboutPlaceholder")} />
      </label>

      <label className="block space-y-1">
        <span className="font-semibold">{t("fieldLink")}</span>
        <input name="link" maxLength={200} inputMode="url" autoCapitalize="none" className="input" defaultValue={initial.link} placeholder="instagram.com/deinshop" />
        <span className="hint">{t("fieldLinkHint")}</span>
      </label>

      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="font-semibold">{t("fieldCity")}</span>
          <input name="city" maxLength={60} className="input" defaultValue={initial.city} placeholder={t("fieldCityPlaceholder")} autoComplete="address-level2" />
        </label>
        <label className="block space-y-1">
          <span className="font-semibold">{t("fieldAddress")}</span>
          <input name="address" maxLength={120} className="input" defaultValue={initial.address} placeholder={t("fieldAddressPlaceholder")} />
          <span className="hint">{t("fieldPlaceHint")}</span>
        </label>
      </div>

      <fieldset className="space-y-3">
        <legend className="font-semibold">{t("billingTitle")}</legend>
        <p className="hint mt-0">{t("billingHint")}</p>
        {([
          ["bill_name", "billName", initial.billing.name, 100, "organization"],
          ["bill_street", "billStreet", initial.billing.street, 120, "street-address"],
          ["bill_zip", "billZip", initial.billing.zip, 12, "postal-code"],
          ["bill_city", "billCity", initial.billing.city, 60, "address-level2"],
          ["bill_country", "billCountry", initial.billing.country, 60, "country-name"],
          ["phone", "billPhone", initial.billing.phone, 30, "tel"],
        ] as const).map(([name, label, value, max, ac]) => (
          <label key={name} className="block space-y-1">
            <span className="font-semibold">{t(label)} *</span>
            <input name={name} required maxLength={max} className="input" defaultValue={value} autoComplete={ac} />
          </label>
        ))}
        <label className="block space-y-1">
          <span className="font-semibold">{t("billVat")}</span>
          <input name="vat_id" maxLength={20} className="input" defaultValue={initial.billing.vat} placeholder="DE123456789" autoCapitalize="characters" />
          <span className="hint">{t("billVatHint")}</span>
        </label>
      </fieldset>

      <DealerTagPicker tcgs={initial.tcgs} products={initial.products} />

      <FormError code={error ?? (state.error ? `shop_${state.error}` : undefined)} />
      {state.ok && <p role="status" className="card border-brand bg-brand/10 font-semibold">{t("savedShop")}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary flex-1" disabled={busy}>{pending ? t("saving") : t("save")}</button>
        <Link href="/profil" className="btn-ghost flex-1">{t("backToProfile")}</Link>
      </div>

      <PhotoSourceSheet idPrefix="haendlerlogo" open={sheet} onClose={() => setSheet(false)} onFiles={choose} facing="environment" title={t("fieldLogo")} />
      {crop && (
        <ImageCropper src={crop.url} img={crop.img} shape="circle" output={{ width: 512, height: 512 }} title={t("logoCrop")} onCancel={closeCrop} onDone={upload} />
      )}
    </form>
  );
}
