"use client";

import { startTransition, type FormEvent } from "react";

/**
 * React 19 resets form controls after any resolved function-valued action,
 * even a response reporting validation errors. The same action dispatch in a
 * transition keeps the browser's inputs untouched. Native submit listeners
 * (e. g. Turnstile) can still delay/prevent the submit first.
 */
export function submitWithoutReset(event: FormEvent<HTMLFormElement>, dispatch: (data: FormData) => void) {
  if (event.defaultPrevented) return;
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  startTransition(() => dispatch(data));
}
