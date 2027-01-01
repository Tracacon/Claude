"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/**
 * Angefangene Eingaben merken, damit sie beim Zurückgehen oder Neuladen nicht verloren sind.
 * Nur in diesem Fenster (sessionStorage), je Konto, höchstens einen Tag.
 */
const MAX_AGE = 24 * 60 * 60_000;
const nameOf = (key: string) => `tc-entwurf:${key}`;

export function readDraft<T>(key: string, now = Date.now()): T | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(nameOf(key)) ?? "null") as { at: number; value: T } | null;
    return d && typeof d.at === "number" && now - d.at < MAX_AGE ? d.value : null;
  } catch {
    return null;
  }
}

export function writeDraft(key: string, value: unknown, now = Date.now()) {
  try {
    sessionStorage.setItem(nameOf(key), JSON.stringify({ at: now, value }));
  } catch {
    // Speicher gesperrt oder voll: dann ohne Entwurf
  }
}

export function clearDraft(key: string) {
  try {
    sessionStorage.removeItem(nameOf(key));
  } catch {
    // nichts zu tun
  }
}

/** Alle Textwerte eines Formulars; mehrfache Felder mit Komma wie in der Server-Aktion. Dateien bleiben weg. */
export function formValues(data: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const name of new Set(data.keys())) {
    if (name.startsWith("$")) continue; // Felder von React
    const texts = data.getAll(name).filter((x): x is string => typeof x === "string");
    if (texts.length > 0) values[name] = texts.join(",");
  }
  return values;
}

/**
 * Ganzes Formular merken. key = null: aus (z. B. beim Bearbeiten).
 * formKey: React-Schlüssel des Formulars, wechselt beim Neuaufbau.
 */
export function useFormDraft(key: string | null, form: RefObject<HTMLFormElement | null>, formKey: string, done: boolean) {
  const skip = useRef(false);
  useEffect(() => {
    const node = form.current;
    if (!key || !node) return;
    skip.current = false;
    const start = JSON.stringify(formValues(new FormData(node)));
    const save = () => {
      if (skip.current) return;
      const values = formValues(new FormData(node));
      // Nichts geändert: einen vorhandenen Entwurf nicht anfassen
      if (JSON.stringify(values) !== start) writeDraft(key, values);
    };
    const hidden = () => document.hidden && save();
    window.addEventListener("pagehide", save);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", hidden);
      save();
    };
  }, [key, form, formKey]);

  const discard = useCallback(() => {
    skip.current = true;
    if (key) clearDraft(key);
  }, [key]);
  useEffect(() => {
    if (done) discard();
  }, [done, discard]);
  return discard;
}

/** Ein einzelnes Textfeld merken. Nach dem Absenden clear(), bei einem Fehler keep(). */
export function useTextDraft(key: string | null, initial: string) {
  const [text, setText] = useState(initial);
  useEffect(() => {
    if (!key) return;
    const id = window.setTimeout(() => {
      const saved = readDraft<unknown>(key);
      // Nur übernehmen, wenn noch nichts anderes getippt wurde
      if (typeof saved === "string" && saved) setText((now) => (now === initial ? saved : now));
    }, 0);
    return () => window.clearTimeout(id);
  }, [key, initial]);
  const change = (value: string) => {
    setText(value);
    if (!key) return;
    if (value.trim() && value !== initial) writeDraft(key, value);
    else clearDraft(key);
  };
  return { text, change, clear: () => key && clearDraft(key), keep: () => key && text.trim() && writeDraft(key, text) };
}
