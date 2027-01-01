"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { FormError } from "@/components/form-error";
import { useRouter } from "@/i18n/navigation";
import { addToBinder, autosaveBinder } from "@/lib/actions/binders";
import { BINDER_COLOR_STYLES, type BinderColor, type BinderVisibility } from "@/lib/binder-shared";

/** Eigener Binder zur Auswahl */
export type BinderChoice = { id: string; name: string; color: BinderColor; visibility: BinderVisibility };

/** So viele Karten auf einmal an den Server */
const CHUNK = 25;

/**
 * Binder antippen = Karten liegen drin. Ohne weiteres Speichern.
 * Neuer Binder: Name eintippen, anlegen und gleich hineinlegen.
 */
export function BinderPicker({
  ids,
  binders,
  currentId = null,
  onMoved,
}: {
  /** Karten, die verschoben werden */
  ids: string[];
  binders: BinderChoice[];
  /** Binder, in dem die Karten jetzt liegen (wird nicht angeboten) */
  currentId?: string | null;
  onMoved: (binder: BinderChoice, ids: string[]) => void;
}) {
  const t = useTranslations("Binder");
  const router = useRouter();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [pending, start] = useTransition();
  const choices = binders.filter((b) => b.id !== currentId);
  const disabled = pending || ids.length === 0;

  async function move(binder: BinderChoice) {
    for (let i = 0; i < ids.length; i += CHUNK) {
      const r = await addToBinder(binder.id, ids.slice(i, i + CHUNK), null);
      if (r.error) {
        setError(r.error);
        router.refresh(); // ein Teil kann schon drin liegen
        return;
      }
    }
    onMoved(binder, ids);
    router.refresh();
  }

  const pick = (binder: BinderChoice) => {
    setError(undefined);
    start(() => move(binder));
  };

  const create = () => {
    const label = name.trim();
    if (!label || disabled) return;
    setError(undefined);
    start(async () => {
      // Gleiche Sichtbarkeit wie bisher, damit keine Karte dadurch sichtbarer wird
      const visibility = binders.find((b) => b.id === currentId)?.visibility ?? "public";
      const r = await autosaveBinder({ id: null, name: label, color: "night", visibility, effect: "none", cover: null });
      if (!r.id) {
        setError(r.error ?? "generic");
        return;
      }
      // Scheitert das Hineinlegen, steht der neue Binder danach schon in der Auswahl
      setNaming(false);
      setName("");
      await move({ id: r.id, name: label, color: "night", visibility });
    });
  };

  return (
    <div className="space-y-2" data-testid="binder-picker">
      <div className="flex max-h-44 flex-wrap gap-2 overflow-y-auto" role="group" aria-label={t("moveTitle")} aria-busy={pending}>
        {choices.map((b) => (
          <button
            key={b.id}
            type="button"
            disabled={disabled}
            onClick={() => pick(b)}
            className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-xl border border-line bg-night/70 px-3 py-2 text-sm font-bold text-cream hover:border-brand/70 disabled:opacity-50"
          >
            <span aria-hidden className="h-6 w-4 shrink-0 rounded-sm border border-ink" style={{ background: (BINDER_COLOR_STYLES[b.color] ?? BINDER_COLOR_STYLES.night).base }} />
            <span className="truncate">{b.name}</span>
          </button>
        ))}
        {!naming && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setNaming(true)}
            className="inline-flex min-h-11 items-center rounded-xl border border-dashed border-line px-3 py-2 text-sm font-bold text-cream/85 hover:border-brand/70 disabled:opacity-50"
          >
            + {t("newTitle")}
          </button>
        )}
      </div>
      {naming && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <input
            autoFocus
            className="input min-w-0 flex-1"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            placeholder={t("namePlaceholder")}
            aria-label={t("moveNewName")}
          />
          <button type="submit" className="btn-primary min-h-11 shrink-0" disabled={disabled || !name.trim()}>{t("moveCreate")}</button>
        </form>
      )}
      {pending && <p className="text-sm text-cream/70" role="status">{t("saving")}</p>}
      <FormError code={error} />
    </div>
  );
}
