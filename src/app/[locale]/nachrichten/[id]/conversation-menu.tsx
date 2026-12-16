"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { CommunityActionDialog } from "@/components/community-action-dialog";
import { FormError } from "@/components/form-error";
import { blockUser, hideConversation, reportConversation, type ChatActionState } from "@/lib/actions/chat";
import { REPORT_REASONS } from "@/lib/marketplace";

type ConversationMenuProps = { conversationId: string; otherId: string; otherNickname: string; iBlocked: boolean };

export function ConversationMenu(props: ConversationMenuProps) {
  const t = useTranslations("Chat");
  return (
    <CommunityActionDialog title={t("options")} closeLabel={t("close")} trigger={<span aria-hidden className="text-xl">⋯</span>}>
      <ConversationActions {...props} />
    </CommunityActionDialog>
  );
}

function ConversationActions({ conversationId, otherId, otherNickname, iBlocked }: ConversationMenuProps) {
  const t = useTranslations("Chat");
  const tL = useTranslations("Listing");
  const tReason = useTranslations("ReportReason");
  const tA = useTranslations("CommunityActions");
  const [screen, setScreen] = useState<"menu" | "report" | "block" | "hide">("menu");
  const [reportState, reportAction, reporting] = useActionState<ChatActionState, FormData>(reportConversation, {});
  const [blockState, blockAction, blocking] = useActionState<ChatActionState, FormData>(blockUser, {});
  const [hideState, hideAction, hiding] = useActionState<ChatActionState, FormData>(hideConversation, {});
  const heading = useRef<HTMLHeadingElement>(null);
  const firstAction = useRef<HTMLButtonElement>(null);
  const reasonId = useId();
  const detailsId = useId();
  const inFlight = reporting || blocking || hiding;

  useEffect(() => {
    if (screen === "menu") firstAction.current?.focus({ preventScroll: true });
    else heading.current?.focus({ preventScroll: true });
  }, [screen]);

  const menuItem = "min-h-11 w-full rounded-xl border border-line px-3 py-2.5 text-left text-sm font-semibold hover:bg-tint/10";
  const blockLabel = iBlocked ? t("unblock") : t("block");
  const back = <button type="button" className="btn-ghost min-h-11 w-full" disabled={inFlight} onClick={() => setScreen("menu")}>{tA("back")}</button>;

  if (screen === "menu") return (
    <div className="grid gap-2">
      <button ref={firstAction} type="button" className={menuItem} onClick={() => setScreen("report")}>{t("report")}</button>
      <button type="button" className={menuItem} onClick={() => setScreen("block")}>{blockLabel}</button>
      <button type="button" className={menuItem} onClick={() => setScreen("hide")}>{t("hide")}</button>
    </div>
  );

  const title = screen === "report" ? t("report") : screen === "block" ? blockLabel : t("hide");
  const success = screen === "report" ? reportState.ok : screen === "block" && blockState.ok;
  return (
    <section className="space-y-3">
      <h3 ref={heading} tabIndex={-1} className="font-semibold">{title}</h3>
      {success ? (
        <div className="space-y-3">
          <p role="status" className="font-semibold text-ok">{screen === "report" ? tL("reportSent") : t("saved")}</p>
          <form method="dialog"><button type="submit" className="btn-ghost min-h-11 w-full">{tA("done")}</button></form>
        </div>
      ) : screen === "report" ? (
        <form action={reportAction} className="space-y-3" noValidate>
          <p className="text-sm text-cream/80">{t("reportIntro")}</p>
          <input type="hidden" name="conversationId" value={conversationId} />
          <div>
            <label htmlFor={reasonId} className="label">{tL("reportReason")}</label>
            <select id={reasonId} name="reason" required defaultValue="" className="input">
              <option value="" disabled>{tL("choose")}</option>
              {REPORT_REASONS.map((r) => <option key={r} value={r}>{tReason(r)}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={detailsId} className="label">{tL("reportDetails")}</label>
            <textarea id={detailsId} name="details" rows={2} maxLength={1000} className="input" />
          </div>
          <FormError code={reportState.error} />
          <button type="submit" className="btn-primary min-h-11 w-full" disabled={reporting}>{tL("reportSend")}</button>
          {back}
        </form>
      ) : screen === "block" ? (
        <form action={blockAction} className="space-y-3">
          <input type="hidden" name="userId" value={otherId} />
          {iBlocked && <input type="hidden" name="unblock" value="1" />}
          <p className="text-sm text-cream/80">{iBlocked ? t("unblockConfirm", { nickname: otherNickname }) : t("blockConfirm", { nickname: otherNickname })}</p>
          <FormError code={blockState.error} />
          <button type="submit" className={`${iBlocked ? "btn-ghost" : "btn-danger"} min-h-11 w-full`} disabled={blocking}>{blockLabel}</button>
          {back}
        </form>
      ) : (
        <form action={hideAction} className="space-y-3">
          <input type="hidden" name="conversationId" value={conversationId} />
          <p className="text-sm text-cream/80">{t("hideHint")}</p>
          <FormError code={hideState.error} />
          <button type="submit" className="btn-ghost min-h-11 w-full" disabled={hiding}>{t("hide")}</button>
          {back}
        </form>
      )}
    </section>
  );
}
