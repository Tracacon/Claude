"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { InlineIcon } from "@/components/area-icons";
import { BinderPicker, type BinderChoice } from "./binder-picker";

/** Kartenseite: eigene Karte ohne „Bearbeiten“ in einen Binder legen */
export function CardBinderMove({ listingId, binders, currentId }: { listingId: string; binders: BinderChoice[]; currentId: string | null }) {
  const t = useTranslations("Binder");
  const [open, setOpen] = useState(false);
  const [movedTo, setMovedTo] = useState<string | null>(null);
  return (
    <div className="space-y-2">
      <button
        type="button"
        className="btn-ghost min-h-11"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setMovedTo(null);
        }}
      >
        <InlineIcon name="folder" /> {t(currentId ? "moveOther" : "moveTitle")}
      </button>
      {open && (
        <BinderPicker
          ids={[listingId]}
          binders={binders}
          currentId={currentId}
          onMoved={(b) => {
            setOpen(false);
            setMovedTo(b.name);
          }}
        />
      )}
      {movedTo && <p role="status" className="text-sm font-semibold text-ok">{t("moved", { count: 1, name: movedTo })}</p>}
    </div>
  );
}
