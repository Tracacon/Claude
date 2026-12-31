"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { FormError } from "@/components/form-error";
import { saveContentHighlight, type HighlightState } from "@/lib/actions/highlights";

/** Explicit pin of owned content; never publishes or changes an existing listing or post. */
export function ContentHighlightButton({ id, kind, title, className = "btn-ghost" }: { id: string; kind: "post" | "listing"; title?: string; className?: string }) {
  const t = useTranslations("Highlights");
  const [state,action,pending] = useActionState<HighlightState,FormData>(saveContentHighlight,{});
  return <form action={action} className="space-y-1">
    <input type="hidden" name="targetId" value={id}/>
    <input type="hidden" name="kind" value={kind}/>
    <input type="hidden" name="title" value={title?.slice(0,20) ?? ""}/>
    <button className={className} type="submit" disabled={pending || state.ok}> {state.ok ? t("saved") : t("pin")}</button>
    <FormError code={state.error}/>
  </form>;
}
