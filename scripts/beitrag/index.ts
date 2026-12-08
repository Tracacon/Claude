/**
 * Offizielles Konto „tracacon.de“: anlegen und Beiträge im Feed der Tracacon App veröffentlichen.
 * Läuft bei GitHub (.github/workflows/beitrag.yml) mit dem geheimen Supabase-Schlüssel, ohne Passwort.
 * Es wird nur unter diesem einen Konto gepostet (KONTO unten), nie unter einem anderen.
 *
 *   node scripts/beitrag/index.ts --konto-anlegen --email=app@tracacon.de
 *   node scripts/beitrag/index.ts --ordner=beitraege/2026-12-08-bulk [--probe]
 *
 * Ordner eines Beitrags: text.md (Beschreibung, höchstens 2200 Zeichen) und 1 bis 10 Bilder (.jpg/.png, nach Name sortiert).
 * Derselbe Text wird nie zweimal gepostet (zweiter Lauf erkennt den vorhandenen Beitrag).
 * Datenbank: nur über die Funktionen aus 20261209100000_offizielles_konto.sql (der Schlüssel darf die Tabellen nicht direkt lesen).
 */
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

export const KONTO = "tracacon.de";
export const KONTO_BIO = "Offizielles Konto der Tracacon App: Neuigkeiten, neue Funktionen und Termine. Trading · Dealing · Connecting";
const BUCKET = "post-photos";
const CAPTION_MAX = 2200;
const PHOTOS_MAX = 10;

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
const flag = (name: string) => process.argv.includes(`--${name}`);
const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} fehlt`);
  return v;
};
const base = () => env("SUPABASE_URL").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
function headers(extra: Record<string, string> = {}): Record<string, string> {
  const key = env("SUPABASE_SECRET_KEY");
  return { ...(key.startsWith("eyJ") ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key }), ...extra };
}
async function call(path: string, init: RequestInit = {}) {
  const res = await fetch(`${base()}${path}`, { ...init, headers: { ...headers(), ...(init.headers as Record<string, string>) } });
  const text = await res.text();
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path.split("?")[0]}: Antwort ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

/** Kennung des offiziellen Kontos (Datenbankfunktion, der Schlüssel darf die Tabellen nicht direkt lesen) */
async function findAccount(): Promise<string | null> {
  return (await call("/rest/v1/rpc/official_account", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })) as string | null;
}

/** Text und Bilder eines Beitrags aus dem Ordner lesen und prüfen */
export function readPostFolder(folder: string) {
  const caption = readFileSync(join(folder, "text.md"), "utf8").trim();
  if (caption.length > CAPTION_MAX) throw new Error(`Text zu lang: ${caption.length} von höchstens ${CAPTION_MAX} Zeichen`);
  const images = readdirSync(folder)
    .filter((n) => /\.(jpe?g|png)$/i.test(n))
    .sort()
    .map((n) => join(folder, n));
  if (images.length < 1 || images.length > PHOTOS_MAX) throw new Error(`Ein Beitrag braucht 1 bis ${PHOTOS_MAX} Bilder (gefunden: ${images.length})`);
  return { caption, images };
}

async function createAccount(email: string) {
  const found = await findAccount();
  if (found) {
    console.log(`Konto „${KONTO}“ gibt es schon (${found}). Nichts zu tun.`);
    return;
  }
  // Login-Konto mit bestätigter Adresse und zufälligem Passwort (wird nirgends gespeichert; Anmelden ginge nur über „Passwort vergessen“)
  const user = (await call("/auth/v1/admin/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: randomBytes(24).toString("base64url"), email_confirm: true, user_metadata: { locale: "de" } }),
  })) as { id: string };
  // Profil: Nickname, Alter und Regeln bestätigt (wie nach der Begrüßung), kurze Beschreibung
  await call("/rest/v1/rpc/setup_official_account", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_user: user.id, p_bio: KONTO_BIO, p_website: "https://www.tracacon.de" }),
  });
  console.log(`Konto „${KONTO}“ angelegt (${user.id}, ${email}).`);
}

async function removeFiles(paths: string[]) {
  if (paths.length === 0) return;
  await call(`/storage/v1/object/${BUCKET}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: paths }),
  }).catch(() => undefined);
}

async function publish(folder: string, probe: boolean) {
  const { caption, images } = readPostFolder(folder);
  const accountId = await findAccount();
  if (!accountId) throw new Error(`Konto „${KONTO}“ gibt es noch nicht – zuerst mit --konto-anlegen anlegen`);
  const account = { id: accountId };
  console.log(`Beitrag von „${KONTO}“: ${images.length} Bild(er), ${caption.length} Zeichen Text.`);
  if (probe) return console.log("Probelauf: nichts veröffentlicht.");

  // Bilder wie in der App: groß (längste Seite 1350) und klein (600) in den Ordner des Kontos
  const uploaded: string[] = [];
  const photoIds: string[] = [];
  try {
    for (const file of images) {
      const id = randomUUID();
      const src = readFileSync(file);
      const full = await sharp(src).rotate().resize({ width: 1350, height: 1350, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 86 }).toBuffer();
      const thumb = await sharp(src).rotate().resize({ width: 600, height: 600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
      for (const [path, body] of [[`${account.id}/${id}.jpg`, full], [`${account.id}/${id}_t.jpg`, thumb]] as const) {
        await call(`/storage/v1/object/${BUCKET}/${path}`, {
          method: "POST",
          headers: { "Content-Type": "image/jpeg", "Cache-Control": "31536000", "x-upsert": "false" },
          body: new Uint8Array(body),
        });
        uploaded.push(path);
      }
      photoIds.push(id);
    }
    // Gleicher Text schon veröffentlicht: kein zweiter Beitrag (dann die eben geladenen Bilder wieder entfernen)
    const r = (await call("/rest/v1/rpc/publish_official_post", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p_caption: caption, p_photos: photoIds }),
    })) as { id: string; created: boolean };
    if (!r.created) {
      await removeFiles(uploaded);
      console.log(`Diesen Beitrag gibt es schon: /de/p/${r.id}. Nichts zu tun.`);
      return;
    }
    console.log(`Veröffentlicht: /de/p/${r.id}`);
  } catch (e) {
    // Halb hochgeladene Bilder wieder entfernen
    await removeFiles(uploaded);
    throw e;
  }
}

async function main() {
  if (flag("konto-anlegen")) return createAccount(option("email") ?? "app@tracacon.de");
  const folder = option("ordner");
  if (!folder) throw new Error("--ordner=… oder --konto-anlegen angeben");
  return publish(folder, flag("probe"));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.log(`Fehler: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
