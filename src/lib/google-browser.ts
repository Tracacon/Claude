/** Recognise common in-app browsers without treating ordinary mobile browsers or PWAs as blocked.
 * User-agent detection is best effort; never spoof an agent or try to bypass Google's policy.
 */
export function isEmbeddedAuthBrowser(ua: string | null | undefined) {
  return /Instagram|FBAN|FBAV|FB_IAV|FB4A|MessengerForiOS|TikTok|musical_ly|Line\/|Snapchat|\bWKWebView\b/i.test(ua ?? "")
    || /Android[^)]*;\s*wv\s*\)/i.test(ua ?? "");
}

/** Only a fixed public path, no OAuth tokens, grant, personal information or external next URL. */
export function googleBrowserHandoffPath(locale: string, entry: "login" | "neu", price: boolean) {
  const language = locale === "en" ? "en" : "de";
  return price ? `/${language}/messepass/preis?konto=${entry}`
    : `/${language}/${entry === "neu" ? "registrieren" : "anmelden"}`;
}
