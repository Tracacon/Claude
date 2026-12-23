/** Name des Formularfelds mit dem Ergebnis der Prüfung (Cloudflare Turnstile) */
export const BOT_TOKEN_FIELD = "bot_token";

/**
 * Öffentlicher Websiteschlüssel. Erst zur Laufzeit lesen: Er steht nur im Cloudflare-Dashboard,
 * ohne Eintrag ist die Prüfung aus und alles läuft wie vorher.
 */
export function botCheckKey(): string | null {
  return process.env.TURNSTILE_SITE_KEY?.trim() || null;
}

/**
 * Ergebnis aus dem Formular für Supabase. Geprüft wird es dort (mit dem geheimen Schlüssel), damit niemand
 * an der App vorbei Konten anlegen kann. Ein Ergebnis gilt nur einmal, deshalb prüft die App nicht vorher.
 */
export function botToken(formData: FormData): string | undefined {
  const token = formData.get(BOT_TOKEN_FIELD);
  return typeof token === "string" && token.length > 0 && token.length <= 2048 ? token : undefined;
}

export function isBotCheckError(code?: string) {
  return code === "captcha_failed";
}
