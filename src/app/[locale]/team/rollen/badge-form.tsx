"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { setBadge, type BadgeState } from "@/lib/actions/roles";

export function BadgeForm() {
  const t = useTranslations("TeamRoles");
  const [state, action, pending] = useActionState<BadgeState, FormData>(setBadge, {});
  return (
    <form action={action} className="card space-y-3">
      <label className="label" htmlFor="badge-nick">{t("nickname")}</label>
      <input id="badge-nick" name="nickname" required autoCapitalize="none" className="input" />
      <label className="label" htmlFor="badge-kind">{t("badge")}</label>
      <select id="badge-kind" name="badge" className="input">
        <option value="sponsor">{t("sponsor")}</option>
        <option value="creator">{t("creator")}</option>
      </select>
      <div className="flex gap-2">
        <button name="on" value="1" className="btn-primary flex-1" disabled={pending}>{t("give")}</button>
        <button name="on" value="0" className="btn-ghost flex-1" disabled={pending}>{t("take")}</button>
      </div>
      {state.ok && <p role="status" className="text-sm">{t("done")}</p>}
      {state.error && <p role="alert" className="text-sm text-danger">{t(`error.${state.error}`)}</p>}
    </form>
  );
}
