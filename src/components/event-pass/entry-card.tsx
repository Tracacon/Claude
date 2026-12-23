import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

/** Public entry point; the caller checks there is a linked, visible event. */
export async function MessepassEntryCard({ eventName }: { eventName?: string }) {
  const t = await getTranslations("EventPassVisit");
  return (
    <section aria-label={t("entryTitle")} className="grid gap-3 rounded-xl border-2 border-ink bg-night-2 p-4">
      <div className="min-w-0">
        <p className="font-display text-xl font-extrabold">{t("entryTitle")}</p>
        {eventName && <p className="mt-1 text-sm font-bold [overflow-wrap:anywhere]">{eventName}</p>}
        <p className="mt-1 text-sm text-cream/85">{t("entryHint")}</p>
      </div>
      <Link href="/messepass" prefetch={false} className="btn-primary min-h-11 w-full text-center sm:w-fit">
        {t("entryOpen")}
      </Link>
    </section>
  );
}
