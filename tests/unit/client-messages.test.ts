import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { guestMessages, SERVER_ONLY, TEAM_ONLY, teamMessages } from "@/i18n/client-messages";
import de from "../../messages/de.json";

const APP = "src/app/[locale]";
const TEAM = ["team", "admin", "moderation"].map((d) => join(APP, d) + "/");

function entries(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? entries(path) : path.endsWith(".tsx") ? [path] : [];
  });
}

function locate(from: string, target: string) {
  const base = target.startsWith("@/") ? join("src", target.slice(2)) : target.startsWith(".") ? join(dirname(from), target) : null;
  if (!base) return null;
  return ["", ".tsx", ".ts", "/index.tsx", "/index.ts"].map((end) => base + end).find((p) => existsSync(p) && statSync(p).isFile()) ?? null;
}

/** Alle Textbereiche, die von diesen Seiten aus über useTranslations erreichbar sind (auch nachgeladene Teile) */
function reachable(roots: string[]) {
  const seen = new Set<string>();
  const names = new Map<string, string>();
  const open = [...roots];
  while (open.length) {
    const file = open.pop()!;
    if (seen.has(resolve(file)) || !/\.tsx?$/.test(file)) continue;
    seen.add(resolve(file));
    const code = readFileSync(file, "utf8");
    for (const m of code.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
      const next = locate(file, m[1]);
      if (next) open.push(next);
    }
    for (const m of code.matchAll(/useTranslations(?:<[^>]*>)?\(\s*([^)]*)\)/g)) {
      const name = /^["']([A-Za-z]+)(?:\.[^"']*)?["']$/.exec(m[1].trim())?.[1];
      // Ohne festen Namen lässt sich nicht prüfen, welche Texte gebraucht werden
      expect(name, `${file}: useTranslations braucht einen festen Bereich`).toBeTruthy();
      names.set(name!, file);
    }
    expect(/\buseMessages\(/.test(code), `${file}: useMessages sieht nicht alle Texte`).toBe(false);
  }
  return names;
}

describe("Texte für den Browser", () => {
  const all = entries(APP);
  const inTeam = (f: string) => TEAM.some((d) => f.startsWith(d));
  const missing = (files: string[], sent: object) => [...reachable(files)].filter(([name]) => !(name in sent)).map(([name, file]) => `${name} (${file})`);

  it("jede Seite außerhalb des Teams bekommt alle Texte, die sie braucht", () => {
    expect(missing(all.filter((f) => !inTeam(f)), guestMessages(de))).toEqual([]);
  });
  it("Team, Admin und Moderation bekommen zusätzlich ihre eigenen", () => {
    expect(missing(all, teamMessages(de))).toEqual([]);
  });
  it("jeden aufgeführten Bereich gibt es wirklich, und er wird weggelassen", () => {
    for (const name of [...SERVER_ONLY, ...TEAM_ONLY]) expect(de).toHaveProperty(name);
    expect(guestMessages(de)).not.toHaveProperty("Kasse");
    expect(teamMessages(de)).toHaveProperty("Kasse");
  });
});
