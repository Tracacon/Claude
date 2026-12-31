/**
 * Kennung eines Internetanschlusses. Bei IPv6 zählt nur die vordere Hälfte der Adresse (/64):
 * Ein Gerät darf sich die hintere Hälfte selbst aussuchen und käme sonst an jeder Grenze vorbei.
 */
export function networkKey(ip: string) {
  const v = ip.trim().toLowerCase();
  if (!v.includes(":")) return v;
  // IPv4 in IPv6-Schreibweise
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
  if (v4) return v4[1];
  const [head, tail] = v.split("::");
  const parts = head ? head.split(":") : [];
  if (tail !== undefined) {
    const end = tail ? tail.split(":") : [];
    while (parts.length + end.length < 8) parts.push("0");
    parts.push(...end);
  }
  return parts.slice(0, 4).map((p) => p.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
