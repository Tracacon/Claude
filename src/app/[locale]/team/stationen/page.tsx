import { InlineIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import QRCode from "qrcode";
import { Link } from "@/i18n/navigation";
import { allRows } from "@/lib/all-rows";
import { requireRole } from "@/lib/auth";
import { setStationActive } from "@/lib/actions/stations";
import { formatStationDisplayName } from "@/lib/event-floor-plan";
import { createClient } from "@/lib/supabase/server";
import { StationForm } from "./station-form";

type Station = {
  id: string; code: string; name: string; scans: number; stempel: boolean; abzeichen: string | null;
  preis: string | null; max_claims: number | null; opens_at: string | null; closes_at: string | null; active: boolean;
};

export async function generateMetadata({ params }: PageProps<"/[locale]/team/stationen">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Stations" });
  return { title: t("teamTitle"), robots: { index: false } };
}

/** Adresse der App, unter der die Seite aufgerufen wurde (für die QR-Links) */
async function appOrigin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

/** Team: Messe-Stationen anlegen, QR-Codes herunterladen, sehen wie oft eingelöst wurde */
export default async function TeamStationsPage({ params }: PageProps<"/[locale]/team/stationen">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireRole("team", "admin");
  const [t, errors] = await Promise.all([getTranslations("Stations"), getTranslations("Errors")]);
  const format = await getFormatter();
  const supabase = await createClient();
  const [{ data, error }, claims] = await Promise.all([
    supabase.from("event_stations").select("id, code, name, scans, stempel, abzeichen, preis, max_claims, opens_at, closes_at, active").order("created_at", { ascending: false }),
    allRows<{ station_id: string }>((from, to) => supabase.from("event_station_claims").select("station_id").order("station_id").order("user_id").range(from, to)),
  ]);
  if (error) console.error("event_stations", error.message);
  if (claims.error) console.error("event_station_claims", claims.error.message);
  const count: Record<string, number> = {};
  for (const c of claims.data ?? []) count[c.station_id] = (count[c.station_id] ?? 0) + 1;
  const origin = await appOrigin();
  const stations = await Promise.all(((data ?? []) as Station[]).map(async (s) => {
    const url = `${origin}/qr/${s.code}`;
    const svg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 2, color: { dark: "#000000", light: "#ffffff" } });
    return { ...s, displayName: formatStationDisplayName(s.name), url, svg };
  }));
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" });
  const L = (k: string) => t(`form.${k}`);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t("teamTitle")}</h1>
        <p className="text-sm text-cream/70">{t("teamIntro")}</p>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <a href="#neue-station" className="btn-primary min-h-11">{t("newTitle")}</a>
          <Link href="/team/haendler-challenge" className="link inline-flex min-h-11 items-center">{t("toDealerChallenge")}</Link>
        </div>
      </div>

      {error ? <p role="alert" className="card error">{errors("generic")}</p> : stations.length === 0 ? (
        <p className="card text-sm text-cream/70">{t("empty")}</p>
      ) : (
        <>
          {claims.error && <p role="alert" className="card error">{errors("generic")}</p>}
          <ul className="grid gap-4 md:grid-cols-2">
            {stations.map((s) => (
              <li key={s.id} className={`card min-w-0 space-y-3 ${s.active ? "border-ok/35" : "border-cream/25"}`}>
                <h2 className="text-lg font-bold [overflow-wrap:anywhere]">{s.displayName}</h2>
                <ul className="text-sm text-cream/80">
                  {s.scans > 0 && <li><InlineIcon name="plus" /> {t("scans", { count: s.scans })}</li>}
                  {s.stempel && <li><InlineIcon name="pin" /> {t("isStamp")}</li>}
                  {s.abzeichen && <li><InlineIcon name="medal" /> {s.abzeichen}</li>}
                  {s.max_claims !== null && s.preis && <li><InlineIcon name="ticket" /> {t("isGolden", { preis: s.preis })}</li>}
                  {(s.opens_at || s.closes_at) && (
                    <li><InlineIcon name="clock" /> {s.opens_at ? when(s.opens_at) : "…"} – {s.closes_at ? when(s.closes_at) : "…"}</li>
                  )}
                  {!claims.error && <li><InlineIcon name="team" /> {t("claims", { count: count[s.id] ?? 0 })}</li>}
                </ul>
                <div className="mx-auto w-full max-w-40 rounded-xl bg-white p-2 [&>svg]:h-auto [&>svg]:w-full" role="img" aria-label={t("qrLabel", { name: s.displayName })}
                  dangerouslySetInnerHTML={{ __html: s.svg }} />
                <p className="break-all text-xs text-cream/60">{s.url}</p>
                <div className="grid gap-2 min-[420px]:grid-cols-2">
                  <a className="btn-ghost min-h-11 text-center" download={`tracacon-station-${s.code}.svg`}
                    href={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(s.svg)}`}>{t("download")}</a>
                  <form action={setStationActive}>
                    <input type="hidden" name="id" value={s.id} />
                    <input type="hidden" name="active" value={s.active ? "0" : "1"} />
                    <button className="btn-ghost min-h-11 w-full">{s.active ? t("deactivate") : t("activate")}</button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      <section id="neue-station" className="card scroll-mt-24 space-y-3" aria-labelledby="station-new-title">
        <h2 id="station-new-title" className="text-lg font-bold">{t("newTitle")}</h2>
        <StationForm labels={{
          name: L("name"), namePlaceholder: L("namePlaceholder"), scans: L("scans"), stempel: L("stempel"),
          abzeichen: L("abzeichen"), abzeichenPlaceholder: L("abzeichenPlaceholder"), golden: L("golden"), preis: L("preis"),
          preisPlaceholder: L("preisPlaceholder"), opens: L("opens"), closes: L("closes"), timesHint: L("timesHint"),
          create: L("create"), pending: L("pending"), ok: L("ok"), error_name: L("error_name"), error_times: L("error_times"),
          error_golden: L("error_golden"), error_generic: L("error_generic"),
        }} />
      </section>

    </div>
  );
}
