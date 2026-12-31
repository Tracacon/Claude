import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { WorldMap } from "@/lib/world-maps";
import { eventDay } from "@/lib/event-format";

export async function WorldPreview({ maps, locale }: { maps: WorldMap[]; locale: string }) {
  if (maps.length === 0) return null;
  const t = await getTranslations("World");
  const ready = maps.find(map => map.status === "available");
  const map = ready ?? maps.find(map => map.status === "archive");
  return (
    <section aria-labelledby="world-preview-title" className="overflow-hidden rounded-2xl border-[3px] border-[#120d17] bg-brand text-[#120d17] shadow-[5px_5px_0_#120d17]">
      <Link href="/messewelt" prefetch={false} aria-label={t("enterWorld")} className="block rounded-xl focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-[-4px] focus-visible:outline-[#120d17]">
        {map?.config.preview && (
          <div className="relative aspect-[2/1] overflow-hidden border-b-[3px] border-[#120d17] bg-[#120d17]">
            {/* Own published screenshot, already used in tracacon.de/so-gehts. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={map.config.preview} alt="" width={900} height={540} className="h-full w-full object-cover" decoding="async" />
            <span className="absolute left-2 top-2 rounded-md border-2 border-[#120d17] bg-sun px-2 py-1 font-display text-xs font-extrabold uppercase tracking-wide">
              {ready ? t("available") : t("archive")} · DAS K
            </span>
          </div>
        )}
        <div className="space-y-2 p-4">
          <h2 id="world-preview-title" className="font-display text-3xl font-extrabold leading-none">TRACACON WORLD</h2>
          <p className="text-sm font-bold">{t("homeSubtitle")}</p>
          {ready && <p className="text-xs font-semibold">{ready.config.location} · {eventDay(ready.event, locale)}</p>}
          <span className="btn inline-flex min-h-11 w-full items-center justify-between bg-[#120d17] text-white shadow-cta">
            {t("enterWorld")} <span aria-hidden>→</span>
          </span>
        </div>
      </Link>
    </section>
  );
}
