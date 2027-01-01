"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AreaIcon } from "@/components/area-icons";
import { FormError } from "@/components/form-error";

/** Passwortfeld mit Auge: einmal eingeben, bei Bedarf ansehen. Ersetzt das zweite Feld „Passwort wiederholen“. */
export function PasswordField({ id, label, autoComplete, hint, error, aside, value, onChange }: {
  id: string;
  label: string;
  autoComplete: "current-password" | "new-password";
  hint?: string;
  error?: string;
  /** steht rechts neben der Beschriftung, z. B. „Passwort vergessen?“ */
  aside?: ReactNode;
  /** Optional kontrolliert: bleibt bei einem Formularfehler nur im aktuellen Browser-Formular. */
  value?: string;
  onChange?: (value: string) => void;
}) {
  const t = useTranslations("PasswordField");
  const [shown, setShown] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Beim Absenden wieder verdecken: Browser bieten das Speichern nur bei verdeckten Feldern zuverlässig an
  useEffect(() => {
    const form = input.current?.form;
    const hide = () => setShown(false);
    form?.addEventListener("submit", hide);
    return () => form?.removeEventListener("submit", hide);
  }, []);

  return (
    <div>
      {aside ? (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <label htmlFor={id} className="label">{label}</label>
          {aside}
        </div>
      ) : (
        <label htmlFor={id} className="label">{label}</label>
      )}
      <div className="relative">
        <input
          ref={input}
          id={id}
          name="password"
          type={shown ? "text" : "password"}
          value={value}
          onChange={onChange ? (event) => onChange(event.target.value) : undefined}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          minLength={autoComplete === "new-password" ? 8 : undefined}
          aria-describedby={hint ? `${id}-hint` : undefined}
          aria-invalid={error ? true : undefined}
          className="input pr-12"
        />
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-label={t(shown ? "hide" : "show")}
          aria-controls={id}
          className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-cream/70 hover:text-cream"
        >
          <AreaIcon name={shown ? "eyeOff" : "eye"} />
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="hint">{hint}</p>}
      <FormError code={error} />
    </div>
  );
}
