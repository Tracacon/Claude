"use client";

import { InlineIcon } from "@/components/area-icons";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useState } from "react";
import { useTextDraft } from "@/lib/form-draft";
import { BinderCover } from "@/components/binder/binder-cover";
import { ProgressButton } from "@/components/motion/progress-button";
import { FormError } from "@/components/form-error";
import { createBinderPost, type PostState } from "@/lib/actions/posts";
import type { BinderPostPreview } from "@/lib/feed-shared";
import { CAPTION_MAX, POST_AUDIENCES, type PostAudience } from "@/lib/feed-shared";
import { photoUrl } from "@/lib/marketplace";

/** Anders als beim Foto-Beitrag bleibt die Vorschau ein Verweis auf den echten Binder. */
export function BinderPostComposer({ binder, userId, privateProfile }: {
  binder: BinderPostPreview; userId: string; privateProfile: boolean;
}) {
  const t = useTranslations("Feed");
  const [state, action, pending] = useActionState<PostState, FormData>(createBinderPost, {});
  const draft = useTextDraft(`binderbeitrag:${userId}:${binder.id}`, "");
  const { text: caption, change: setCaption } = draft;
  useEffect(() => {
    if (state.error) draft.keep();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur bei einem neuen Ergebnis
  }, [state]);
  const limited = binder.visibility === "followers" || privateProfile;
  const [audience, setAudience] = useState<PostAudience>(limited ? "followers" : "public");
  return (
    <form action={action} onSubmit={draft.clear} className="space-y-5">
      <input type="hidden" name="binder" value={binder.id} />
      <input type="hidden" name="audience" value={limited ? "followers" : audience} />
      <div className="card flex flex-col items-center gap-3">
        <div className="w-full max-w-[15rem]">
          <BinderCover
            name={binder.name} color={binder.color} effect={binder.effect}
            imageUrl={binder.cover_image ? photoUrl(userId, binder.cover_image, "thumb") : null}
            subtitle={t("binderPostOpen")}
            locked={limited ? "followers" : null}
          />
        </div>
        <p className="text-center text-sm text-cream/75">{t("binderPostHint")}</p>
      </div>
      <div>
        <label htmlFor="binder-caption" className="label">{t("caption")}</label>
        <textarea id="binder-caption" name="caption" rows={3} maxLength={CAPTION_MAX}
          value={caption} onChange={(e) => setCaption(e.target.value)}
          placeholder={t("binderPostCaption")} className="input" />
        <p className="hint text-right">{caption.length}/{CAPTION_MAX}</p>
      </div>
      {limited ? (
        <p className="rounded-xl bg-night-3 p-3 text-sm text-cream/80"><InlineIcon name="lock" /> {t("binderPostFollowers")}</p>
      ) : (
        <fieldset>
          <legend className="label">{t("audience")}</legend>
          <div className="grid grid-cols-2 gap-2">
            {POST_AUDIENCES.map((a) => (
              <button type="button" key={a} aria-pressed={a === audience} onClick={() => setAudience(a)}
                className={`rounded-2xl border-2 px-3 py-2.5 text-left ${a === audience ? "border-ink bg-brand text-on-brand" : "border-line"}`}>
                <span className="block font-bold">{a === "public" ? <InlineIcon name="globe" /> : <InlineIcon name="team" />} {t(a === "public" ? "audiencePublic" : "audienceFollowers")}</span>
                <span className={`block text-xs ${a === audience ? "text-on-brand/80" : "text-cream/60"}`}>{t(a === "public" ? "audiencePublicHint" : "audienceFollowersHint")}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <FormError code={state.error} />
      <ProgressButton busy={pending} label={t("share_post")} busyLabel={t("sharing")} />
    </form>
  );
}
