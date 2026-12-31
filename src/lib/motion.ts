/** Rechenteil der Bewegungen (ohne Browser, damit er sich prüfen lässt) */

export type HeartState = { level: number; speed: number; amp: number; phase: number };

/** Oberfläche der Füllung im 24er-Raster: level 0 = leer, 1 = voll */
export function heartWave(level: number, amp: number, phase: number): string {
  const y = 22 - level * 21;
  let d = "M-1 25";
  for (let x = -1; x <= 25; x += 2) d += `L${x} ${(y + amp * Math.sin(x / 4 + phase)).toFixed(2)}`;
  return `${d}L25 25Z`;
}

/** Eine Feder zieht den Füllstand zum Ziel, die Welle beruhigt sich. true = steht still */
export function settleHeart(s: HeartState, goal: number, ms: number): boolean {
  // Gleich schnell auf 60- und 120-Hertz-Bildschirmen; kleine Schritte, damit die Feder auch auf langsamen Handys ruhig bleibt
  for (let rest = Math.min(3, Math.max(0, ms) / (1000 / 60)); rest > 0; rest -= 1) {
    const n = Math.min(1, rest);
    s.speed = (s.speed + (goal - s.level) * 0.016 * n) * 0.9 ** n;
    s.level += s.speed * n;
    s.amp *= 0.97 ** n;
    s.phase += 0.15 * n;
  }
  if (Math.abs(goal - s.level) > 0.004 || Math.abs(s.speed) > 0.002 || s.amp > 0.1) return false;
  Object.assign(s, { level: goal, speed: 0, amp: 0 });
  return true;
}

/** Vordere Kante läuft los, hintere zieht nach */
export function pillTransition(from: number, to: number): string {
  const lead = ".2s cubic-bezier(.3,0,.2,1)";
  const follow = ".45s cubic-bezier(.6,0,.3,1.2)";
  return to > from ? `right ${lead},left ${follow}` : `left ${lead},right ${follow}`;
}
