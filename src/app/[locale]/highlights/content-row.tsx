"use client";
/* eslint-disable @next/next/no-img-element -- Supabase-Fotos */
import { InlineIcon } from "@/components/area-icons";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { FormError } from "@/components/form-error";
import { removeContentHighlight,saveContentHighlight,type HighlightState } from "@/lib/actions/highlights";

export function ContentRow({id,kind,title,image,highlightId,unavailable=false}: {id:string;kind:"post"|"listing";title:string;image:string|null;highlightId?:string;unavailable?:boolean}) {
  const t=useTranslations("Highlights");
  const [saved,save,saving]=useActionState<HighlightState,FormData>(saveContentHighlight,{});
  const [removed,remove,removing]=useActionState<HighlightState,FormData>(removeContentHighlight,{});
  return <div className="card flex items-center gap-3 p-3">
    {image ? <img src={image} alt="" className="size-14 shrink-0 rounded-full object-cover"/> : <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-night-3">{kind==="post"?<InlineIcon name="image" />:<InlineIcon name="cards" />}</span>}
    {!unavailable ? <form action={save} className="min-w-0 flex-1 space-y-1">
      <input type="hidden" name="targetId" value={id}/><input type="hidden" name="kind" value={kind}/>
      <p className="truncate text-xs text-cream/70">{title}</p>
      <div className="flex flex-col gap-2 min-[420px]:flex-row min-[420px]:items-center"><input name="title" aria-label={t("label")} defaultValue={title.slice(0,20)} maxLength={20} className="input w-full min-w-0 flex-1 py-1.5"/>
      <button type="submit" disabled={saving} className="btn-ghost min-h-11 px-2 text-sm">{saved.ok?t("saved"):highlightId?t("save"):t("add")}</button></div>
      <FormError code={saved.error}/>
    </form>:<div className="min-w-0 flex-1"><p className="truncate font-bold">{title}</p><p className="text-xs text-cream/70">{t("unavailable")}</p></div>}
    {highlightId && <form action={remove}><input type="hidden" name="highlightId" value={highlightId}/><button type="submit" disabled={removing} className="btn-ghost size-11 p-0" aria-label={t("remove")}>✕</button><FormError code={removed.error}/></form>}
  </div>;
}
