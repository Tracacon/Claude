/** Nur auf dem Zweig messung-slabs: Liest die KI der App echte Slab-Etiketten richtig? Gleiche Anfrage wie askAboutImage. */
import { appendFileSync, readFileSync } from "node:fs";
import { responseText } from "../../src/lib/card-reading.ts";
import { LABEL_PROMPT, parseLabel } from "../../src/lib/slab.ts";

const MODEL = process.env.MODELLE || "@cf/meta/llama-4-scout-17b-16e-instruct";
const T: Record<string, [string, string, string, string, string, string | null]> = {
  "2": ["BGS", "10", "0021811126", "N'S ZEKROM", "210", "ja"],
  "4": ["PSA", "10", "132388880", "SNORLAX", "156", "ja"],
  "6": ["PSA", "10", "98092982", "MEW EX", "205", "ja"],
  "8": ["PSA", "10", "141681064", "PIKACHU", "208", "ja"],
  "10": ["PSA", "9", "111543134", "PIKACHU", "173", "de"],
  "12": ["PSA", "10", "156758815", "EEVEE V", "007", "ja"],
  "14": ["PSA", "10", "146914290", "PIKACHU V", "001", "ja"],
  "17": ["CGC", "10", "6152025150", "RAICHU & ALOLAN RAICHU GX", "168/150", "zh"],
  "19": ["PSA", "10", "87038416", "MAGIKARP", "080", "ja"],
};
const F = ["company", "grade", "cert", "name", "number", "language"] as const;
const out = (s: string) => { console.log(s); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, s + "\n"); };
const ok = Object.fromEntries(F.map((f) => [f, 0])); let all = 0, n = 0, slabs = 0; const ms: number[] = [];
const rows = await Promise.all(Object.entries(T).map(async ([id, truth]) => {
  const url = `data:image/jpeg;base64,${readFileSync(`testdaten/slabs/${id}.jpg`).toString("base64")}`;
  const lines: string[] = [];
  for (let i = 0; i < 3; i++) {
    const t = Date.now();
    const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${MODEL}`, {
      method: "POST", headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ role: "user", content: [{ type: "text", text: LABEL_PROMPT }, { type: "image_url", image_url: { url } }] }], max_tokens: 120, temperature: 0 }),
    });
    ms.push(Date.now() - t);
    const raw = r.ok ? responseText(((await r.json()) as { result: unknown }).result) : `Fehler ${r.status}`;
    const s = parseLabel(raw); n++; if (s) slabs++;
    const bad = F.filter((f, k) => { const good = (s?.[f] ?? null)?.toString().toUpperCase() === (truth[k]?.toUpperCase() ?? undefined); if (good) ok[f]++; return !good; });
    if (!bad.length) all++;
    lines.push(`- ${id} (${i + 1}) ${bad.length ? `falsch: ${bad.join(", ")}` : "alles richtig"} | ${raw.replace(/\s+/g, " ")}`);
  }
  return lines;
}));
rows.flat().forEach(out);
out(`\n${MODEL}: ${n} Lesungen, als Slab erkannt ${slabs}, alles richtig ${all}; ${F.map((f) => `${f} ${ok[f]}`).join(", ")}; Dauer Mitte ${ms.sort((a, b) => a - b)[ms.length >> 1]} ms, längste ${ms.at(-1)} ms`);
