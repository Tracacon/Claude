"use client";

import { useEffect, useRef } from "react";

// Botschutz mit Cloudflare Turnstile: eine unsichtbare Prüfung „Mensch oder Programm?“.
// Nur wenn Cloudflare unsicher ist, erscheint ein kleines Kästchen zum Anklicken.
// Das Ergebnis landet als verstecktes Feld „cf-turnstile-response“ im Formular;
// Supabase prüft es beim Anmelden, Registrieren und beim Anfordern von Codes.
// Ohne Schlüssel (NEXT_PUBLIC_TURNSTILE_SITE_KEY) zeigt diese Komponente nichts an.

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type Turnstile = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | null = null;
function loadTurnstile(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile")));
    s.onerror = () => {
      loading = null;
      reject(new Error("turnstile"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export const BOT_CHECK_ENABLED = SITE_KEY !== "";

/**
 * In ein Formular setzen. `resetKey` ändert sich nach jedem Absenden (z. B. das Ergebnis der Aktion):
 * jedes Prüfergebnis gilt nur einmal, danach wird eine neue Prüfung gestartet.
 */
export function BotCheck({ resetKey, locale }: { resetKey?: unknown; locale: string }) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string | null>(null);

  useEffect(() => {
    if (!SITE_KEY || !box.current) return;
    let cancelled = false;
    const el = box.current;
    loadTurnstile()
      .then((ts) => {
        if (cancelled || widget.current) return;
        widget.current = ts.render(el, {
          sitekey: SITE_KEY,
          appearance: "interaction-only",
          language: locale,
          "refresh-expired": "auto",
          "response-field-name": "cf-turnstile-response",
        });
      })
      .catch(() => console.error("Botschutz konnte nicht geladen werden"));
    return () => {
      cancelled = true;
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current);
      widget.current = null;
    };
  }, [locale]);

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current);
  }, [resetKey]);

  if (!SITE_KEY) return null;
  return <div ref={box} className="empty:hidden" />;
}
