"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { BOT_TOKEN_FIELD } from "@/lib/bot-check";

type Turnstile = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string | null | undefined;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** So lange wartet ein abgeschicktes Formular höchstens auf die Prüfung */
const MAX_WAIT = 10_000;

let loading: Promise<Turnstile> | null = null;
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      loading = null; // beim nächsten Formular neu versuchen
      script.remove();
      reject(new Error("turnstile"));
    };
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}

/**
 * Schutz vor Bots (Cloudflare Turnstile) in einem Formular. Meist unsichtbar; nur bei Verdacht erscheint ein
 * Kästchen. Wer schneller abschickt, als die Prüfung läuft, muss nichts tun: Das Formular wartet und geht dann
 * von selbst raus. Lädt die Prüfung gar nicht, geht es ohne Ergebnis raus und Supabase entscheidet.
 *
 * @param siteKey ohne Schlüssel ist die Prüfung aus
 * @param attempt Ergebnis der letzten Aktion: Jedes Ergebnis gilt nur einmal, danach wird neu geprüft
 */
export function BotCheck({ siteKey, attempt }: { siteKey?: string | null; attempt?: unknown }) {
  return siteKey ? <Check siteKey={siteKey} attempt={attempt} /> : null;
}

function Check({ siteKey, attempt }: { siteKey: string; attempt: unknown }) {
  const t = useTranslations("BotCheck");
  const locale = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const restart = useRef<(() => void) | null>(null);
  const lastAttempt = useRef(attempt);
  const [note, setNote] = useState<"wait" | "confirm" | null>(null);

  useEffect(() => {
    const el = box.current;
    const input = field.current;
    const form = input?.form;
    if (!el || !input || !form) return;

    let api: Turnstile | null = null;
    let id: string | null = null;
    let gone = false;
    let failed = false;
    let interactive = false;
    let waiting: { submitter: HTMLElement | null; timer: number } | null = null;

    const release = () => {
      if (!waiting) return;
      const { submitter, timer } = waiting;
      window.clearTimeout(timer);
      waiting = null;
      setNote(null);
      form.requestSubmit(submitter?.isConnected ? submitter : null);
    };
    const giveUp = () => {
      failed = true;
      release();
    };
    const onSubmit = (event: SubmitEvent) => {
      if (input.value || failed) return;
      event.preventDefault();
      event.stopPropagation();
      if (waiting) return;
      waiting = { submitter: event.submitter, timer: interactive ? 0 : window.setTimeout(giveUp, MAX_WAIT) };
      setNote(interactive ? "confirm" : "wait");
    };
    form.addEventListener("submit", onSubmit);

    loadTurnstile().then(
      (turnstile) => {
        if (gone) return;
        api = turnstile;
        const theme = document.documentElement.dataset.theme;
        id = turnstile.render(el, {
          sitekey: siteKey,
          language: locale,
          theme: theme === "light" || theme === "dark" ? theme : "auto",
          size: form.clientWidth < 340 ? "compact" : "flexible",
          appearance: "interaction-only",
          "response-field": false,
          callback: (token: string) => {
            failed = false;
            interactive = false;
            input.value = token;
            if (waiting) release();
            else setNote(null);
          },
          "expired-callback": () => {
            input.value = "";
          },
          "before-interactive-callback": () => {
            interactive = true;
            // Jetzt ist die Person dran: nicht mehr nach Zeit abschicken
            if (waiting) window.clearTimeout(waiting.timer);
            setNote("confirm");
          },
          "error-callback": () => {
            input.value = "";
            giveUp();
            return true;
          },
        }) ?? null;
        if (!id) giveUp();
      },
      () => {
        if (!gone) giveUp();
      },
    );

    restart.current = () => {
      input.value = "";
      failed = false;
      interactive = false;
      if (api && id) api.reset(id);
      else if (!api) failed = true;
    };

    return () => {
      gone = true;
      restart.current = null;
      form.removeEventListener("submit", onSubmit);
      if (waiting) window.clearTimeout(waiting.timer);
      if (api && id) api.remove(id);
    };
  }, [siteKey, locale]);

  useEffect(() => {
    if (lastAttempt.current === attempt) return;
    lastAttempt.current = attempt;
    restart.current?.();
  }, [attempt]);

  return (
    <div>
      <input ref={field} type="hidden" name={BOT_TOKEN_FIELD} defaultValue="" />
      <div ref={box} />
      <p role="status" className="text-sm text-cream/80 empty:hidden">{note && t(note)}</p>
    </div>
  );
}
