"use client";
/* eslint-disable @next/next/no-img-element -- Vorschau des eigenen, gerade gewählten Bildes */

import { InlineIcon } from "@/components/area-icons";
import { useTranslations } from "next-intl";
import { useActionState, useRef, useState } from "react";
import { FormError } from "@/components/form-error";
import { ImageCropper } from "@/components/image-cropper";
import { PhotoSourceSheet } from "@/components/photo-source-sheet";
import { applyDealerChallenge, type ApplyState } from "@/lib/actions/dealer-challenge";
import { DEALER_AVATAR_BUCKET, DEALER_TEMPLATE_BUCKET } from "@/lib/dealer-challenge";
import { standLabel } from "@/lib/event-floor-plan";
import { canvasToJpeg, loadImage, prepareImage } from "@/lib/image";
import { createClient } from "@/lib/supabase/client";

type Stand = { nr: number; name: string };

/**
 * Anmeldung zur Händler-Challenge: Stand wählen, Bild aufnehmen oder auswählen, rund zuschneiden, zustimmen.
 * Hochgeladen werden zwei Dateien: das runde Charakterbild und das ganze Bild als Legetrick-Vorlage.
 */
export function ApplyForm({ eventId, userId, stands, lockedStand = null, initial }: {
  eventId: string;
  userId: string;
  stands: Stand[];
  /** Stand aus der Tischbuchung in Odoo: fest eingetragen, nicht änderbar */
  lockedStand?: number | null;
  initial: { stand: number | null; name: string; avatarUrl: string | null };
}) {
  const t = useTranslations("DealerChallenge");
  const [state, action, pending] = useActionState<ApplyState, FormData>(applyDealerChallenge, {});
  const [stand, setStand] = useState<number | null>(initial.stand);
  const [name, setName] = useState(initial.name);
  const [sheet, setSheet] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [crop, setCrop] = useState<{ img: HTMLImageElement; url: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(initial.avatarUrl);
  const [ids, setIds] = useState<{ avatar: string; template: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const busy = uploading || pending;

  async function choose(files: File[]) {
    setError(null);
    try {
      setFile(files[0]);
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
    if (!file) return;
    setUploading(true);
    try {
      const [avatarBlob, { full }] = await Promise.all([canvasToJpeg(canvas, 512, 0.85), prepareImage(file)]);
      const avatar = crypto.randomUUID();
      const template = crypto.randomUUID();
      const supabase = createClient();
      const opts = { contentType: "image/jpeg", cacheControl: "31536000", upsert: false };
      const [a, b] = await Promise.all([
        supabase.storage.from(DEALER_AVATAR_BUCKET).upload(`${userId}/${avatar}.jpg`, avatarBlob, opts),
        supabase.storage.from(DEALER_TEMPLATE_BUCKET).upload(`${userId}/${template}.jpg`, full, opts),
      ]);
      if (a.error || b.error) throw a.error ?? b.error;
      setIds({ avatar, template });
      setPreview((old) => {
        if (old?.startsWith("blob:")) URL.revokeObjectURL(old);
        return URL.createObjectURL(avatarBlob);
      });
    } catch (e) {
      console.error("Händlerbild", e);
      setError("upload_failed");
    } finally {
      setUploading(false);
    }
  }

  if (state.ok) {
    return <p className="card border-brand bg-brand/10 font-semibold">{t("sent")}</p>;
  }

  return (
    <form ref={formRef} action={action} className="card space-y-4">
      <input type="hidden" name="event" value={eventId} />
      <input type="hidden" name="avatar" value={ids?.avatar ?? ""} />
      <input type="hidden" name="template" value={ids?.template ?? ""} />

      {lockedStand !== null ? (
        <div className="space-y-1">
          <span className="font-semibold">{t("stand")}</span>
          <input type="hidden" name="stand" value={lockedStand} />
          <p>{t("standOption", { nr: standLabel(lockedStand), name: stands.find((s) => s.nr === lockedStand)?.name ?? "" })}</p>
          <p className="hint mt-0">{t("standFromBooking")}</p>
        </div>
      ) : (
      <label className="block space-y-1">
        <span className="font-semibold">{t("stand")}</span>
        <select
          name="stand"
          required
          className="input"
          value={stand ?? ""}
          onChange={(e) => {
            const nr = Number(e.target.value) || null;
            setStand(nr);
            const s = stands.find((x) => x.nr === nr);
            if (s && !name.trim()) setName(s.name);
          }}
        >
          <option value="" disabled>{t("standPick")}</option>
          {stands.map((s) => (
            <option key={s.nr} value={s.nr}>{t("standOption", { nr: standLabel(s.nr), name: s.name })}</option>
          ))}
        </select>
      </label>
      )}

      <label className="block space-y-1">
        <span className="font-semibold">{t("name")}</span>
        <input name="name" required maxLength={40} className="input" value={name} onChange={(e) => setName(e.target.value)} />
        <span className="hint">{t("nameHint")}</span>
      </label>

      <div className="space-y-2">
        <span className="font-semibold">{t("photo")}</span>
        <p className="hint mt-0">{t("photoHint")}</p>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setSheet(true)}
            disabled={busy}
            className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-brand bg-night-2 text-3xl"
            aria-label={preview ? t("photoChange") : t("photoAdd")}
          >
            {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <span aria-hidden><InlineIcon name="camera" /></span>}
          </button>
          <button type="button" className="btn-ghost" onClick={() => setSheet(true)} disabled={busy}>
            {uploading ? t("uploading") : preview ? t("photoChange") : t("photoAdd")}
          </button>
        </div>
      </div>

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="consent" required className="mt-1" />
        <span>{t("consent")}</span>
      </label>

      <FormError code={error ?? (state.error ? `dealer_${state.error}` : undefined)} />
      <button className="btn-primary" disabled={busy || !ids}>{pending ? t("sending") : t("send")}</button>
      {!ids && <p className="hint mt-0">{t("photoNeeded")}</p>}

      <PhotoSourceSheet
        idPrefix="haendler"
        open={sheet}
        onClose={() => setSheet(false)}
        onFiles={choose}
        facing="user"
        title={t("photo")}
      />

      {crop && (
        <ImageCropper
          src={crop.url}
          img={crop.img}
          shape="circle"
          output={{ width: 512, height: 512 }}
          title={t("cropTitle")}
          onCancel={closeCrop}
          onDone={upload}
        />
      )}
    </form>
  );
}
