"use client";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { BotCheck } from "@/components/bot-check";
import { CodeInput } from "@/components/code-input";
import { dealerLogin, type DealerLogin } from "@/lib/actions/dealer-login";

export function PortalCode({ botKey }: { botKey?: string | null }) {
  const t = useTranslations("DealerPortal");
  const [state, submit, pending] = useActionState<DealerLogin,FormData>(dealerLogin,{step:"email"});
  const code = state.step === "code";
  return <form className="card space-y-3" action={submit}>
    {code ? <>
      <input type="hidden" name="email" value={state.email} />
      <p role="status">{t("submitted",{email:state.email ?? ""})}</p>
      <CodeInput label={t("code")} />
    </> : <>
      <h2 className="text-xl">{t("byEmail")}</h2>
      <p className="text-sm">{t("emailHint")}</p>
      <label className="label" htmlFor="email">{t("email")}</label>
      <input className="input" type="email" name="email" id="email" autoComplete="email" defaultValue={state.email} maxLength={254} required />
      <BotCheck siteKey={botKey} attempt={state} />
    </>}
    {state.problem && <p className="text-sm" role="alert">{t(state.problem)}</p>}
    <button className="btn-primary w-full" type="submit" name="intent" value={code ? "verify" : "send"} disabled={pending}>
      {pending ? t("working") : code ? t("confirm") : t("send")}
    </button>
    {code && <button className="link" formNoValidate name="intent" value="back" disabled={pending}>{t("again")}</button>}
  </form>;
}
