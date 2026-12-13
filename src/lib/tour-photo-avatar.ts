const palette = {
  shirt: ["violett", "tuerkis", "koralle", "gelb", "nacht", "weiss"],
  hair: ["braun", "schwarz", "blond", "rot", "grau"],
  style: ["kurz", "lang", "lockig", "kappe"],
} as const;

export function readPhotoAvatar(text: string) {
  // Nur JSON oder ein einzelner JSON-Codeblock; keine Angaben aus Freitext übernehmen.
  const source = text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
  if (!source || source.length > 350) return null;
  try {
    const v = JSON.parse(source);
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    if (!palette.shirt.includes(v.shirt) || !palette.hair.includes(v.hair) ||
        !palette.style.includes(v.style) || typeof v.glasses !== "boolean") return null;
    return { shirt: v.shirt as (typeof palette.shirt)[number], hair: v.hair as (typeof palette.hair)[number],
      style: v.style as (typeof palette.style)[number], glasses: v.glasses as boolean };
  } catch {
    return null;
  }
}
