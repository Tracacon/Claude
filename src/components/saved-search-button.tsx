"use client";

import { InlineIcon } from "@/components/area-icons";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { FormError } from "@/components/form-error";
import { Link } from "@/i18n/navigation";
import { deleteSavedSearch, saveSearch, type SavedSearchState } from "@/lib/actions/saved-searches";

type Params = { q: string; spiel: string | null; art: string | null; angebot: string | null; preis_max: string };

/**
 * Im Marktplatz unter der Suche: „Bescheid geben, wenn ein neues Inserat passt“.
 * Speichert die aktuelle Suche (Suchbegriff, Spiel, Art, Angebot, Höchstpreis) als Suchauftrag.
 */
export function SavedSearchButton({ params, active, loggedIn }: { params: Params; active: boolean; loggedIn: boolean }) {
  const t = useTranslations("SavedSearch");
  const [state, action, pending] = useActionState<SavedSearchState, FormData>(saveSearch, {});
  const on = active || Boolean(state.ok);

  if (!loggedIn) {
    return (
      <p className="card flex flex-wrap items-center justify-between gap-2 p-3 text-sm sm:p-3">
        <span><InlineIcon name="bell" /> {t("loginHint")}</span>
        <Link href="/anmelden" className="link shrink-0">{t("login")}</Link>
      </p>
    );
  }

  if (on) {
    return (
      <p className="card flex flex-wrap items-center justify-between gap-2 p-3 text-sm sm:p-3" role="status">
        <span>✓ {t("active", { query: params.q })}</span>
        <Link href="/suchauftraege" className="link shrink-0">{t("manage")}</Link>
      </p>
    );
  }

  return (
    <form action={action} className="card space-y-2 p-3 sm:p-3">
      <input type="hidden" name="q" value={params.q} />
      {params.spiel && <input type="hidden" name="spiel" value={params.spiel} />}
      {params.art && <input type="hidden" name="art" value={params.art} />}
      {params.angebot && <input type="hidden" name="angebot" value={params.angebot} />}
      {params.preis_max && <input type="hidden" name="preis_max" value={params.preis_max} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-cream/80">{t("hint")}</span>
        <button type="submit" disabled={pending} className="btn-primary shrink-0">
          <InlineIcon name="bell" /> {t("button")}
        </button>
      </div>
      <FormError code={state.error} />
    </form>
  );
}

/** Auf der Seite „Meine Suchaufträge“: einen Auftrag löschen */
export function DeleteSavedSearchButton({ id, query }: { id: string; query: string }) {
  const t = useTranslations("SavedSearch");
  const [state, action, pending] = useActionState<SavedSearchState, FormData>(deleteSavedSearch, {});
  return (
    <form action={action} className="shrink-0">
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending} className="btn-ghost text-sm" aria-label={t("deleteLabel", { query })}>
        {t("delete")}
      </button>
      <FormError code={state.error} />
    </form>
  );
}
