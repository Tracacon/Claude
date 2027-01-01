"use client";
/* eslint-disable @next/next/no-img-element -- lokale Vorschau */

import { InlineIcon } from "@/components/area-icons";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useState } from "react";
import { useTextDraft } from "@/lib/form-draft";
import { FormError } from "@/components/form-error";
import { ImageCropper } from "@/components/image-cropper";
import { ProgressButton } from "@/components/motion/progress-button";
import { PhotoSourceSheet } from "@/components/photo-source-sheet";
import { createPost, type PostState } from "@/lib/actions/posts";
import { CAPTION_MAX, POST_AUDIENCES, POST_BUCKET, POST_PHOTOS_MAX, type PostAudience } from "@/lib/feed-shared";
import { canvasToJpeg, loadImage } from "@/lib/image";
import { createClient } from "@/lib/supabase/client";

type Photo = { id: string; preview: string; state: "uploading" | "ready" | "error" };

/** Neuer Beitrag: Fotos wählen, im Hochformat 4:5 zuschneiden, Text schreiben, teilen */
export function PostComposer({ userId, privateProfile, sourceFile, sourceUrl, initialCaption = "" }: {
  userId: string; privateProfile: boolean; sourceFile?: File; sourceUrl?: string; initialCaption?: string;
}) {
  const t = useTranslations("Feed");
  const tP = useTranslations("Photos");
  const [state, action, pending] = useActionState<PostState, FormData>(createPost, {});
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [sheet, setSheet] = useState(false);
  const [queue, setQueue] = useState<File[]>([]);
  const [crop, setCrop] = useState<{ img: HTMLImageElement; url: string } | null>(null);
  // Angefangenen Text merken; beim Zeigen einer Karte steht schon ihr Name da
  const draft = useTextDraft(sourceFile || sourceUrl ? null : `beitrag:${userId}`, initialCaption.slice(0, CAPTION_MAX));
  const { text: caption, change: setCaption } = draft;
  useEffect(() => {
    if (state.error) draft.keep();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur bei einem neuen Ergebnis
  }, [state]);
  const [importing,setImporting] = useState(false);
  const [audience, setAudience] = useState<PostAudience>("public");
  const [error, setError] = useState<string | null>(null);

  async function openNext(list: File[]) {
    setQueue(list);
    if (list.length === 0) return setCrop(null);
    try {
      setCrop(await loadImage(list[0]));
    } catch {
      setError("not_an_image");
      void openNext(list.slice(1));
    }
  }

  async function importSource() {
    setError(null);
    if(sourceFile) { onFiles([sourceFile]); return; }
    if(!sourceUrl) return;
    setImporting(true);
    try {
      const r=await fetch(sourceUrl);
      if(!r.ok) throw new Error("source");
      const blob=await r.blob();
      if(!blob.type.startsWith("image/")) throw new Error("source");
      onFiles([new File([blob],"karte.jpg",{type:blob.type})]);
    } catch { setError("not_an_image"); }
    finally { setImporting(false); }
  }

  function onFiles(files: File[]) {
    setError(null);
    void openNext(files.slice(0, Math.max(0, POST_PHOTOS_MAX - photos.length)));
  }

  async function upload(canvas: HTMLCanvasElement) {
    const id = crypto.randomUUID();
    setPhotos((p) => [...p, { id, preview: canvas.toDataURL("image/jpeg", 0.6), state: "uploading" }]);
    try {
      const [full, thumb] = await Promise.all([canvasToJpeg(canvas, 1350, 0.86), canvasToJpeg(canvas, 600, 0.8)]);
      const supabase = createClient();
      const opts = { contentType: "image/jpeg", cacheControl: "31536000", upsert: false };
      const [a, b] = await Promise.all([
        supabase.storage.from(POST_BUCKET).upload(`${userId}/${id}.jpg`, full, opts),
        supabase.storage.from(POST_BUCKET).upload(`${userId}/${id}_t.jpg`, thumb, opts),
      ]);
      if (a.error || b.error) throw a.error ?? b.error;
      setPhotos((p) => p.map((x) => (x.id === id ? { ...x, state: "ready" } : x)));
    } catch (e) {
      console.error("Beitragsfoto", e);
      setPhotos((p) => p.map((x) => (x.id === id ? { ...x, state: "error" } : x)));
    }
  }

  function finishCrop(canvas: HTMLCanvasElement | null) {
    if (crop) URL.revokeObjectURL(crop.url);
    if (canvas) void upload(canvas);
    void openNext(queue.slice(1));
  }

  const ready = photos.filter((p) => p.state === "ready");
  const uploading = photos.some((p) => p.state === "uploading");

  return (
    <form action={action} onSubmit={draft.clear} className="space-y-5">
      <input type="hidden" name="photos" value={ready.map((p) => p.id).join(",")} />

      {photos.length===0 && (sourceFile||sourceUrl) && <div className="card space-y-2">
        <p className="font-bold">{t("cardPostSource")}</p>
        <p className="text-sm text-cream/70">{t("cardPostSourceHint")}</p>
        <button type="button" className="btn-primary w-full" disabled={importing} onClick={()=>void importSource()}>{importing?t("uploading"):t("cardPostUsePhoto")}</button>
      </div>}
      {photos.length === 0 ? (
        <button
          type="button"
          onClick={() => setSheet(true)}
          className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-line text-cream/70 hover:border-brand hover:text-brand-ink"
        >
          <span className="text-5xl" aria-hidden><InlineIcon name="camera" /></span>
          <span className="font-semibold">{t("choosePhotos")}</span>
          <span className="text-xs text-cream/50">{t("photosHint", { max: POST_PHOTOS_MAX })}</span>
        </button>
      ) : (
        <div className="space-y-2">
          <ul className="flex snap-x gap-2 overflow-x-auto pb-1">
            {photos.map((p, i) => (
              <li key={p.id} className="relative w-40 shrink-0 snap-start">
                <img src={p.preview} alt={t("photoOf", { n: i + 1, total: photos.length })} className="aspect-[4/5] w-full rounded-xl object-cover" />
                {p.state === "uploading" && (
                  <span className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 rounded-xl bg-night/60 text-xs"><span aria-hidden className="progress-track"><span className="progress-fill" /></span>{t("uploading")}</span>
                )}
                {p.state === "error" && (
                  <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-danger/60 text-xs">{t("uploadFailed")}</span>
                )}
                <button
                  type="button"
                  onClick={() => setPhotos((all) => all.filter((x) => x.id !== p.id))}
                  aria-label={t("removePhoto", { n: i + 1 })}
                  className="absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-full bg-night/85 text-sm"
                >
                  ✕
                </button>
              </li>
            ))}
            {photos.length < POST_PHOTOS_MAX && (
              <li className="w-40 shrink-0">
                <button
                  type="button"
                  onClick={() => setSheet(true)}
                  className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-line text-cream/70 hover:border-brand hover:text-brand-ink"
                >
                  <span className="text-2xl" aria-hidden>+</span>
                  <span className="text-xs">{t("addMorePhotos")}</span>
                </button>
              </li>
            )}
          </ul>
        </div>
      )}

      <div>
        <label htmlFor="caption" className="label">{t("caption")}</label>
        <textarea
          id="caption"
          name="caption"
          rows={4}
          maxLength={CAPTION_MAX}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          placeholder={t("captionPlaceholder")}
          className="input"
        />
        <p className="hint text-right">{caption.length}/{CAPTION_MAX}</p>
      </div>

      {/* Wer sieht den Beitrag? Privates Profil: ohnehin nur Follower */}
      {privateProfile ? (
        <p className="rounded-xl bg-night-3 p-3 text-sm text-cream/80"><InlineIcon name="lock" /> {t("audiencePrivateProfile")}</p>
      ) : (
        <fieldset>
          <legend className="label">{t("audience")}</legend>
          <input type="hidden" name="audience" value={audience} />
          <div className="grid grid-cols-2 gap-2">
            {POST_AUDIENCES.map((a) => {
              const on = audience === a;
              return (
                <button
                  key={a}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setAudience(a)}
                  className={`rounded-2xl border-2 px-3 py-2.5 text-left ${on ? "border-ink bg-brand text-on-brand" : "border-line"}`}
                >
                  <span className="block font-bold">{a === "public" ? <InlineIcon name="globe" /> : <InlineIcon name="team" />} {t(a === "public" ? "audiencePublic" : "audienceFollowers")}</span>
                  <span className={`block text-xs ${on ? "text-on-brand/80" : "text-cream/60"}`}>
                    {t(a === "public" ? "audiencePublicHint" : "audienceFollowersHint")}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <FormError code={error ?? state.error} />
      <ProgressButton busy={pending || uploading} disabled={importing || ready.length === 0} label={t("share_post")} busyLabel={pending ? t("sharing") : t("uploading")} />

      <PhotoSourceSheet
        idPrefix="post-photo"
        open={sheet}
        onClose={() => setSheet(false)}
        onFiles={onFiles}
        facing="environment"
        multiple
        title={t("choosePhotos")}
      />
      {crop && (
        <ImageCropper
          adjustable
          fitInitial={Boolean(sourceFile||sourceUrl)}
          key={crop.url}
          src={crop.url}
          img={crop.img}
          shape="post"
          output={{ width: 1080, height: 1350 }}
          title={tP("cropCard")}
          onCancel={() => finishCrop(null)}
          onDone={(canvas) => finishCrop(canvas)}
        />
      )}
    </form>
  );
}
