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

/** Seiten der unteren Leiste: dort gibt es keinen Zurück-Pfeil und kein Zurück-Wischen */
export const TOP_LEVEL = new Set(["/", "/marktplatz", "/nachrichten", "/suche", "/profil"]);

const FORM = /^\/(anmelden|registrieren|passwort-vergessen|willkommen)$|\/(neu|bearbeiten)$/;

/** Formulare: Zu ihnen führt Zurück nie (nach dem Speichern will niemand wieder ins Formular). */
export function isForm(path: string) {
  return FORM.test(path);
}

function strip(href: string) {
  return href.split(/[?#]/)[0] || "/";
}

/**
 * Feste übergeordnete Seite (Menüstruktur der App). null = hängt davon ab, woher man kam
 * (z. B. ein Inserat aus dem Feed, aus dem Marktplatz oder aus einem Binder).
 */
export function fixedParent(path: string): string | null {
  if (TOP_LEVEL.has(path)) return null;
  const p = path.split("/").filter(Boolean);
  // Bereiche aus dem Profilmenü
  if (
    ["/einstellungen", "/kummerkasten", "/highlights", "/meine-inserate", "/suchauftraege", "/admin", "/moderation"].includes(path) ||
    (p[0] === "team" && p.length === 2)
  ) {
    return "/profil";
  }
  if (p[0] === "einstellungen" && p.length === 2) return "/einstellungen";
  if (path === "/binder/neu") return "/profil?tab=sammlung";
  if (path === "/aktivitaet" || path === "/termine") return "/";
  if (path === "/anfragen") return "/aktivitaet";
  if (p[0] === "termine" && p.length === 2) return "/termine";
  if (p[0] === "team" && p[1] === "termine" && p.length === 4) return "/team/termine";
  if (p[0] === "moderation" && p[1] === "unterhaltung") return "/moderation";
  if (p[0] === "u" && (p[2] === "follower" || p[2] === "folgt") && p.length === 3) return `/u/${p[1]}`;
  if (p[0] === "u" && p[2] === "binder" && p.length === 4) return `/u/${p[1]}?tab=sammlung`;
  if (p[0] === "marktplatz" && p[2] === "bearbeiten" && p.length === 3) return `/marktplatz/${p[1]}`;
  return null;
}

/** Ersatzziel, wenn nichts Passendes in der Spur liegt (z. B. Seite über einen geteilten Link geöffnet). */
export function defaultParent(path: string): string {
  const fixed = fixedParent(path);
  if (fixed) return fixed;
  const p = path.split("/").filter(Boolean);
  if (p[0] === "marktplatz") return "/marktplatz";
  if (p[0] === "nachrichten") return "/nachrichten";
  if (p[0] === "binder") return "/profil?tab=sammlung";
  return "/";
}

/** Ist `entry` eine Seite „unterhalb“ von `current` (z. B. dessen Bearbeiten-Seite oder Follower-Liste)? */
function isBelow(entry: string, current: string) {
  const parent = fixedParent(entry);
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
  currentPath: string,
  declared: { href: string; fixed: boolean; alias?: string } | null = null,
): BackDecision {
  if (TOP_LEVEL.has(currentPath)) return { kind: "none" };
  const before = trail.slice(0, Math.max(0, Math.min(pos, trail.length)));

  // Ein festes Ziel: im Verlauf dorthin springen, falls es dort liegt, sonst ersetzen
  const fixed = declared?.fixed ? declared.href : fixedParent(currentPath);
  if (fixed) {
    // Mit Suchteil (z. B. ?tab=sammlung) muss der Eintrag genau passen, sonst landet man im falschen Reiter
    const matches = fixed.includes("?") ? (e: string) => e === fixed || e === declared?.alias : (e: string) => strip(e) === fixed;
    for (let i = before.length - 1; i >= 0; i--) {
      if (matches(before[i])) return { kind: "go", delta: i - pos };
    }
    return { kind: "replace", href: fixed };
  }

  // Sonst: die Seite, von der man hierher kam – ohne Formulare, Reiterwechsel und Unterseiten
  for (let i = before.length - 1; i >= 0; i--) {
    const path = strip(before[i]);
    if (path === currentPath || isForm(path) || isBelow(path, currentPath)) continue;
    return { kind: "go", delta: i - pos };
  }
  return { kind: "replace", href: declared?.href ?? defaultParent(currentPath) };
}

/** Adresse, zu der Zurück führen würde (z. B. nach dem Löschen einer Karte: Binder, Marktplatz, Meine Inserate) */
export function backHref(trail: string[], pos: number, currentPath: string, fallback: string): string {
  const d = decideBack(trail, pos, currentPath, { href: fallback, fixed: false });
  return d.kind === "go" ? trail[pos + d.delta] : d.kind === "replace" ? d.href : fallback;
}

/** Interne Adresse aus einem Formular: nur Seiten dieser App, keine fremden Ziele */
export function safeAppPath(value: unknown): string | null {
  return typeof value === "string" && value.length <= 500 && /^\/(?!\/)[\w\-./~%@?=&+]*$/.test(value) ? value : null;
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
