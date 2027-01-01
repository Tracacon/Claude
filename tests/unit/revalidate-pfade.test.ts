import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Alle Seiten liegen unter /[locale]. Ohne diesen Teil trifft revalidatePath keine Seite und bewirkt nichts Gezieltes. */
describe("revalidatePath", () => {
  const calls = readdirSync("src", { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f))
    .flatMap((f) => [...readFileSync(join("src", f), "utf8").matchAll(/revalidatePath\(\s*(["'`])(.+?)\1/g)].map((m) => ({ file: f, path: m[2] })));

  it("findet die Aufrufe", () => expect(calls.length).toBeGreaterThan(20));
  it.each(calls)("$file: $path", ({ path }) => {
    // "/" gilt für alles; eine fertige Adresse mit der aktuellen Sprache trifft ebenfalls
    if (path === "/" || path.startsWith("/${await getLocale()}/")) return;
    expect(path).toMatch(/^\/\[locale\](\/|\$)/);
    if (path.includes("${")) return;
    expect(existsSync(join("src/app", path, "page.tsx")) || existsSync(join("src/app", path, "layout.tsx"))).toBe(true);
  });
});
