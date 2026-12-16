"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import {
  updateCollectionValueVisibility,
  type CollectionValueActionState,
} from "@/lib/actions/collection-value";

export function CollectionValueForm({ showCollectionValue }: { showCollectionValue: boolean }) {
  const t = useTranslations("Settings");
  const [state, action, pending] = useActionState<CollectionValueActionState, FormData>(
    updateCollectionValueVisibility,
    {},
  );

  return (
    <form action={action} className="card space-y-3" onChange={(e) => e.currentTarget.requestSubmit()}>
      <div>
        <h2 className="font-semibold">{t("collectionValue")}</h2>
        <p className="text-sm text-cream/70">{t("collectionValueIntro")}</p>
      </div>
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          name="show_collection_value"
          defaultChecked={showCollectionValue}
          className="mt-1 size-5 accent-brand"
        />
        <span>
          <span className="block font-semibold">{t("showCollectionValue")}</span>
          <span className="text-sm text-cream/70">{t("showCollectionValueText")}</span>
        </span>
      </label>
      <p role="status" aria-live="polite" className="min-h-5 text-sm">
        {pending ? <span className="text-cream/60">{t("savingNow")}</span> : state.ok ? <span className="text-ok">✓ {t("saved")}</span> : null}
      </p>
      <FormError code={state.error} />
    </form>
  );
}
