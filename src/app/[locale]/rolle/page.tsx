import { InlineIcon } from "@/components/area-icons";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireProfile } from "@/lib/auth";
import { getMyRoleRequest, WISHED_ROLES } from "@/lib/roles";
import { saveRole } from "@/lib/actions/roles";

export async function generateMetadata({ params }: PageProps<"/[locale]/rolle">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "RoleChoice" });
  return { title: t("title"), robots: { index: false } };
}

const ICONS = { visitor: <InlineIcon name="ticket" />, dealer: <InlineIcon name="shop" />, sponsor: <InlineIcon name="star" />, creator: <InlineIcon name="palette" /> } as const;

/** Nach der Anmeldung: Rolle wählen (Besucher, Händler, Sponsor, Creator). Das Team bestätigt alles außer Besucher. */
export default async function RolePage({ params, searchParams }: PageProps<"/[locale]/rolle">) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireProfile();
  const sp = await searchParams;
  const t = await getTranslations("RoleChoice");
  const current = await getMyRoleRequest();
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-bold">{t("title")}</h1>
      <p className="text-cream/80">{t("intro")}</p>
      {sp.fehler === "entschieden" && <p role="alert" className="card border-brand/50 text-sm">{t("decided")}</p>}
      {sp.fehler === "1" && <p role="alert" className="card border-brand/50 text-sm">{t("error")}</p>}
      {current && current.status === "pending" && <p role="status" className="card text-sm">{t("pending", { role: t(`roles.${current.role}.title`) })}</p>}
      {current && current.status === "rejected" && <p role="status" className="card text-sm">{t("rejected", { role: t(`roles.${current.role}.title`) })}</p>}
      <form action={saveRole} className="space-y-3">
        {WISHED_ROLES.map((r) => (
          <label key={r} className="card flex cursor-pointer items-start gap-3">
            <input type="radio" name="role" value={r} required defaultChecked={(current?.role ?? "visitor") === r} className="mt-1 size-5 accent-brand" />
            <span>
              <span className="block font-semibold"><span aria-hidden>{ICONS[r]}</span> {t(`roles.${r}.title`)}</span>
              <span className="block text-sm text-cream/70">{t(`roles.${r}.text`)}</span>
            </span>
          </label>
        ))}
        <p className="hint">{t("hint")}</p>
        <button type="submit" className="btn-primary w-full">{t("submit")}</button>
      </form>
    </div>
  );
}
