/**
 * Zurück wie in Instagram: Der Zurück-Pfeil, das Wischen vom linken Rand und die „← Zurück“-Links
 * führen zur übergeordneten Seite („eine Ebene höher“), nicht Schritt für Schritt den Weg zurück,
 * den man getippt hat. Reiter- und Filterwechsel, Formulare und Seiten „unterhalb“ der aktuellen
 * werden übersprungen.
 *
 * Dafür merkt sich die App die besuchten Seiten (pro Browser-Tab) als Spur, passend zum Verlauf
 * des Browsers. Liegt das Ziel in dieser Spur, springt sie im Verlauf direkt dorthin (mit
 * Scrollposition); sonst ersetzt sie die aktuelle Seite durch das Ziel.
 */

const TRAIL = "tc-trail";
const POS = "tc-trail-pos";

/** Die sichtbaren fünf Hauptbereiche. Ein Scan aus einem Binder ist dagegen ein Unterweg. */
export const TOP_LEVEL = new Set(["/", "/termine", "/scannen", "/scannen/einstieg", "/marktplatz", "/profil"]);

function strip(href: string) {
  return href.split(/[?#]/)[0] || "/";
}

export function isMainPage(href: string): boolean {
  const path = strip(href);
  if (!TOP_LEVEL.has(path)) return false;
  if (path !== "/scannen") return true;
  const query = new URLSearchParams(href.split("?")[1]?.split("#")[0] ?? "");
  return query.get("modus") === "preis" && !query.has("binder") && !query.has("fach");
}

const FORM = /^\/(anmelden|registrieren|passwort-vergessen|willkommen)$|\/(neu|bearbeiten)$/;

/** Formulare: Zu ihnen führt Zurück nie (nach dem Speichern will niemand wieder ins Formular). */
export function isForm(path: string) {
  return FORM.test(strip(path)) || (strip(path) === "/scannen" && !isMainPage(path));
}

/** Zugehöriger Abschnitt der unteren Leiste (auch auf Unterseiten; nicht der aktuelle Back-Scope). */
export function mainSection(href: string, ownNickname?: string): "home" | "events" | "scan" | "market" | "profile" | null {
  const path = strip(href);
  const p = path.split("/").filter(Boolean);
  if (path === "/" || path === "/messewelt") return "home";
  if (["termine", "messepass", "stationen", "einlass"].includes(p[0])) return "events";
  if (p[0] === "scannen") return "scan";
  if (p[0] === "marktplatz") {
    const query = new URLSearchParams(href.split("?")[1]?.split("#")[0] ?? "");
    if (p[1] === "neu" && (query.get("sammlung") === "1" || query.has("binder"))) return "profile";
    return "market";
  }
  if (["profil", "einstellungen", "binder", "highlights", "meine-inserate", "suchauftraege", "rolle", "haendler", "team", "admin", "moderation", "kummerkasten", "anmelden", "registrieren", "willkommen", "passwort-vergessen"].includes(p[0])) return "profile";
  if (p[0] === "u" && ownNickname && p[1]?.toLowerCase() === ownNickname.toLowerCase()) return "profile";
  return null;
}

/** Feste übergeordnete Seite (Menüstruktur der App). null = zurück zum tatsächlichen Einstieg. */
export function fixedParent(href: string): string | null {
  const path = strip(href);
  if (isMainPage(href)) return null;
  const p = path.split("/").filter(Boolean);
  if (["/einstellungen", "/highlights", "/meine-inserate", "/suchauftraege", "/admin", "/rolle", "/team"].includes(path)) return "/profil";
  if (p[0] === "einstellungen" && p.length === 2) return "/einstellungen";
  if (path === "/messewelt") return "/";
  if (path === "/binder/neu") return "/profil?tab=sammlung";
  if (path === "/anfragen") return "/aktivitaet";
  if (path === "/passwort-vergessen") return "/anmelden";
  if (p[0] === "team") {
    if (p.length === 2) return "/team";
    if (p[1] === "messepass-test" && p.length > 3) return p.slice(0, 3).join("/").replace(/^/, "/");
    if (p.length > 2) return `/team/${p[1]}`;
  }
  if (p[0] === "termine" && p.length === 3) {
    const query = new URLSearchParams(href.split("?")[1]?.split("#")[0] ?? "");
    if (p[2] === "rundgang" && query.get("von") === "messewelt" && query.getAll("von").length === 1 && !query.has("stand")) return "/messewelt";
    const section = ({ rundgang: "hallenplan", mitbringen: "mitbringen", "haendler-challenge": "haendler-challenge" } as Record<string, string>)[p[2]];
    return `/termine/${p[1]}${section ? "#" + section : ""}`;
  }
  if (p[0] === "moderation" && p[1] === "unterhaltung") return "/moderation";
  if (p[0] === "u" && (p[2] === "follower" || p[2] === "folgt") && p.length === 3) return `/u/${p[1]}`;
  if (p[0] === "marktplatz" && p[2] === "bearbeiten" && p.length === 3) return `/marktplatz/${p[1]}`;
  return null;
}

/** Ersatzziel bei einem Direktlink. Bei mehreren Eintrittswegen entscheidet sonst die Spur. */
export function defaultParent(href: string): string {
  const fixed = fixedParent(href);
  if (fixed) return fixed;
  const p = strip(href).split("/").filter(Boolean);
  if (p[0] === "marktplatz") return "/marktplatz";
  if (p[0] === "nachrichten") return p.length > 1 ? "/nachrichten" : "/";
  if (p[0] === "binder" || p[0] === "scannen") return "/profil?tab=sammlung";
  if (p[0] === "u" && p[2] === "binder" && p.length === 4) return `/u/${p[1]}?tab=sammlung`;
  if (p[0] === "termine" || p[0] === "messepass" || p[0] === "stationen" || p[0] === "einlass") return "/termine";
  if (p[0] === "haendler") return [ "zugang", "einladung" ].includes(p[1]) ? "/haendler" : p.length > 1 ? "/profil" : "/termine";
  if (p[0] === "moderation") return "/team";
  if (p[0] === "e") return "/marktplatz";
  if (p[0] === "kummerkasten") return "/profil";
  if (p[0] === "passwort-vergessen") return "/anmelden";
  return "/";
}

/** Ist `entry` eine Seite „unterhalb“ von `current` (z. B. dessen Bearbeiten-Seite oder Follower-Liste)? */
function isBelow(entry: string, current: string) {
  const parent = fixedParent(entry) ?? defaultParent(entry);
  return Boolean(parent && strip(parent) === current) || entry.startsWith(`${current}/`);
}

export type BackDecision = { kind: "go"; delta: number } | { kind: "replace"; href: string } | { kind: "none" };

/**
 * Wohin Zurück führt.
 * @param trail besuchte Seiten (Pfad mit Suchteil, ohne Sprachkürzel), trail[pos] = aktuelle Seite
 * @param declared von der Seite festgelegtes Ziel: fixed = immer dorthin, fallback = nur als Ersatz,
 *   alias = andere Adresse derselben Seite (das Profil ohne ?tab= öffnet die Sammlung)
 */
export function decideBack(
  trail: string[],
  pos: number,
  currentHref: string,
  declared: { href: string; fixed: boolean; alias?: string } | null = null,
): BackDecision {
  const currentPath = strip(currentHref);
  if (isMainPage(currentHref)) return { kind: "none" };
  const before = trail.slice(0, Math.max(0, Math.min(pos, trail.length)));

  // Ein festes Ziel: im Verlauf dorthin springen, falls es dort liegt, sonst ersetzen
  const fixed = declared?.fixed ? declared.href : fixedParent(currentHref);
  if (fixed) {
    // Ein angegebener Reiter/Anker muss passen. Zusätzliche Filter der Zielseite dürfen bleiben.
    const targets = [fixed, declared?.alias].filter((x): x is string => Boolean(x));
    const matches = (entry: string) => targets.some((target) => {
      if (strip(entry) !== strip(target)) return false;
      const [wanted, got] = [target, entry].map((x) => new URL(x, "https://app.invalid"));
      if (wanted.hash && wanted.hash !== got.hash) return false;
      return [...wanted.searchParams].every(([key, value]) => got.searchParams.getAll(key).includes(value))
        && (target !== declared?.alias || wanted.search === got.search);
    });
    for (let i = before.length - 1; i >= 0; i--) {
      if (matches(before[i])) return { kind: "go", delta: i - pos };
    }
    return { kind: "replace", href: fixed };
  }

  // Anmelden und Registrieren sind gegenseitige Alternativen, nicht abgeschlossene Bearbeitungsformulare.
  const previous = before.at(-1);
  if (previous && ((currentPath === "/anmelden" && strip(previous) === "/registrieren") || (currentPath === "/registrieren" && strip(previous) === "/anmelden"))) return { kind: "go", delta: -1 };

  // Sonst: die Seite, von der man hierher kam – ohne Formulare, Reiterwechsel und Unterseiten
  for (let i = before.length - 1; i >= 0; i--) {
    const path = strip(before[i]);
    if (path === currentPath || isForm(before[i]) || isBelow(path, currentPath)) continue;
    return { kind: "go", delta: i - pos };
  }
  return { kind: "replace", href: declared?.href ?? defaultParent(currentHref) };
}

/** Adresse, zu der Zurück führen würde (z. B. nach dem Löschen einer Karte: Binder, Marktplatz, Meine Inserate) */
export function backHref(trail: string[], pos: number, currentPath: string, fallback: string): string {
  const d = decideBack(trail, pos, currentPath, { href: fallback, fixed: false });
  return d.kind === "go" ? trail[pos + d.delta] : d.kind === "replace" ? d.href : fallback;
}

/** Interne Adresse aus einem Formular: nur Seiten dieser App, keine fremden Ziele */
export function safeAppPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500 || !/^\/(?!\/)[\w\-./~%@?=&+#]*$/.test(value)) return null;
  try {
    const decoded = decodeURIComponent(strip(value));
    if (decoded.includes("\\") || decoded.startsWith("//") || decoded.split("/").some(part => part === "." || part === "..") || /[\x00-\x1f]/.test(decoded)) return null;
    const url = new URL(value, "https://app.invalid");
    return url.origin === "https://app.invalid" ? value : null;
  } catch { return null; }
}

/* ---------- Spur im Browser (sessionStorage) ---------- */

export function readTrail(): { trail: string[]; pos: number } {
  try {
    const trail = JSON.parse(sessionStorage.getItem(TRAIL) ?? "[]") as string[];
    const pos = Number(sessionStorage.getItem(POS) ?? "-1");
    if (Array.isArray(trail) && Number.isInteger(pos) && pos >= 0 && pos < trail.length) return { trail, pos };
  } catch {
    // ohne Speicher geht Zurück einfach zur übergeordneten Seite
  }
  return { trail: [], pos: -1 };
}

export function writeTrail(trail: string[], pos: number) {
  try {
    // Die Positionen stehen auch im Browser-Verlauf, deshalb wird nichts vorne abgeschnitten
    sessionStorage.setItem(TRAIL, JSON.stringify(trail));
    sessionStorage.setItem(POS, String(pos));
  } catch {}
}

/**
 * Eine Seite kann festlegen, wohin Zurück führt (z. B. Inserat bearbeiten → zurück zum Binder).
 * Gilt nur, solange man auf dieser Seite ist.
 */
let declared: { path: string; href: string; fixed: boolean; alias?: string } | null = null;
export function setBackTarget(t: { path: string; href: string; fixed?: boolean; alias?: string } | null) {
  declared = t ? { ...t, fixed: t.fixed !== false } : null;
}
export function getBackTarget(path: string) {
  return declared && declared.path === path ? { href: declared.href, fixed: declared.fixed, alias: declared.alias } : null;
}

export { strip as pathOf };
