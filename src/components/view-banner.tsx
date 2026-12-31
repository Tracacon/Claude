import { InlineIcon } from "@/components/area-icons";
import { getTranslations } from "next-intl/server";
import { setViewMode } from "@/lib/actions/view-mode";
import { getMyProfile } from "@/lib/auth";

/** Hinweisleiste, solange ein Team-Mitglied die App als Händler oder Besucher ansieht, mit Weg zurück */
export async function ViewBanner() {
  const me = await getMyProfile();
  if (!me?.view) return null;
  const t = await getTranslations("ViewMode");
  const adminLabel = me.real_role === "admin" ? (await getTranslations("Nav"))("openAdmin") : null;
  const other = me.view === "haendler" ? "besucher" : "haendler";
  return (
    <div role="status" className="border-b-[3px] border-[#120d17] bg-sun px-4 py-2 text-sm text-[#120d17]">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-1">
        <span className="min-w-0 flex-1 basis-48 font-semibold"><InlineIcon name="eye" /> {t(`banner_${me.view}`)}</span>
        <form action={setViewMode} className="flex flex-wrap gap-2">
          <button name="view" value={other} className="rounded-lg border-2 border-[#120d17] bg-white px-2.5 py-1 font-bold">{t(`to_${other}`)}</button>
          <button name="view" value="team" className="rounded-lg border-2 border-[#120d17] bg-[#120d17] px-2.5 py-1 font-bold text-white">{t("back")}</button>
          {adminLabel && <button name="view" value="admin" className="rounded-lg border-2 border-[#120d17] bg-white px-2.5 py-1 font-bold">{adminLabel}</button>}
        </form>
      </div>
    </div>
  );
}
