"use client";

import { InlineIcon } from "@/components/area-icons";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";
import { FormError } from "@/components/form-error";
import { deleteBinder, type BinderFormState } from "@/lib/actions/binders";

/**
 * Eigenen Binder löschen. Liegen Karten darin, wählt man, ob sie in der Sammlung bleiben oder mit gelöscht werden.
 * Bei nicht öffentlichen Bindern können sie nicht einfach übrig bleiben, weil sie sonst sichtbarer würden.
 */
export function DeleteBinder({ id, isPublic, cardCount }: { id: string; isPublic: boolean; cardCount: number }) {
  const t = useTranslations("Binder");
  const [step, setStep] = useState<"closed" | "choose" | "binder" | "cards">("closed");
  const [state, action, pending] = useActionState<BinderFormState, FormData>(deleteBinder, {});
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    if (step !== "closed") box.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [step]);

  return (
    <section ref={box} className="panel px-4 py-2">
      {step === "closed" ? (
        <button type="button" className="flex min-h-11 items-center gap-3 text-sm text-danger hover:underline" onClick={() => setStep(cardCount > 0 ? "choose" : "binder")}>
          <span aria-hidden><InlineIcon name="trash" /></span> {t("delete")}
        </button>
      ) : step === "choose" ? (
        <div className="space-y-3 py-2">
          <p className="font-semibold">{t("deleteChoose")}</p>
          <div className="grid gap-2">
            {isPublic && <button type="button" className="btn-ghost min-h-11" onClick={() => setStep("binder")}>{t("deleteKeepCards")}</button>}
            <button type="button" className="btn-danger min-h-11" onClick={() => setStep("cards")}>{t("deleteWithCards")}</button>
            <button type="button" className="btn-ghost min-h-11" onClick={() => setStep("closed")}>{t("cancel")}</button>
          </div>
          {!isPublic && <p className="text-sm text-cream/75" role="note">{t("deletePrivateWarning")}</p>}
        </div>
      ) : (
        <form action={action} className="space-y-3 py-2">
          <input type="hidden" name="id" value={id} />
          {step === "cards" && <input type="hidden" name="cards" value="delete" />}
          <p className="text-sm">{step === "cards" ? t("deleteCardsConfirm", { count: cardCount }) : t(cardCount > 0 ? "deleteConfirm" : "deleteEmptyConfirm")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-danger min-h-11" disabled={pending}>{t(step === "cards" ? "deleteCardsYes" : "deleteYes")}</button>
            <button type="button" className="btn-ghost min-h-11" disabled={pending} onClick={() => setStep("closed")}>{t("cancel")}</button>
          </div>
          <FormError code={state.error} />
        </form>
      )}
    </section>
  );
}
