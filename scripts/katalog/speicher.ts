/**
 * Lokaler Zwischenspeicher des Katalogs: alle Karten mit Fingerabdruck in einer Datei (eine Zeile pro Karte).
 * Er wird zwischen den Läufen bei GitHub aufbewahrt. So berechnet jeder Lauf nur neue oder geänderte Karten,
 * und der Selbsttest kann ohne Umweg über Cloudflare vergleichen.
 * Geht er verloren, baut der nächste Lauf ihn einfach neu auf.
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import type { CatalogCard } from "../../src/lib/card-catalog.ts";
import { DESCRIPTOR_VERSION } from "../../src/lib/card-match.ts";

/** Karte mit Fingerabdruck (v) und Feinbild (d, Version dv) für den Feinvergleich */
export type StoredCard = CatalogCard & { v: Float32Array; d?: string; dv?: number };

export function encodeVector(v: Float32Array): string {
  return Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString("base64");
}

export function decodeVector(s: string): Float32Array {
  const buf = Buffer.from(s, "base64");
  const copy = new ArrayBuffer(buf.byteLength);
  new Uint8Array(copy).set(buf);
  return new Float32Array(copy);
}

export function loadStore(file: string): Map<string, StoredCard> {
  const store = new Map<string, StoredCard>();
  if (!existsSync(file)) return store;
  // Zeile für Zeile aus den Bytes lesen: Die ganze Datei als ein Text wäre für Node zu lang (über 500 MB)
  const buf = readFileSync(file);
  let start = 0;
  while (start < buf.length) {
    let end = buf.indexOf(10, start);
    if (end < 0) end = buf.length;
    const line = buf.toString("utf8", start, end);
    start = end + 1;
    if (!line.trim()) continue;
    try {
      const raw = JSON.parse(line) as CatalogCard & { v: string };
      store.set(raw.id, { ...raw, v: decodeVector(raw.v) });
    } catch {
      // beschädigte Zeile: Karte wird beim nächsten Lauf neu berechnet
    }
  }
  return store;
}

export function saveStore(file: string, store: Map<string, StoredCard>) {
  mkdirSync(dirname(file), { recursive: true });
  // Zeile für Zeile schreiben (alles auf einmal wäre ein zu langer Text, siehe loadStore).
  // Erst in eine neue Datei schreiben, dann umbenennen: Bei einem Abbruch bleibt der alte Stand erhalten
  const fd = openSync(`${file}.neu`, "w");
  try {
    let chunk: string[] = [];
    for (const c of store.values()) {
      chunk.push(JSON.stringify({ ...c, v: encodeVector(c.v) }));
      if (chunk.length === 2000) {
        writeSync(fd, chunk.join("\n") + "\n");
        chunk = [];
      }
    }
    if (chunk.length) writeSync(fd, chunk.join("\n") + "\n");
  } finally {
    closeSync(fd);
  }
  renameSync(`${file}.neu`, file);
}

/**
 * Was ist zu tun? Neue Karten und Karten mit geändertem Bild brauchen einen neuen Fingerabdruck;
 * Karten ohne aktuelles Feinbild müssen nur das Bild neu laden (Fingerabdruck bleibt).
 */
export function planUpdate(cards: readonly CatalogCard[], store: ReadonlyMap<string, StoredCard>) {
  const todo: CatalogCard[] = [];
  const changed: StoredCard[] = [];
  const seen = new Set<string>();
  for (const c of cards) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    const old = store.get(c.id);
    if (!old || old.image !== c.image || !old.d || old.dv !== DESCRIPTOR_VERSION) todo.push(c);
    else if (old.name !== c.name || old.number !== c.number || old.setName !== c.setName || old.set !== c.set) changed.push({ ...c, v: old.v, d: old.d, dv: old.dv });
  }
  const gone = [...store.keys()].filter((id) => !seen.has(id));
  return { todo, changed, gone };
}
