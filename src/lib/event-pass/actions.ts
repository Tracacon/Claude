"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";
import { getMyProfile } from "@/lib/auth";
import { hasServiceKey, serviceClient } from "@/lib/service";
import { redirect } from "@/i18n/navigation";
import { browserHash, demoGuestHashes, passConfigured, passPublic, rounds, serverToken, validOnSiteCode } from "./data";
import { canTestPass, isUuid, normalizeCode, TEST_PASS_CODE, TEST_PASS_PATH, testEventSlug } from "./model";

async function canRunProbe(probe: string) {
  return Boolean(testEventSlug(probe) && hasServiceKey() && canTestPass(await getMyProfile()));
}

export async function preparePass() {
  if (await passPublic()) await serverToken(true);
}

export async function prepareProbe(probe: string) {
  if (await canRunProbe(probe) && (await rounds({ probe })).length) await serverToken(true, true);
}

async function register(form: FormData, probe?: string) {
  if (probe === undefined ? !(await passPublic()) : !(await canRunProbe(probe))) return "unavailable";
  const token = await serverToken(false, probe !== undefined);
  const code = String(form.get("code") ?? "");
  if (!token) return "unavailable";
  if (code.length > 32) return "code";
  const list = await rounds({ probe });
  const round = probe === undefined ? list.find(r => validOnSiteCode(r.bucket, code)) :
    normalizeCode(code) === TEST_PASS_CODE ? list[0] : undefined;
  if (!round) return "code";
  const { error, data } = await serviceClient().rpc(probe === undefined ? "event_pass_register_live" : "event_pass_register", { p_round: round.id, p_hash: browserHash(token) });
  if (error) return "unavailable";
  revalidatePath(probe === undefined ? "/[locale]/messepass" : `/[locale]${TEST_PASS_PATH}/[probe]/gast`, "page");
  return typeof data === "string" ? data : "unavailable";
}

export async function registerPass(_: string, form: FormData) {
  return register(form);
}

export async function registerProbe(probe: string, _: string, form: FormData) {
  if (typeof probe !== "string") return "unavailable";
  return register(form, probe);
}

async function operate(form: FormData, probe?: string) {
  if (probe === undefined
    ? !hasServiceKey() || !canTestPass(await getMyProfile())
    : !(await canRunProbe(probe))) return "unavailable";
  const roundId = String(form.get("round") ?? "");
  const id = String(form.get("id") ?? "");
  const action = String(form.get("action") ?? "");
  const revision = String(form.get("revision") ?? "");
  const name = String(form.get("name") ?? "").trim();
  if (!isUuid(roundId) || !isUuid(id) || !/^\d{1,8}$/.test(revision) ||
      !["add", "draw", "absent", "claimed"].includes(action)) return "unavailable";
  if (probe === undefined && action !== "add" && !passConfigured()) return "closed";
  const round = (await rounds({ probe, staff: probe === undefined })).find(r => r.id === roundId);
  if (!round || (probe !== undefined && Date.parse(round.ends_at) <= Date.now())) return "unavailable";
  if (action === "add" && (name.length < 1 || name.length > 90)) return "unavailable";
  // Die Losnummer wird vom Team vor Ort visuell verglichen. Die Datenbank
  // prüft weiterhin Runde, Aktion, aktive Ziehung und Versionszähler.
  const { data, error } = await serviceClient().rpc(probe === undefined ? "event_pass_manage_live" : "event_pass_manage", {
    p_round: roundId, p_revision: Number(revision), p_action: action, p_id: id, p_name: name || null,
  });
  revalidatePath(probe === undefined ? "/[locale]/team/messepass" : `/[locale]${TEST_PASS_PATH}/[probe]`, "page");
  return !error && typeof data === "string" ? data : "unavailable";
}

export async function operateDraw(_: string, form: FormData) {
  return operate(form);
}

export async function operateProbe(probe: string, _: string, form: FormData) {
  if (typeof probe !== "string") return "unavailable";
  return operate(form, probe);
}

export async function createProbe(bucket: string) {
  if ((bucket !== "early" && bucket !== "late") || !hasServiceKey() || !canTestPass(await getMyProfile())) return "unavailable";
  const id = randomUUID();
  const now = Date.now();
  const iso = (offset: number) => new Date(now + offset).toISOString();
  const { error } = await serviceClient().from("event_pass_rounds").insert({
    id, event_slug: testEventSlug(id), bucket,
    opens_at: iso(-60_000), cutoff_at: iso(30 * 60_000), starts_at: iso(30 * 60_000), ends_at: iso(2 * 60 * 60_000),
  });
  if (error) return "unavailable";
  return redirect({ href: `${TEST_PASS_PATH}/${id}`, locale: await getLocale() });
}

export async function closeProbeRegistration(probe: string) {
  const slug = testEventSlug(probe);
  if (!slug || !(await canRunProbe(probe))) return "unavailable";
  const now = new Date().toISOString();
  const { data, error } = await serviceClient().from("event_pass_rounds")
    .update({ starts_at: now, cutoff_at: now })
    .eq("event_slug", slug).eq("id", probe).gt("starts_at", now).lt("opens_at", now).gt("ends_at", now)
    .select("id").maybeSingle();
  revalidatePath(`/[locale]${TEST_PASS_PATH}/[probe]`, "page");
  return !error && data ? "ok" : "unavailable";
}

export async function createDemoProbe() {
  if (!hasServiceKey() || !canTestPass(await getMyProfile())) return "unavailable";
  const locale = await getLocale();
  const id = randomUUID();
  const slug = testEventSlug(id);
  const db = serviceClient();
  const now = Date.now();
  const iso = (offset: number) => new Date(now + offset).toISOString();
  const { error } = await db.from("event_pass_rounds").insert({
    id, event_slug: slug, bucket: "early", opens_at: iso(-60_000),
    cutoff_at: iso(30 * 60_000), starts_at: iso(30 * 60_000), ends_at: iso(2 * 60 * 60_000),
  });
  if (error) return "unavailable";

  const entries = await Promise.all(demoGuestHashes(id).map(hash =>
    db.rpc("event_pass_register", { p_round: id, p_hash: hash }),
  ));
  const names = locale === "de" ? ["Test-Booster", "Test-Geschenktüte"] : ["Test booster", "Test goodie bag"];
  const prizes = entries.every(e => !e.error && e.data === "registered")
    ? await db.from("event_pass_prizes").insert(names.map(name => ({ id: randomUUID(), round_id: id, name })))
    : null;
  let ready = false;
  if (prizes && !prizes.error) {
    const start = new Date().toISOString();
    const update = await db.from("event_pass_rounds").update({ starts_at: start, cutoff_at: start })
      .eq("event_slug", slug).eq("id", id).select("id").maybeSingle();
    ready = !update.error && Boolean(update.data);
  }
  if (!ready) {
    await db.from("event_pass_rounds").delete().eq("event_slug", slug).eq("id", id);
    return "unavailable";
  }
  return redirect({ href: `${TEST_PASS_PATH}/${id}`, locale });
}
