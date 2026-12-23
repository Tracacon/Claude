"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { openTradeChat, setTradePresence, type TradeActionState } from "./actions";

function errorKey(error: TradeActionState["error"], fallback: "unavailable" | "retryPresence") {
  if (error === "checkin") return "checkin";
  if (error === "inactive") return "inactive";
  if (error === "sign_in") return "signIn";
  if (error === "rate_limited") return "rateLimited";
  return fallback;
}

export function RosterRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine) router.refresh();
    };
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [router]);
  return null;
}

export function VisibilityForm({ eventId, visible }: { eventId: string; visible: boolean }) {
  const t = useTranslations("EventTrade");
  const [state, action, pending] = useActionState(setTradePresence.bind(null, eventId), {});
  return (
    <form action={action} className="space-y-2" aria-describedby="trade-consent">
      <p role="status" className="text-sm font-semibold text-cream">{pending ? t("pending") : visible ? t("visible") : t("hidden")}</p>
      <div className="grid gap-2 sm:flex sm:flex-wrap">
        {visible ? (
          <>
            <button type="submit" name="set" value="hidden" disabled={pending} className="btn-primary min-h-11">{t("withdraw")}</button>
            <button type="submit" name="set" value="visible" disabled={pending} className="btn-ghost min-h-11">{t("renew")}</button>
          </>
        ) : (
          <button type="submit" name="set" value="visible" disabled={pending} className="btn-primary min-h-11">{t("join")}</button>
        )}
      </div>
      {state.error && <p className="error" role="alert">{t(errorKey(state.error, "retryPresence"))}</p>}
    </form>
  );
}

export function TradeMessageButton({ eventId, person }: {
  eventId: string; person: { id: string; nickname: string };
}) {
  const t = useTranslations("EventTrade");
  const [state, action, pending] = useActionState(openTradeChat.bind(null, eventId), {});
  return (
    <form action={action}>
      <input type="hidden" name="target" value={person.id} />
      <button type="submit" disabled={pending} className="btn-ghost min-h-11 w-full sm:w-auto"
        aria-label={`${pending ? t("opening") : t("message")}: ${person.nickname}`}>
        {pending ? t("opening") : t("message")}
      </button>
      {state.error && <p className="error mt-2" role="alert">{t(errorKey(state.error, "unavailable"))}</p>}
    </form>
  );
}
